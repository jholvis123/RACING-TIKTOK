using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Racing.Application;
using Racing.Application.Arcade;
using Racing.Domain;
using Racing.Domain.Arcade;
using Racing.Infrastructure;

namespace Racing.Tests;

/// <summary>Cada prueba crea y elimina su propia base de datos.</summary>
public sealed class SqlRaceStoreTests : IAsyncLifetime
{
    private static readonly DateTimeOffset Now = new(2026, 1, 1, 20, 0, 0, TimeSpan.Zero);
    private readonly string server = Environment.GetEnvironmentVariable(SqlFactAttribute.Variable) ?? "";
    private readonly string database = $"RacingTest_{Guid.NewGuid():N}";
    private ServiceProvider? services;

    private IRaceStore Store => services!.GetRequiredService<IRaceStore>();

    public async Task InitializeAsync()
    {
        if (server.Length == 0)
        {
            return;
        }
        var connection = new SqlConnectionStringBuilder(server) { InitialCatalog = database };
        services = new ServiceCollection().AddSqlPersistence(connection.ConnectionString).BuildServiceProvider();
        await services.MigrateDatabaseAsync(default);
        await Store.OpenSessionAsync("s1", Now, default);
    }

    public async Task DisposeAsync()
    {
        if (services is null)
        {
            return;
        }
        await services.DisposeAsync();
        SqlConnection.ClearAllPools();
        await using var connection = new SqlConnection(server);
        await connection.OpenAsync();
        await using var drop = connection.CreateCommand();
        drop.CommandText = $"DROP DATABASE [{database}]";
        await drop.ExecuteNonQueryAsync();
    }

    private static RaceChanged Change(Guid id, int number, RaceStatus status, int minute, params string[] ranking) =>
        new("s1", Now.AddMinutes(minute), id, number, $"Gran Premio {number}", status, ranking.Length == 0
            ? null
            : new RaceResult([.. ranking.Select((user, i) =>
                new RaceStanding(TestData.Id(user), $"@{user}", i + 1, 1000 - i))]));

    private static EventProcessed Processed(LiveEvent liveEvent, Guid? race = null) => new("s1", Now, race, liveEvent);

    [SqlFact]
    public async Task Guarda_la_carrera_y_su_clasificacion_y_repetir_el_lote_no_duplica()
    {
        var id = Guid.NewGuid();
        JournalEntry[] batch =
        [
            Change(id, 1, RaceStatus.Countdown, 0),
            Processed(TestData.Event(LiveEventType.Join, "ana"), id),
            Change(id, 1, RaceStatus.Running, 1),
            Change(id, 1, RaceStatus.Finished, 4, "luis", "ana"),
        ];
        await Store.SaveAsync(batch, default);
        await Store.SaveAsync(batch, default);

        var race = Assert.Single(await Store.ListFinishedAsync("s1", null, 10, default));
        Assert.Equal((2, "@luis"), (race.Participants, race.Winner));
        Assert.Equal(TimeSpan.FromMinutes(3), race.FinishedAt - race.StartedAt);
        Assert.Equal(["@luis", "@ana"], (await Store.GetResultsAsync(id, default)).Select(r => r.Username));
        Assert.Single((await Store.OpenSessionAsync("s1", Now, default)).Events);
    }

    [SqlFact]
    public async Task Al_reabrir_cancela_lo_interrumpido_y_devuelve_el_pasado()
    {
        var finished = Guid.NewGuid();
        var interrupted = Guid.NewGuid();
        var gift = TestData.Event(LiveEventType.Gift, "ana", TestData.Rose(3, "r1"));
        await Store.SaveAsync(
            [
                Change(finished, 1, RaceStatus.Finished, 0, "ana"),
                Change(interrupted, 2, RaceStatus.Running, 1),
                Processed(gift, interrupted),
            ],
            default);

        var past = await Store.OpenSessionAsync("s1", Now.AddMinutes(9), default);
        Assert.Equal(2, past.LastRaceNumber);
        Assert.Equal(gift, Assert.Single(past.Events));
        Assert.Equal(RaceStatus.Cancelled, (await Store.FindRaceAsync(interrupted, default))!.Status);
        Assert.Equal(RaceStatus.Finished, (await Store.FindRaceAsync(finished, default))!.Status);
    }

    [SqlFact]
    public async Task Las_identidades_distinguen_mayusculas_y_proveedor()
    {
        var other = TestData.Event(LiveEventType.Join, "ana") with { Provider = "otro" };
        await Store.SaveAsync(
            [
                Processed(TestData.Event(LiveEventType.Join, "ana")),
                Processed(TestData.Event(LiveEventType.Join, "ANA")),
                Processed(other),
                Processed(TestData.Event(LiveEventType.Comment, "ana") with { Username = "Ana 🏁" }),
            ],
            default);
        var past = await Store.OpenSessionAsync("s1", Now, default);
        Assert.Equal(3, past.Events.Select(e => e.PlayerId).Distinct().Count());
        Assert.Contains(past.Events, e => e.Username == "Ana 🏁");
    }

    [SqlFact]
    public async Task El_historial_se_pagina_y_no_mezcla_sesiones()
    {
        await Store.OpenSessionAsync("s2", Now, default);
        var races = Enumerable.Range(1, 5).Select(n => Change(Guid.NewGuid(), n, RaceStatus.Finished, n, "ana"));
        await Store.SaveAsync([.. races, Change(Guid.NewGuid(), 1, RaceStatus.Finished, 0, "eva") with { SessionId = "s2" }], default);
        Assert.Equal([5, 4], (await Store.ListFinishedAsync("s1", null, 2, default)).Select(r => r.Number));
        Assert.Equal([3, 2, 1], (await Store.ListFinishedAsync("s1", 4, 9, default)).Select(r => r.Number));
        Assert.Equal("@eva", Assert.Single(await Store.ListFinishedAsync("s2", null, 9, default)).Winner);
    }

    [SqlFact]
    public async Task Guarda_un_lote_grande()
    {
        var events = Enumerable.Range(0, 500).Select(i => Processed(TestData.Event(LiveEventType.Comment, $"u{i % 200}")));
        await Store.SaveAsync([.. events], default);
        Assert.Equal(500, (await Store.OpenSessionAsync("s1", Now, default)).Events.Count);
    }

    [SqlFact]
    public async Task Borra_los_datos_antiguos_y_conserva_las_carreras_sin_nombre()
    {
        var old = Guid.NewGuid();
        await Store.SaveAsync(
            [
                Change(old, 1, RaceStatus.Finished, 0, "ana", "luis"),
                Processed(TestData.Event(LiveEventType.Comment, "ana"), old),
                Processed(TestData.Event(LiveEventType.Comment, "mirón"), old),
            ],
            default);
        await Store.SaveAsync([Change(Guid.NewGuid(), 2, RaceStatus.Finished, 60, "luis")], default);

        // «ana» y «mirón» no han vuelto; «luis» sí.
        Assert.Equal(new PurgeReport(2, 2), await Store.PurgeAsync(Now.AddMinutes(30), default));
        Assert.Equal(new PurgeReport(0, 0), await Store.PurgeAsync(Now.AddMinutes(30), default));
        Assert.Equal(["Espectador", "@luis"], (await Store.GetResultsAsync(old, default)).Select(r => r.Username));
        Assert.Empty((await Store.OpenSessionAsync("s1", Now, default)).Events);

        // Si «ana» regresa es alguien nuevo, sin relación con sus datos borrados.
        var back = Guid.NewGuid();
        await Store.SaveAsync([Change(back, 3, RaceStatus.Finished, 90, "ana")], default);
        Assert.Equal("@ana", Assert.Single(await Store.GetResultsAsync(back, default)).Username);
        Assert.Equal("Espectador", (await Store.GetResultsAsync(old, default))[0].Username);
    }

    [SqlFact]
    public async Task Guarda_las_partidas_y_los_ajustes_de_los_juegos()
    {
        var ana = new PlayerId("tiktok", "1");
        var luis = new PlayerId("tiktok", "2");
        var round = new RoundPlayed(
            "s1", Now, Guid.NewGuid(), GameKind.Zombies, 4, Now.AddMinutes(-3),
            new RoundResult(true, "ana", [new(ana, "ana", 1, 90, true), new(luis, "luis", 2, 40, false)]));
        var settings = new GameSettings { Waves = 3, Cooldowns = new Dictionary<GameCommand, double> { [GameCommand.Attack] = 2 } };
        await Store.SaveAsync([round, new SettingsChanged("s1", Now, GameKind.Zombies, settings)], default);
        await Store.SaveAsync([round, new SettingsChanged("s1", Now, GameKind.Zombies, settings with { Waves = 7 })], default);

        var past = await Store.OpenGamesAsync("s1", default);
        Assert.Equal((4, 7), (past.LastNumbers[GameKind.Zombies], past.Settings[GameKind.Zombies].Waves));
        Assert.Equal(2, past.Settings[GameKind.Zombies].Cooldowns[GameCommand.Attack]);
        var summary = Assert.Single(await Store.ListRoundsAsync("s1", null, 10, default));
        Assert.Equal((2, "ana", true), (summary.Participants, summary.Winner, summary.Won));
        Assert.Equal(["ana", "luis"], (await Store.GetRoundResultsAsync(round.RoundId, default)).Select(r => r.Username));
        Assert.Equal(1, (await Store.StatsAsync("s1", default)).Single(s => s.Game == GameKind.Zombies).TeamWins);
        Assert.Equal(new TopPlayer("ana", 1, 1), (await Store.TopPlayersAsync("s1", 5, default))[0]);

        await Store.PurgeAsync(Now.AddYears(1), default);
        Assert.DoesNotContain("ana", (await Store.GetRoundResultsAsync(round.RoundId, default)).Select(r => r.Username));
    }

    /// <summary>Arranca como en un LIVE, que lee los secretos del equipo: no deben llevarlo a la base de datos real.</summary>
    [SqlFact]
    public async Task En_modo_LIVE_manda_lo_indicado_al_arrancar_y_el_simulador_exige_clave()
    {
        var connection = new SqlConnectionStringBuilder(server) { InitialCatalog = database }.ConnectionString;
        await using var live = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Live");
            host.UseSetting("ConnectionStrings:Racing", connection);
            host.UseSetting("Racing:Luna:Url", "");
            host.UseSetting("Racing:Simulator", "true");
            foreach (var key in new[] { "ScreenKey", "BridgeKey", "AdminKey" })
            {
                host.UseSetting($"Racing:{key}", $"{key}-de-prueba-con-32-caracteres-o-mas");
            }
        });
        using var client = live.CreateClient();
        Assert.Equal(connection, live.Services.GetRequiredService<IConfiguration>().GetConnectionString("Racing"));
        const string Simulator = "/api/dev/simulator";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Simulator)).StatusCode);
        client.DefaultRequestHeaders.Authorization = new("Bearer", "AdminKey-de-prueba-con-32-caracteres-o-mas");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(Simulator)).StatusCode);
    }
}

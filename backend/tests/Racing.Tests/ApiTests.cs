using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Racing.Application;
using Racing.WebApi.Hosting;

namespace Racing.Tests;

public class ApiTests
{
    private const string AdminKey = "clave-de-prueba-con-32-caracteres-o-mas";
    private const string ScreenKey = "otra-clave-de-prueba-con-32-caracteres";
    private const string BridgeKey = "clave-del-bridge-de-prueba-de-32-caracteres";
    private const string Events = "/api/sessions/principal/events";
    private const string Actions = "/api/dev/sessions/principal/actions";

    private static WebApplicationFactory<Program> Server(string environment = "Development", IRaceStore? store = null) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment(environment);
            host.UseSetting("ConnectionStrings:Racing", "");
            host.UseSetting("Racing:Rules:CountdownSeconds", "0.2");
            host.UseSetting("Racing:Rules:RaceSeconds", "2");
            // Las claves guardadas en este equipo no deben influir.
            host.UseSetting("Racing:ScreenKey", "");
            host.UseSetting("Racing:Luna:Url", "");
            host.UseSetting("Racing:FirstGame", "Racing");
            host.UseSetting("Racing:AdminKey", AdminKey);
            host.UseSetting("Racing:BridgeKey", BridgeKey);
            if (store is not null)
            {
                host.UseSetting("Racing:ScreenKey", ScreenKey);
                host.UseSetting("ConnectionStrings:Racing", "Server=sin-uso");
                host.ConfigureTestServices(services => services.AddSingleton(store));
            }
        });

    private static HubConnection Connect(WebApplicationFactory<Program> server, string? key = null) =>
        new HubConnectionBuilder()
            .WithUrl(new Uri(server.Server.BaseAddress, "hubs/racing"), options =>
            {
                options.HttpMessageHandlerFactory = _ => server.Server.CreateHandler();
                options.AccessTokenProvider = () => Task.FromResult(key);
                options.Transports = HttpTransportType.LongPolling;
            })
            .Build();

    private static async Task<JsonElement> Act(HttpClient client, object request)
    {
        var response = await client.PostAsJsonAsync(Actions, request);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<JsonElement> WaitFor(
        HubConnection connection,
        Func<JsonElement, bool> condition)
    {
        var found = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var subscription = connection.On<JsonElement>("RaceUpdated", snapshot =>
        {
            if (condition(snapshot)) found.TrySetResult(snapshot);
        });
        return await found.Task.WaitAsync(TimeSpan.FromSeconds(15));
    }

    [Fact]
    public async Task El_simulador_no_existe_en_produccion()
    {
        await using var server = Server("Production", new StubStore());
        using var client = server.CreateClient();
        var action = await client.PostAsJsonAsync(Actions, new { action = "JOIN" });
        Assert.Equal(HttpStatusCode.NotFound, action.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/dev/simulator")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health")).StatusCode);
    }

    [Fact]
    public async Task El_servidor_entrega_la_pantalla_sin_abrir_nada_mas()
    {
        var folder = Directory.CreateTempSubdirectory();
        try
        {
            await File.WriteAllTextAsync(Path.Combine(folder.FullName, "index.html"), "pantalla");
            await using var server = Server("Production", new StubStore())
                .WithWebHostBuilder(host => host.UseWebRoot(folder.FullName));
            using var client = server.CreateClient();
            var page = await client.GetAsync("/");
            Assert.Equal("pantalla", await page.Content.ReadAsStringAsync());
            Assert.True(page.Headers.CacheControl?.NoCache);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/simulador")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/dev/simulator")).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/races/active")).StatusCode);
        }
        finally
        {
            folder.Delete(recursive: true);
        }
    }

    [Fact]
    public async Task La_pantalla_recibe_la_carrera_completa_hasta_el_resultado()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        await using var connection = Connect(server);
        await connection.StartAsync();
        var initial = await connection.InvokeAsync<JsonElement>("Watch", "principal");
        Assert.Equal("WAITING", initial.GetProperty("status").GetString());

        var boosted = WaitFor(connection, s => s.GetProperty("status").GetString() == "RUNNING"
            && s.GetProperty("racers").EnumerateArray().Any(r => r.GetProperty("boosting").GetBoolean()));
        var finished = WaitFor(connection, s => s.GetProperty("status").GetString() == "FINISHED");
        var report = await Act(client, new { action = "JOIN", count = 10 });
        Assert.Equal(10, report.GetProperty("outcomes").GetProperty("ACCEPTED").GetInt32());
        await Act(client, new { action = "GIFT", giftId = "5655" });

        var racer = (await boosted).GetProperty("racers")[0];
        Assert.StartsWith("demo_", racer.GetProperty("username").GetString());
        var podium = await finished;
        Assert.Equal(10, podium.GetProperty("racers").GetArrayLength());
        Assert.Equal(2, podium.GetProperty("racers")[0].GetProperty("finishTime").GetDouble());
    }

    [Fact]
    public async Task Cada_pantalla_recibe_solo_su_sesion()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        await using var connection = Connect(server);
        await connection.StartAsync();
        await connection.InvokeAsync<JsonElement>("Watch", "secundaria");
        await Act(client, new { action = "JOIN", count = 5 });
        var snapshot = await WaitFor(connection, _ => true);
        Assert.Equal(0, snapshot.GetProperty("racers").GetArrayLength());
    }

    [Fact]
    public async Task Produccion_no_arranca_sin_base_de_datos()
    {
        await using var server = Server("Production");
        Assert.Throws<InvalidOperationException>(() => server.CreateClient());
    }

    [Theory]
    [InlineData(ScreenKey, ScreenKey)]
    [InlineData("corta", ScreenKey)]
    public void Las_claves_deben_ser_largas_y_distintas(string admin, string screen)
    {
        var options = new RacingOptions { Sessions = ["principal"], AdminKey = admin, ScreenKey = screen };
        Assert.Throws<InvalidOperationException>(() => options.EnsureValid(isDevelopment: false));
    }

    [Fact]
    public async Task Iniciar_y_finalizar_exigen_la_clave_de_administracion()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        await Act(client, new { action = "JOIN" });
        var races = await client.GetFromJsonAsync<JsonElement>("/api/races/active");
        var id = races[0].GetProperty("id").GetGuid();
        var finish = $"/api/races/{id}/finish";
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(finish, null)).StatusCode);
        client.DefaultRequestHeaders.Authorization = new("Bearer", "incorrecta");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(finish, null)).StatusCode);

        client.DefaultRequestHeaders.Authorization = new("Bearer", AdminKey);
        await Task.Delay(800);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync(finish, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync(finish, null)).StatusCode);
        var unknown = await client.PostAsync($"/api/races/{Guid.NewGuid()}/finish", null);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);

        var board = await client.GetFromJsonAsync<JsonElement>($"/api/races/{id}/leaderboard");
        Assert.Equal("demo_001", board[0].GetProperty("username").GetString());
        var history = await client.GetAsync("/api/races?sessionId=principal");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, history.StatusCode);
    }

    [Fact]
    public async Task En_produccion_solo_se_ve_la_carrera_con_clave()
    {
        await using var server = Server("Production", new StubStore());
        using var client = server.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/races/active")).StatusCode);
        await using var intruder = Connect(server);
        await Assert.ThrowsAnyAsync<HttpRequestException>(() => intruder.StartAsync());

        await using var screen = Connect(server, ScreenKey);
        await screen.StartAsync();
        var snapshot = await screen.InvokeAsync<JsonElement>("Watch", "principal");
        Assert.Equal("WAITING", snapshot.GetProperty("status").GetString());

        client.DefaultRequestHeaders.Authorization = new("Bearer", ScreenKey);
        var races = await client.GetFromJsonAsync<JsonElement>("/api/races/active");
        var start = $"/api/races/{races[0].GetProperty("id").GetGuid()}/start";
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(start, null)).StatusCode);

        // La clave en la URL solo se admite en el hub, donde el navegador no puede enviar cabeceras.
        client.DefaultRequestHeaders.Authorization = null;
        var inUrl = await client.GetAsync($"/api/races/active?access_token={ScreenKey}");
        Assert.Equal(HttpStatusCode.Unauthorized, inUrl.StatusCode);
    }

    private static object GiftEvent(string id, int count, string? streakId = "r1") => new
    {
        eventId = id,
        provider = "tiktok",
        type = "GIFT",
        userId = "77",
        username = "Ana",
        timestamp = DateTimeOffset.UtcNow,
        gift = new { id = "5655", name = "Rose", diamonds = 1, count, streakId },
    };

    [Fact]
    public async Task Solo_el_bridge_puede_enviar_sucesos_y_no_puede_nada_mas()
    {
        await using var server = Server("Production", new StubStore());
        using var client = server.CreateClient();
        object[] batch = [GiftEvent("1", 1)];
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync(Events, batch)).StatusCode);
        foreach (var other in new[] { ScreenKey, AdminKey })
        {
            client.DefaultRequestHeaders.Authorization = new("Bearer", other);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync(Events, batch)).StatusCode);
        }
        client.DefaultRequestHeaders.Authorization = new("Bearer", BridgeKey);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(Events, batch)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/races/active")).StatusCode);
    }

    [Fact]
    public async Task Un_lote_repetido_o_con_errores_no_altera_los_sucesos_validos()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", BridgeKey);
        object[] batch = [GiftEvent("1", 1), GiftEvent("2", 3), GiftEvent("3", 0)];
        var first = await Send(client, batch);
        Assert.Equal(2, first.GetProperty("outcomes").GetProperty("ACCEPTED").GetInt32());
        Assert.Equal("3", first.GetProperty("rejected")[0].GetProperty("eventId").GetString());
        var second = await Send(client, batch);
        Assert.Equal(2, second.GetProperty("outcomes").GetProperty("DUPLICATE").GetInt32());

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Events, new object?[] { null })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Events, new object[201])).StatusCode);
        var unknown = await client.PostAsJsonAsync("/api/sessions/otra/events", batch);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
    }

    [Fact]
    public async Task El_Bridge_comunica_los_espectadores_y_nadie_mas_puede()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        const string audience = "/api/sessions/principal/audience";
        var body = new { viewers = 153 };
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync(audience, body)).StatusCode);
        client.DefaultRequestHeaders.Authorization = new("Bearer", BridgeKey);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(audience, body)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(audience, new { viewers = -1 })).StatusCode);
        var host = server.Services.GetRequiredService<SessionRegistry>().Find("principal")!;
        Assert.Equal(153, host.Snapshot().Viewers);
    }

    private static async Task<JsonElement> Send(HttpClient client, object[] batch)
    {
        var response = await client.PostAsJsonAsync(Events, batch);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    [Fact]
    public async Task Los_avisos_llegan_en_orden_a_quien_los_pide()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        await using var connection = Connect(server);
        var received = new List<string>();
        var finished = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        string[] names = ["PlayerJoined", "PlayerBoosted", "RaceStarted", "LeaderboardUpdated"];
        foreach (var name in names)
        {
            connection.On<JsonElement>(name, _ => received.Add(name));
        }
        connection.On<JsonElement>("RaceFinished", notice => finished.TrySetResult(notice));
        await connection.StartAsync();
        await connection.InvokeAsync("WatchEvents", "principal");
        await Act(client, new { action = "JOIN" });
        await Act(client, new { action = "GIFT", giftId = "5655" });
        var result = await finished.Task.WaitAsync(TimeSpan.FromSeconds(15));
        Assert.Equal("demo_001", result.GetProperty("results")[0].GetProperty("username").GetString());
        Assert.Equal(["PlayerJoined", "PlayerBoosted"], received.Take(2));
        Assert.Single(received, "RaceStarted");
        Assert.Contains("LeaderboardUpdated", received);
    }

    [Fact]
    public async Task El_hub_rechaza_sesiones_inexistentes()
    {
        await using var server = Server();
        await using var connection = Connect(server);
        await connection.StartAsync();
        await Assert.ThrowsAsync<HubException>(() => connection.InvokeAsync<JsonElement>("Watch", "otra"));
    }

    [Fact]
    public async Task El_simulador_informa_de_duplicados_y_de_ordenes_imposibles()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        await Act(client, new { action = "JOIN" });
        var repeated = await Act(client, new { action = "REPEAT_LAST" });
        Assert.Equal(1, repeated.GetProperty("outcomes").GetProperty("DUPLICATE").GetInt32());
        await Act(client, new { action = "RESET_SESSION" });
        var early = await client.PostAsJsonAsync(Actions, new { action = "FINISH_RACE" });
        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        var excessive = await client.PostAsJsonAsync(Actions, new { action = "JOIN", count = 5000 });
        Assert.Equal(HttpStatusCode.BadRequest, excessive.StatusCode);
        var unknown = await client.PostAsJsonAsync(Actions, new { action = "TRAMPA" });
        Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);
    }

    [Fact]
    public async Task Insistir_con_claves_incorrectas_se_frena_sin_afectar_al_bridge()
    {
        await using var server = Server("Production", new StubStore());
        using var intruder = server.CreateClient();
        intruder.DefaultRequestHeaders.Authorization = new("Bearer", "clave-incorrecta");
        var codes = new List<HttpStatusCode>();
        for (var i = 0; i < 300 && !codes.Contains(HttpStatusCode.TooManyRequests); i++)
        {
            codes.Add((await intruder.GetAsync("/api/races/active")).StatusCode);
        }
        Assert.Equal(HttpStatusCode.Unauthorized, codes[0]);
        Assert.Equal(HttpStatusCode.TooManyRequests, codes[^1]);

        using var bridge = server.CreateClient();
        bridge.DefaultRequestHeaders.Authorization = new("Bearer", BridgeKey);
        var join = new { eventId = "1", provider = "p", type = "JOIN", userId = "u", username = "Ana", timestamp = DateTimeOffset.UtcNow };
        Assert.Equal(HttpStatusCode.OK, (await bridge.PostAsJsonAsync(Events, new[] { join })).StatusCode);
    }

    [Fact]
    public async Task Toda_respuesta_lleva_las_cabeceras_de_seguridad()
    {
        await using var server = Server("Production", new StubStore());
        using var client = server.CreateClient();
        foreach (var path in new[] { "/health", "/api/races/active", "/no-existe" })
        {
            var headers = (await client.GetAsync(path)).Headers;
            Assert.Contains("script-src 'self';", Assert.Single(headers.GetValues("Content-Security-Policy")));
            Assert.Equal("nosniff", Assert.Single(headers.GetValues("X-Content-Type-Options")));
        }
    }

    private static HttpClient Admin(WebApplicationFactory<Program> server)
    {
        var client = server.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", AdminKey);
        return client;
    }

    [Fact]
    public async Task El_panel_maneja_los_tres_juegos_y_exige_su_clave()
    {
        await using var server = Server();
        using var anyone = server.CreateClient();
        Assert.Equal(HttpStatusCode.Forbidden, (await anyone.GetAsync("/api/admin/sessions")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await anyone.PostAsync("/api/admin/sessions/principal/start", null)).StatusCode);

        using var admin = Admin(server);
        const string Session = "/api/admin/sessions/principal";
        foreach (var game in new[] { "ZOMBIES", "ARENA", "RACING" })
        {
            (await admin.PostAsJsonAsync($"{Session}/select", new { game })).EnsureSuccessStatusCode();
            await Act(admin, new { action = "JOIN", count = 5 });
            (await admin.PostAsync($"{Session}/start", null)).EnsureSuccessStatusCode();
            (await admin.PostAsync($"{Session}/pause", null)).EnsureSuccessStatusCode();
            var state = await admin.GetFromJsonAsync<JsonElement>(Session);
            Assert.Equal(game, state.GetProperty("stage").GetProperty("game").GetString());
            Assert.True(state.GetProperty("stage").GetProperty("paused").GetBoolean());
            Assert.True(state.GetProperty("participants").GetInt32() >= 5);
            (await admin.PostAsync($"{Session}/resume", null)).EnsureSuccessStatusCode();
            (await admin.PostAsync($"{Session}/restart", null)).EnsureSuccessStatusCode();
        }
        Assert.Equal(5, (await admin.GetFromJsonAsync<JsonElement>(Session)).GetProperty("circuits").GetArrayLength());
    }

    [Fact]
    public async Task Los_ajustes_se_leen_se_cambian_y_se_validan()
    {
        await using var server = Server();
        using var admin = Admin(server);
        const string Settings = "/api/admin/sessions/principal/settings/ZOMBIES";
        var current = (await admin.GetFromJsonAsync<JsonElement>(Settings)).GetProperty("settings").Deserialize<Dictionary<string, object>>()!;
        current["waves"] = 3;
        current["disabledCommands"] = new[] { "HEAL" };
        current["cooldowns"] = new Dictionary<string, double> { ["ATTACK"] = 2.5 };
        var response = await admin.PutAsJsonAsync(Settings, current);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        var saved = (await admin.GetFromJsonAsync<JsonElement>(Settings)).GetProperty("settings");
        Assert.Equal(3, saved.GetProperty("waves").GetInt32());
        Assert.Equal("HEAL", saved.GetProperty("disabledCommands")[0].GetString());
        Assert.Equal(2.5, saved.GetProperty("cooldowns").GetProperty("ATTACK").GetDouble());
        current["waves"] = 900;
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync(Settings, current)).StatusCode);
    }

    [Fact]
    public async Task La_pantalla_recibe_el_juego_elegido_con_un_solo_formato()
    {
        await using var server = Server();
        using var admin = Admin(server);
        await using var connection = Connect(server);
        await connection.StartAsync();
        var stage = await connection.InvokeAsync<JsonElement>("WatchStage", "principal");
        Assert.Equal("RACING", stage.GetProperty("game").GetString());
        var received = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        connection.On<JsonElement>("ArcadeUpdated", s =>
        {
            if (s.GetProperty("fighters").GetArrayLength() > 0)
            {
                received.TrySetResult(s);
            }
        });
        await Act(admin, new { action = "JOIN", count = 2 });
        (await admin.PostAsJsonAsync("/api/admin/sessions/principal/select", new { game = "ARENA" })).EnsureSuccessStatusCode();
        var snapshot = await received.Task.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal("ARENA", snapshot.GetProperty("game").GetString());
        Assert.Equal("ALIVE", snapshot.GetProperty("fighters")[0].GetProperty("status").GetString());
        Assert.True(snapshot.GetProperty("arena").GetProperty("zone").GetProperty("radius").GetDouble() > 0);
    }

    [Fact]
    public async Task El_panel_ve_la_senal_del_Bridge_las_cuentas_y_las_ordenes()
    {
        await using var server = Server();
        using var admin = Admin(server);
        var before = (await admin.GetFromJsonAsync<JsonElement>("/api/admin/server")).GetProperty("live");
        Assert.Equal(JsonValueKind.Null, before.GetProperty("bridgeSeconds").ValueKind);

        using var bridge = server.CreateClient();
        bridge.DefaultRequestHeaders.Authorization = new("Bearer", BridgeKey);
        var comment = new
        {
            eventId = "1", provider = "tiktok", type = "COMMENT", userId = "7", username = "Ana",
            timestamp = DateTimeOffset.UtcNow, comment = "TURBO",
        };
        (await bridge.PostAsJsonAsync(Events, new[] { comment, comment })).EnsureSuccessStatusCode();
        (await admin.PostAsync("/api/admin/sessions/principal/pause", null)).EnsureSuccessStatusCode();

        var after = (await admin.GetFromJsonAsync<JsonElement>("/api/admin/server")).GetProperty("live");
        Assert.InRange(after.GetProperty("bridgeSeconds").GetDouble(), 0, 5);
        Assert.Equal(2, after.GetProperty("received").GetInt64());
        Assert.Equal(1, after.GetProperty("duplicates").GetInt64());
        var log = await admin.GetStringAsync("/api/admin/logs");
        Assert.Contains("Orden del panel: pause (hecho)", log);
        Assert.DoesNotContain(AdminKey, log);
    }
}

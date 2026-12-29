using System.Diagnostics;
using Racing.Domain;
using Racing.Domain.Arcade;
using Racing.Domain.Arcade.Arena;
using Racing.Domain.Arcade.Zombies;
using Xunit.Abstractions;

namespace Racing.Tests;

public class ArcadeTests(ITestOutputHelper output)
{
    private static readonly DateTimeOffset Now = new(2026, 12, 28, 12, 0, 0, TimeSpan.Zero);
    private static int events;

    internal static LiveEvent Event(int user, LiveEventType type, string? comment = null, Gift? gift = null, int likes = 0) => new()
    {
        EventId = $"e{Interlocked.Increment(ref events)}",
        Provider = "prueba",
        Type = type,
        UserId = $"{user}",
        Username = $"demo_{user}",
        Timestamp = Now,
        Comment = comment,
        Gift = gift,
        Likes = likes,
    };

    private static IArcadeSession Create(GameKind game, GameSettings settings, int number = 1) =>
        game == GameKind.Zombies ? new ZombieSession(settings, number) : new ArenaSession(settings, number);

    private static void Run(IArcadeSession session, double seconds)
    {
        for (var i = 0; i < seconds / 0.05; i++)
        {
            session.Step();
        }
    }

    private static readonly string[] ZombieOrders =
        ["ATACAR", "ATACAR", "ATACAR", "ATACAR", "DEFENDER", "CURAR", "RECARGAR", "RESCATAR", "RECOGER", "REPARAR"];
    private static readonly string[] ArenaOrders =
        ["CORRER", "SALTAR", "IZQUIERDA", "DERECHA", "ESCONDERSE", "ATACAR", "ATACAR", "DEFENDER", "CURAR"];

    /// <summary>Juega una partida entera; cada persona escribe una orden cada <paramref name="every"/> segundos.</summary>
    private static double Play(IArcadeSession session, int players, double every, int seed)
    {
        var random = new Random(seed);
        for (var i = 0; i < players; i++)
        {
            session.Handle(Event(i, LiveEventType.Join), 1);
        }
        session.Step();
        while (session.Status != RoundStatus.Running)
        {
            session.Step();
        }
        var orders = session.Game == GameKind.Zombies ? ZombieOrders : ArenaOrders;
        var start = session.ElapsedSeconds;
        while (session.Status == RoundStatus.Running)
        {
            for (var i = 0; every > 0 && i < players; i++)
            {
                if (random.NextDouble() < 0.05 / every)
                {
                    session.Handle(Event(i, LiveEventType.Comment, orders[random.Next(orders.Length)]), 1);
                }
            }
            session.Step();
        }
        return session.ElapsedSeconds - start;
    }

    [Theory]
    [InlineData("TURBO", GameCommand.Turbo)]
    [InlineData("¡¡turboooo!!", GameCommand.Turbo)]
    [InlineData("  Izquierda ya", GameCommand.Left)]
    [InlineData("jugar", GameCommand.Join)]
    public void Reconoce_las_ordenes_escritas_de_varias_formas(string comment, GameCommand expected) =>
        Assert.Equal(expected, CommandParser.Parse(GameKind.Racing, comment));

    [Theory]
    [InlineData("hola a todos")]
    [InlineData("el turbo es genial")]
    [InlineData("turbo para mi amigo por favor")]
    [InlineData("ATACAR")] // No existe en las carreras.
    [InlineData("/start; drop table")]
    [InlineData("")]
    [InlineData(null)]
    public void Lo_demas_no_es_una_orden(string? comment) =>
        Assert.Null(CommandParser.Parse(GameKind.Racing, comment));

    [Fact]
    public void Cada_orden_se_reconoce_en_su_juego()
    {
        foreach (var word in ZombieOrders.Append("SOLDADO").Append("médico").Append("Ingeniero").Append("esconderse"))
        {
            Assert.NotNull(CommandParser.Parse(GameKind.Zombies, word));
        }
        Assert.All(ArenaOrders, word => Assert.NotNull(CommandParser.Parse(GameKind.Arena, word)));
    }

    [Theory]
    [InlineData(GameKind.Zombies, 1)]
    [InlineData(GameKind.Zombies, 10)]
    [InlineData(GameKind.Zombies, 50)]
    [InlineData(GameKind.Zombies, 200)]
    [InlineData(GameKind.Arena, 1)]
    [InlineData(GameKind.Arena, 10)]
    [InlineData(GameKind.Arena, 50)]
    [InlineData(GameKind.Arena, 200)]
    public void Una_partida_completa_siempre_termina_con_resultado(GameKind game, int players)
    {
        var settings = new GameSettings { CountdownSeconds = 1, RoundSeconds = game == GameKind.Zombies ? 420 : 240 };
        foreach (var every in new[] { 0.0, 15, 5 })
        {
            var session = Create(game, settings, players);
            var watch = Stopwatch.StartNew();
            var seconds = Play(session, players, every, seed: players);
            var result = Assert.IsType<RoundResult>(session.Result);
            var wave = session is ZombieSession z ? $" oleada {z.Wave}/{z.Waves} base {z.BaseHealth:F0}" : "";
            output.WriteLine($"{game} {players} cada {every}s: {seconds:F0}s ganó={result.Won} {result.Winner}{wave} · {watch.Elapsed.TotalMilliseconds / (seconds * 20):F3} ms/paso");
            Assert.InRange(seconds, 15, settings.RoundSeconds + 1);
            Assert.Equal(players, result.Standings.Count);
            Assert.DoesNotContain(result.Standings, s => s.Username.StartsWith("BOT", StringComparison.Ordinal));
        }
    }

    private static ArenaSession RunningArena(int players, GameSettings? settings = null)
    {
        var session = new ArenaSession((settings ?? new GameSettings()) with { CountdownSeconds = 0.1, MinFighters = 0 }, 1);
        for (var i = 0; i < players; i++)
        {
            session.Handle(Event(i, LiveEventType.Join), 1);
        }
        Run(session, 0.3);
        Assert.Equal(RoundStatus.Running, session.Status);
        return session;
    }

    private static Fighter FighterOf(IArcadeSession session, int user) =>
        session.Ranking.Single(f => f.Id == new PlayerId("prueba", $"{user}"));

    [Fact]
    public void Una_orden_repetida_espera_su_turno()
    {
        var session = RunningArena(5);
        Assert.Equal(EventOutcome.Accepted, session.Handle(Event(0, LiveEventType.Comment, "SALTAR"), 1));
        Assert.Equal(EventOutcome.Ignored, session.Handle(Event(0, LiveEventType.Comment, "SALTAR"), 1));
        Run(session, 3.2);
        Assert.Equal(EventOutcome.Accepted, session.Handle(Event(0, LiveEventType.Comment, "SALTAR"), 1));
    }

    [Fact]
    public void Se_pueden_apagar_las_ordenes_y_los_regalos()
    {
        var session = RunningArena(3, new GameSettings { DisabledCommands = [GameCommand.Jump], GiftsEnabled = false });
        Assert.Equal(EventOutcome.Ignored, session.Handle(Event(0, LiveEventType.Comment, "SALTAR"), 1));
        session.Handle(Event(1, LiveEventType.Gift, gift: new Gift("g", "Galaxia", 1000, 1)), 1);
        Assert.Equal(0, FighterOf(session, 1).Shield);
        Assert.Contains(session.Feed, e => e.Type == LiveEventType.Gift); // Se agradece igual.
    }

    [Fact]
    public void Los_regalos_tienen_un_tope_por_persona_y_no_devuelven_a_nadie()
    {
        var session = RunningArena(2, new GameSettings { MaxGiftPowers = 2, GiftPowerSeconds = 1 });
        for (var i = 0; i < 6; i++)
        {
            session.Handle(Event(0, LiveEventType.Gift, gift: new Gift("g", "Rosa", 1, 1)), 1);
            Run(session, 0.6);
        }
        Assert.Equal(2, FighterOf(session, 0).GiftPowers);
    }

    [Fact]
    public void Quien_llega_tarde_a_la_isla_juega_la_siguiente()
    {
        var session = RunningArena(3);
        session.Handle(Event(9, LiveEventType.Join), 1);
        Assert.Equal(3, session.Ranking.Count);
        session.Restart();
        Assert.Equal(4, session.HumanCount);
    }

    [Fact]
    public void Los_participantes_automaticos_ceden_su_sitio()
    {
        var session = new ZombieSession(new GameSettings { CountdownSeconds = 5, MinFighters = 6 }, 1);
        session.Handle(Event(0, LiveEventType.Join), 1);
        Run(session, 0.2);
        Assert.Equal(6, session.Ranking.Count);
        session.Handle(Event(1, LiveEventType.Join), 1);
        Assert.Equal((6, 2), (session.Ranking.Count, session.HumanCount));
    }

    [Fact]
    public void La_clase_se_elige_por_comentario()
    {
        var session = new ZombieSession(new GameSettings { CountdownSeconds = 5 }, 1);
        session.Handle(Event(0, LiveEventType.Join), 1);
        Run(session, 0.2);
        Assert.Equal(EventOutcome.Accepted, session.Handle(Event(0, LiveEventType.Comment, "Médico"), 1));
        Assert.Equal(SurvivorClass.Medic, Assert.IsType<Survivor>(FighterOf(session, 0)).Class);
    }

    [Fact]
    public void Un_caido_puede_ser_rescatado()
    {
        var session = new ZombieSession(new GameSettings { CountdownSeconds = 0.1, MinFighters = 0 }, 1);
        session.Handle(Event(0, LiveEventType.Join), 1);
        session.Handle(Event(1, LiveEventType.Join), 1);
        Run(session, 0.3);
        var fallen = FighterOf(session, 0);
        fallen.Status = FighterStatus.Down;
        ((Survivor)fallen).BleedSeconds = 20;
        Assert.Equal(EventOutcome.Accepted, session.Handle(Event(1, LiveEventType.Comment, "rescatar"), 1));
        Assert.True(fallen.IsAlive);
        Assert.Contains(session.TakeMoments(), m => m.Kind == MomentKind.PlayerRescued);
    }

    [Fact]
    public void La_misma_partida_se_repite_igual()
    {
        static string Final()
        {
            var session = RunningArena(20);
            Run(session, 60);
            return string.Join(",", session.Ranking.Select(f => $"{f.Id}:{f.Health:F3}"));
        }

        Assert.Equal(Final(), Final());
    }

    [Fact]
    public void En_la_carrera_las_ordenes_gastan_energia_y_cambian_de_carril()
    {
        var session = TestData.Session(TestData.Rules with { CountdownSeconds = 0.1 });
        session.Join("ana");
        session.StartRace();
        session.Run(0.3);
        var car = session.Car("ana");
        var lane = car.Lane;
        LiveEvent Say(string text) => TestData.Event(LiveEventType.Comment, "ana") with { Comment = text };
        Assert.Equal(EventOutcome.Accepted, session.Handle(Say("derecha")));
        Assert.Equal(lane + 1, car.Lane);
        session.Run(1.1);
        var energy = car.Energy;
        Assert.Equal(EventOutcome.Accepted, session.Handle(Say("TURBO")));
        Assert.True(car.Energy < energy);
        session.Run(0.2);
        Assert.True(car.IsBoosting);
        Assert.Equal(EventOutcome.Ignored, session.Handle(Say("TURBO")));
    }

    [Fact]
    public void Un_regalo_enorme_no_pasa_del_tope_de_la_carrera()
    {
        var session = TestData.Session(TestData.Rules with { CountdownSeconds = 0.1, MaxGiftBoostPerRace = 20 });
        session.Join("ana");
        session.StartRace();
        session.Run(0.3);
        session.Give("ana", new Gift("galaxia", "Galaxia", 5000, 1));
        session.Give("ana", new Gift("galaxia", "Galaxia", 5000, 1));
        Assert.True(session.Car("ana").BoostSeconds <= 20);
    }

    [Fact]
    public void Los_obstaculos_frenan_y_el_escudo_protege_una_vez()
    {
        var rules = TestData.Rules with { TrackItems = true };
        var car = TestData.Session(rules);
        car.Join("ana");
        var racer = car.Car("ana");
        Assert.True(racer.Touch(TrackItemKind.Rock, rules));
        Assert.True(racer.Damage > 0 && racer.SpinSeconds > 0);
        Assert.True(racer.Obey(GameCommand.Shield, rules));
        Assert.False(racer.Touch(TrackItemKind.Rock, rules));
        Assert.True(racer.Touch(TrackItemKind.Oil, rules));
    }

    [Theory]
    [InlineData(GameKind.Zombies)]
    [InlineData(GameKind.Arena)]
    public void Ordenar_que_empiece_acorta_la_cuenta_atras_y_no_la_alarga(GameKind game)
    {
        var session = Create(game, new GameSettings { CountdownSeconds = 60 });
        session.Handle(Event(1, LiveEventType.Join), 1);
        Run(session, 1);
        Assert.Equal(RoundStatus.Countdown, session.Status);
        session.Start();
        Assert.Equal(3, session.RemainingSeconds, 1);
        Run(session, 2);
        session.Start();
        Assert.True(session.RemainingSeconds <= 1.1);
        Run(session, 2);
        Assert.Equal(RoundStatus.Running, session.Status);
        Assert.Throws<InvalidOperationException>(session.Start);
    }
}

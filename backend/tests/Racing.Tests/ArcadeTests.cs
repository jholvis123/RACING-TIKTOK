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
                    session.Handle(Event(i, LiveEventType.Like, likes: 12), 12);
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
    [InlineData(GameKind.Zombies, 500)]
    [InlineData(GameKind.Arena, 1)]
    [InlineData(GameKind.Arena, 10)]
    [InlineData(GameKind.Arena, 50)]
    [InlineData(GameKind.Arena, 200)]
    [InlineData(GameKind.Arena, 500)]
    public void Una_partida_completa_siempre_termina_con_resultado(GameKind game, int players)
    {
        var settings = new GameSettings { CountdownSeconds = 1, MaxPlayers = 500, RoundSeconds = game == GameKind.Zombies ? 300 : 160 };
        // Con 500 basta el caso más cargado.
        foreach (var every in players == 500 ? [5] : new[] { 0.0, 15, 5 })
        {
            var session = Create(game, settings, players);
            var watch = Stopwatch.StartNew();
            var seconds = Play(session, players, every, seed: players);
            var result = Assert.IsType<RoundResult>(session.Result);
            var wave = session is ZombieSession z ? $" oleada {z.Wave}/{z.Waves} en pie {z.TeamHealth:P0}" : "";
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
        var session = RunningArena(3, new GameSettings { RoundSeconds = 10 });
        Run(session, 4);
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
        Run(session, 6); // Llega hasta él y termina de levantarlo.
        Assert.True(fallen.IsAlive);
        Assert.Contains(session.TakeMoments(), m => m.Kind == MomentKind.PlayerRescued);
    }

    private static ZombieSession RunningZombies(int players, GameSettings? settings = null)
    {
        var session = new ZombieSession((settings ?? new GameSettings()) with { CountdownSeconds = 0.1, MinFighters = 0 }, 1);
        for (var i = 0; i < players; i++)
        {
            session.Handle(Event(i, LiveEventType.Join), 1);
        }
        Run(session, 0.3);
        return session;
    }

    [Fact]
    public void Un_caido_se_levanta_tocando_la_pantalla()
    {
        var session = RunningZombies(1);
        var fallen = (Survivor)FighterOf(session, 0);
        (fallen.Status, fallen.BleedSeconds) = (FighterStatus.Down, 20);
        session.Handle(Event(0, LiveEventType.Like, likes: 15), 15);
        Assert.False(fallen.IsAlive);
        session.Handle(Event(0, LiveEventType.Like, likes: 15), 15);
        Assert.True(fallen.IsAlive);
    }

    [Fact]
    public void Los_zombis_rodean_al_grupo_y_nadie_atraviesa_las_casas()
    {
        var session = RunningZombies(12);
        var sides = new HashSet<int>();
        for (var i = 0; i < 20 * 25; i++)
        {
            session.Step();
            foreach (var z in session.Zombies.Where(z => z.RiseSeconds > Zombie.RiseTime - 0.1))
            {
                sides.Add((int)(Math.Atan2(z.Z - session.RallyZ, z.X - session.RallyX) / (Math.PI / 2) + 2));
            }
            foreach (var f in session.Ranking)
            {
                var (x, z) = TownMap.Default.Clear(f.X, f.Z, 0.3);
                Assert.Equal((f.X, f.Z), (x, z));
            }
        }
        Assert.Equal(4, sides.Count);
    }

    [Fact]
    public void Tocar_dispara_mas_y_una_rosa_es_una_granada()
    {
        static int Score(bool taps)
        {
            var session = RunningZombies(6);
            for (var s = 0; s < 9; s++)
            {
                for (var i = 0; taps && i < 6; i++)
                {
                    session.Handle(Event(i, LiveEventType.Like, likes: 5), 5);
                }
                Run(session, 1);
            }
            return session.Ranking.Sum(f => ((Survivor)f).Kills);
        }
        Assert.True(Score(taps: true) > Score(taps: false));

        var session = RunningZombies(3);
        Run(session, 5);
        session.Handle(Event(0, LiveEventType.Gift, gift: new Gift("5655", "Rosa", 1, 1)), 1);
        Run(session, 0.2);
        Assert.NotEmpty(session.Blasts);
    }

    [Fact]
    public void Una_rosa_embiste_y_tumba_al_mas_cercano()
    {
        var session = RunningArena(2);
        var (from, to) = ((Islander)FighterOf(session, 0), (Islander)FighterOf(session, 1));
        (from.X, from.Z, to.X, to.Z) = (0, 0, 6, 0);
        session.Handle(Event(0, LiveEventType.Gift, gift: new Gift("5655", "Rosa", 1, 1)), 1);
        Run(session, 0.7);
        Assert.Equal((1, Blow.Kick, from.Id), (to.Hurts, to.HurtBlow, to.HurtById));
        Assert.True(to.Health < 100 && to.FloorSeconds > 0 && to.X > 6);
    }

    [Fact]
    public void Tocar_en_la_isla_aleja_del_rival()
    {
        var session = RunningArena(2);
        var (runner, rival) = ((Islander)FighterOf(session, 0), (Islander)FighterOf(session, 1));
        (runner.X, runner.Z, rival.X, rival.Z) = (0, 0, 2, 0);
        session.Handle(Event(0, LiveEventType.Like, likes: 10), 10);
        Run(session, 1.5);
        Assert.True(runner.X < -4);
    }

    [Fact]
    public void Quien_llega_tarde_ocupa_el_sitio_de_un_bot()
    {
        var session = new ArenaSession(new GameSettings { CountdownSeconds = 0.1, MinFighters = 40, RoundSeconds = 60 }, 1);
        session.Handle(Event(0, LiveEventType.Join), 1);
        Run(session, 19);
        var alive = session.AliveCount;
        session.Handle(Event(1, LiveEventType.Like, likes: 3), 3);
        session.Step();
        Assert.Equal((2, alive), (session.HumanCount, session.AliveCount));
        Assert.True(FighterOf(session, 1).IsAlive);
    }

    [Fact]
    public void Sin_publico_juegan_los_bot_y_no_se_guarda_nada()
    {
        var session = new ArenaSession(new GameSettings { CountdownSeconds = 0.1, Showcase = true, RoundSeconds = 20 }, 1);
        Run(session, 5);
        Assert.Equal((RoundStatus.Running, 0, 8), (session.Status, session.HumanCount, session.Ranking.Count));
        Assert.DoesNotContain(session.TakeMoments(), m => m.Kind != MomentKind.RoundSoon);
        Run(session, 21);
        Assert.Empty(session.Result?.Standings ?? []);
    }

    [Fact]
    public void Quien_cayo_ayuda_con_sus_toques()
    {
        var session = RunningArena(4);
        FighterOf(session, 0).Health = 0;
        Run(session, 0.1);
        Assert.Equal(FighterStatus.Out, FighterOf(session, 0).Status);
        var before = session.Crates.Count;
        session.Handle(Event(0, LiveEventType.Like, likes: 30), 30);
        Assert.InRange(session.CrowdHelp, 0.5, 0.99);
        session.Handle(Event(0, LiveEventType.Like, likes: 30), 30);
        Assert.Equal(before + 1, session.Crates.Count);
    }

    [Fact]
    public void Quien_regala_mucho_no_tiene_la_victoria_asegurada()
    {
        var wins = 0;
        for (var number = 1; number <= 12; number++)
        {
            var session = new ArenaSession(new GameSettings { CountdownSeconds = 0.1, MinFighters = 0, RoundSeconds = 160 }, number);
            for (var i = 0; i < 20; i++)
            {
                session.Handle(Event(i, LiveEventType.Join), 1);
            }
            for (var s = 0; session.Status != RoundStatus.Finished; s++)
            {
                if (s % 5 == 0)
                {
                    session.Handle(Event(0, LiveEventType.Gift, gift: new Gift("5655", "Rosa", 1, 1)), 1);
                }
                Run(session, 1);
            }
            wins += session.Result!.Winner == "demo_0" ? 1 : 0;
        }
        output.WriteLine($"Gana {wins} de 12 con una rosa cada 5 s, entre 20.");
        Assert.InRange(wins, 0, 9);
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

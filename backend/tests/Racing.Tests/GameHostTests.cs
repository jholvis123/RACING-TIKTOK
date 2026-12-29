using Racing.Application;
using Racing.Application.Arcade;
using Racing.Domain;
using Racing.Domain.Arcade;

namespace Racing.Tests;

public class GameHostTests
{
    private sealed class FakeLuna : ILunaLink
    {
        public List<Narration> Said { get; } = [];
        public List<LiveEvent> Heard { get; } = [];
        public LunaState State => LunaState.Connected;
        public void Narrate(Narration narration) => Said.Add(narration);
        public void Forward(LiveEvent liveEvent) => Heard.Add(liveEvent);
        public void SetViewers(int count) { }
        public GameKind? Playing { get; private set; }
        public LunaWish? Wish { get; set; }
        public void Accompany(GameKind? game) => Playing = game;
        public LunaWish? TakeWish()
        {
            var taken = Wish;
            Wish = null;
            return taken;
        }
    }

    private readonly FakeLuna luna = new();
    private readonly RaceJournal journal = new(enabled: true);

    private GameHost Create()
    {
        var sessions = new SessionRegistry(["s1"], TestData.Rules, TestData.Straight, journal, TimeProvider.System);
        var defaults = Enum.GetValues<GameKind>().ToDictionary(
            g => g, _ => new GameSettings { CountdownSeconds = 0.5, RoundSeconds = 20, ResultsSeconds = 1, MinFighters = 4 });
        return new GameHost(sessions.Find("s1")!, defaults, journal, luna, "http://luna.test/escena", TimeProvider.System);
    }

    private static LiveEvent Event(LiveEventType type, string user, string? comment = null, Gift? gift = null) =>
        TestData.Event(type, user, gift) with { Comment = comment, Timestamp = DateTimeOffset.UtcNow };

    private static void Run(GameHost host, double seconds)
    {
        for (var i = 0; i < seconds * 10; i++)
        {
            host.Advance(TimeSpan.FromSeconds(0.1));
        }
    }

    [Fact]
    public void Al_cambiar_de_juego_el_publico_sigue_dentro()
    {
        var host = Create();
        host.Handle(Event(LiveEventType.Join, "ana"));
        host.Handle(Event(LiveEventType.Join, "luis"));
        foreach (var game in new[] { GameKind.Zombies, GameKind.Arena, GameKind.Racing })
        {
            host.Select(game);
            Run(host, 0.3);
            Assert.Equal((game, 2), (host.Stage().Game, host.Describe().Participants));
        }
    }

    [Fact]
    public void Un_suceso_repetido_no_cuenta_ni_tras_cambiar_de_juego()
    {
        var host = Create();
        var gift = Event(LiveEventType.Gift, "ana", gift: new Gift("g", "Rosa", 1, 3, "racha"));
        Assert.Equal(EventOutcome.Accepted, host.Handle(gift));
        host.Select(GameKind.Zombies);
        Assert.Equal(EventOutcome.Duplicate, host.Handle(gift));
        Assert.Equal(EventOutcome.Duplicate, host.Handle(gift with { EventId = "otro" }));
        var likes = Event(LiveEventType.Like, "ana") with { Likes = 5 };
        Assert.NotEqual(EventOutcome.Duplicate, host.Handle(likes));
        Assert.Equal(EventOutcome.Duplicate, host.Handle(likes));
    }

    [Fact]
    public void En_pausa_nada_avanza()
    {
        var host = Create();
        host.Select(GameKind.Arena);
        host.Handle(Event(LiveEventType.Join, "ana"));
        Run(host, 2);
        host.SetPaused(true);
        var before = host.Snapshot()!.ServerTimeMs;
        Run(host, 2);
        Assert.Equal(before, host.Snapshot()!.ServerTimeMs);
        host.SetPaused(false);
        Run(host, 1);
        Assert.True(host.Snapshot()!.ServerTimeMs > before);
    }

    [Fact]
    public void De_viva_voz_se_deja_el_juego_y_se_vuelve_donde_estaba()
    {
        var host = Create();
        host.Select(GameKind.Arena);
        host.Handle(Event(LiveEventType.Join, "ana"));
        Run(host, 2);
        luna.Wish = new LunaWish(null);
        Run(host, 0.1);
        Assert.True(host.Stage().LunaRoom);
        Assert.Null(luna.Playing);

        var before = host.Snapshot()!.ServerTimeMs;
        var said = luna.Said.Count;
        host.Handle(Event(LiveEventType.Comment, "ana", "saltar")); // En su cuarto, hasta las órdenes son charla.
        Run(host, 3);
        Assert.Equal(("saltar", before, said), (luna.Heard[^1].Comment, host.Snapshot()!.ServerTimeMs, luna.Said.Count));

        luna.Wish = new LunaWish(GameKind.Arena);
        Run(host, 1);
        Assert.Equal((false, GameKind.Arena), (host.Stage().LunaRoom, luna.Playing));
        Assert.True(host.Snapshot()!.ServerTimeMs > before);
        Assert.Equal(1, host.Describe().Participants);
    }

    [Fact]
    public void Se_puede_volver_a_otro_juego_o_desde_el_panel()
    {
        var host = Create();
        host.ShowLunaRoom();
        luna.Wish = new LunaWish(GameKind.Zombies);
        Run(host, 0.1);
        Assert.Equal((false, GameKind.Zombies), (host.Stage().LunaRoom, host.Game));
        host.ShowLunaRoom();
        host.Select(GameKind.Zombies);
        Assert.False(host.Stage().LunaRoom);
    }

    [Theory]
    [InlineData("room", true, null)]
    [InlineData("zombies", true, GameKind.Zombies)]
    [InlineData("7", false, null)]
    [InlineData("otra cosa", false, null)]
    public void Solo_se_entienden_las_pantallas_que_existen(string wants, bool isKnown, GameKind? game) =>
        Assert.Equal((isKnown, game), (Racing.WebApi.Luna.LunaLink.WishOf(wants) is not null, Racing.WebApi.Luna.LunaLink.WishOf(wants)?.Game));

    [Fact]
    public void Luna_conversa_pero_no_recibe_las_ordenes_ni_los_regalos_que_ya_narra()
    {
        var host = Create();
        host.Handle(Event(LiveEventType.Comment, "ana", "TURBO"));
        host.Handle(Event(LiveEventType.Comment, "ana", "hola Luna, ¿qué es un firewall?"));
        host.Handle(Event(LiveEventType.Gift, "ana", gift: new Gift("g", "Rosa", 1, 1)));
        host.Handle(Event(LiveEventType.Gift, "ana", gift: new Gift("g", "Galaxia", 1000, 1)));
        Assert.Equal([LiveEventType.Comment, LiveEventType.Gift], luna.Heard.Select(e => e.Type));
        Assert.StartsWith("hola", luna.Heard[0].Comment, StringComparison.Ordinal);
    }

    [Fact]
    public void La_votacion_cambia_de_juego_y_cada_persona_vota_una_vez()
    {
        var host = Create();
        host.OpenVote();
        Assert.Throws<InvalidOperationException>(host.OpenVote);
        host.Handle(Event(LiveEventType.Comment, "ana", "2"));
        host.Handle(Event(LiveEventType.Comment, "ana", "3"));
        host.Handle(Event(LiveEventType.Comment, "luis", "3"));
        Assert.Equal([0, 0, 2], host.Stage().Vote!.Options.Select(o => o.Votes));
        Run(host, 26);
        Assert.Equal(GameKind.Arena, host.Stage().Game);
        Assert.Null(host.Stage().Vote);

        host.OpenVote();
        host.Select(GameKind.Zombies);
        Assert.Null(host.Stage().Vote); // Elegir a mano la cierra: si no, lo desharía al terminar.
    }

    [Fact]
    public void Una_partida_se_narra_y_se_guarda_una_sola_vez()
    {
        var host = Create();
        host.Select(GameKind.Arena);
        for (var i = 0; i < 6; i++)
        {
            host.Handle(Event(LiveEventType.Join, $"p{i}"));
        }
        Run(host, 21.5);
        var played = Assert.Single(ReadJournal().OfType<RoundPlayed>());
        Assert.Equal(6, played.Result.Standings.Count);
        Assert.Contains(luna.Said, n => n.Priority == (int)MomentPriority.RoundEnd && n.Names is [{ Length: > 0 }, ..]);
        Assert.All(luna.Said, n => Assert.DoesNotContain("{n}", n.Text, StringComparison.Ordinal));
    }

    [Fact]
    public void Unos_ajustes_absurdos_se_rechazan()
    {
        var host = Create();
        Assert.Throws<InvalidOperationException>(() => host.Configure(GameKind.Arena, new GameSettings { RoundSeconds = -1 }));
        host.Configure(GameKind.Arena, new GameSettings { RoundSeconds = 90 });
        Assert.Equal(90, host.SettingsOf(GameKind.Arena).RoundSeconds);
        Assert.Single(ReadJournal().OfType<SettingsChanged>());
    }

    [Fact]
    public void El_narrador_elige_lo_importante_y_no_se_atropella()
    {
        var narrator = new Narrator();
        narrator.Observe(
            GameKind.Arena,
            [
                new Moment(MomentKind.Eliminated, MomentPriority.Elimination, "ana", Amount: 5),
                new Moment(MomentKind.ZoneMoves, MomentPriority.Emergency, Amount: 5),
            ],
            now: 10);
        var first = narrator.Next(GameKind.Arena, 10)!;
        Assert.True(first.Interrupts);
        Assert.Null(narrator.Next(GameKind.Arena, 10.1));
        // Lo que se queda viejo ya no se cuenta.
        narrator.Observe(GameKind.Arena, [new Moment(MomentKind.Eliminated, MomentPriority.Elimination, "luis", Amount: 4)], 11);
        Assert.Null(narrator.Next(GameKind.Arena, 17));
    }

    private List<JournalEntry> ReadJournal()
    {
        List<JournalEntry> entries = [];
        while (journal.Reader.TryRead(out var entry))
        {
            entries.Add(entry);
        }
        return entries;
    }
}

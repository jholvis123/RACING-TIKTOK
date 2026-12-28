using Racing.Application;
using Racing.Domain;

namespace Racing.Tests;

public class InteractionTests
{
    private static readonly RaceRules Rules = TestData.Rules;

    private static LiveSession Running(params string[] users)
    {
        var session = TestData.Session();
        foreach (var user in users) session.Join(user);
        session.Run(30);
        return session;
    }

    private static EventOutcome Like(LiveSession session, string user, int likes, string? id = null) =>
        session.Handle(TestData.Event(LiveEventType.Like, user, id: id) with { Likes = likes });

    private static Gift Worth(int diamonds, int count = 1, string? streak = null) =>
        new("x", "Regalo", diamonds, count, streak);

    [Fact]
    public void Los_likes_de_una_persona_se_acumulan_hasta_dar_impulso_a_su_coche()
    {
        var session = Running("ana", "luis");
        Like(session, "ana", 30);
        Assert.Equal(0, session.Car("ana").BoostSeconds);
        Like(session, "ana", 80);
        Assert.Equal(2 * Rules.LikeBoostSeconds, session.Car("ana").BoostSeconds, 6);
        Like(session, "ana", 40); // 10 que sobraban y 40.
        Assert.Equal(3 * Rules.LikeBoostSeconds, session.Car("ana").BoostSeconds, 6);
        Assert.Equal(0, session.Car("luis").BoostSeconds);
    }

    [Fact]
    public void Sin_participar_se_avanza_despacio_y_cuanto_mas_se_toca_mas_se_corre()
    {
        var session = Running("quieto", "lento", "rapido");
        for (var second = 0; second < 40; second++)
        {
            Like(session, "lento", 1);
            Like(session, "rapido", 5);
            session.Run(1);
        }
        const double kmh = 3.6;
        Assert.InRange(session.Car("quieto").Speed * kmh, 9, 11);
        Assert.InRange(session.Car("lento").Speed * kmh, 25, 45);
        Assert.InRange(session.Car("rapido").Speed * kmh, 120, Rules.MaxSpeed * kmh);
        Assert.Equal(["rapido", "lento", "quieto"], session.Race.Ranking.Select(r => r.Player.Id.ExternalId));

        // Al dejar de tocar, pierde la mitad de lo ganado cada 10 s.
        var gained = session.Car("lento").Momentum;
        session.Run(Rules.MomentumHalfLife);
        Assert.Equal(gained / 2, session.Car("lento").Momentum, 3);
    }

    [Fact]
    public void Ni_tocando_sin_parar_se_alcanza_a_quien_envia_un_regalo()
    {
        var session = Running("toca", "regala");
        Like(session, "toca", 49);
        Like(session, "toca", 49);
        session.Run(12);
        session.Give("regala", Worth(20));
        for (var second = 0; second < 7; second++)
        {
            Like(session, "toca", 6);
            session.Run(1);
        }
        Assert.InRange(session.Car("toca").Speed, 0, Rules.CruiseSpeed * (1 + Rules.PaceVariation));
        Assert.True(session.Car("regala").Speed > session.Car("toca").Speed);
        session.Run(3); // Agotado el impulso, conserva inercia en lugar de clavarse.
        Assert.False(session.Car("regala").IsBoosting);
        Assert.True(session.Car("regala").Speed > 40);
    }

    [Fact]
    public void Los_likes_de_la_cuenta_atras_dan_ventaja_en_la_salida()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Join("luis");
        session.Run(5);
        Like(session, "luis", 30);
        session.Run(7);
        Assert.Equal("luis", session.Race.Ranking[0].Player.Id.ExternalId);
    }

    [Fact]
    public void Un_aviso_de_likes_repetido_no_cuenta_y_no_hace_olvidar_los_regalos()
    {
        var session = Running("ana");
        session.Give("ana", TestData.Rose(), "g1");
        for (var i = 0; i <= LiveSession.RememberedEvents; i++) Like(session, "ana", 1, $"l{i}");
        Assert.Equal(EventOutcome.Duplicate, session.Give("ana", TestData.Rose(), "g1"));
        Assert.Equal(EventOutcome.Duplicate, Like(session, "ana", 1, "l20000"));
    }

    [Fact]
    public void Al_alcanzar_la_meta_todos_reciben_el_mismo_impulso_una_vez()
    {
        var session = Running("ana", "luis", "eva");
        for (var i = 0; i < 26; i++) Like(session, $"fan{i}", 20);
        session.Step();
        Assert.True(session.IsCrowdBoosting);
        Assert.Equal(20, session.CrowdLikes);
        Assert.All(session.Race.Ranking, r => Assert.InRange(r.BoostSeconds, 4.9, 5));
        session.Run(Rules.CrowdBoostSeconds + 0.1);
        Assert.False(session.IsCrowdBoosting);
        Assert.All(session.Race.Ranking, r => Assert.Equal(0, r.BoostSeconds));
    }

    [Fact]
    public void La_meta_crece_con_los_coches_pero_no_a_mitad_de_camino()
    {
        var session = Running([.. Enumerable.Range(1, 10).Select(i => $"u{i}")]);
        Assert.Equal(1500, session.CrowdLikeGoal);
        for (var i = 11; i <= 20; i++) session.Join($"u{i}");
        session.Step();
        Assert.Equal(1500, session.CrowdLikeGoal);
        Like(session, "u1", 1500);
        session.Step();
        Assert.True(session.IsCrowdBoosting);
        Assert.Equal((0, 3000), (session.CrowdLikes, session.CrowdLikeGoal));
    }

    [Fact]
    public void La_meta_alcanzada_en_el_podio_espera_a_la_siguiente_salida()
    {
        var session = Running("ana");
        session.FinishRace();
        Like(session, "fan", 1300);
        session.Run(Rules.ResultsSeconds + 5);
        Assert.False(session.IsCrowdBoosting);
        session.Run(6);
        Assert.True(session.IsCrowdBoosting);
        Assert.Equal(300, session.CrowdLikes);
    }

    [Theory]
    [InlineData(29, null, false)]
    [InlineData(30, GiftTier.Big, false)]
    [InlineData(500, GiftTier.Legendary, true)]
    public void El_valor_del_regalo_decide_la_camara_y_el_coche_dorado(int diamonds, GiftTier? tier, bool gold)
    {
        var session = Running("ana");
        session.Give("ana", Worth(diamonds));
        Assert.Equal(tier, session.Spotlight?.Tier);
        Assert.Equal(gold, session.Car("ana").IsGold);
        session.Run(Rules.LegendarySpotlightSeconds + 0.1);
        Assert.Null(session.Spotlight);
        Assert.Equal(gold, session.Car("ana").IsGold);
        session.FinishRace();
        session.Run(Rules.ResultsSeconds + 1);
        Assert.False(session.Car("ana").IsGold);
    }

    [Fact]
    public void Una_racha_se_celebra_una_vez_al_alcanzar_cada_categoria()
    {
        var session = Running("ana");
        for (var total = 1; total <= 40; total++) session.Give("ana", TestData.Rose(total, "r"));
        Assert.Equal(GiftTier.Big, session.Spotlight?.Tier);
        Assert.Equal(GiftTier.Big, session.Feed.Last().Tier);
        session.Run(Rules.BigSpotlightSeconds + 0.1);
        Assert.Null(session.Spotlight);
        Assert.Equal(40, session.Car("ana").Diamonds);
    }

    [Fact]
    public void La_camara_atiende_por_turnos_y_un_regalo_mayor_adelanta_a_los_que_esperan()
    {
        var session = Running("ana", "luis", "eva");
        session.Give("ana", Worth(30));
        session.Give("luis", Worth(30));
        session.Give("eva", Worth(500));
        var order = new List<string>();
        for (var i = 0; i < 25 / Race.StepSeconds; i++)
        {
            if (session.Spotlight is { } s && order.LastOrDefault() != s.PlayerId.ExternalId) order.Add(s.PlayerId.ExternalId);
            session.Step();
        }
        Assert.Equal(["ana", "eva", "luis"], order);
    }

    [Fact]
    public void En_la_recta_final_el_impulso_de_regalos_y_likes_se_multiplica()
    {
        var session = Running("ana", "luis");
        Assert.False(session.Race.IsFinalSprint);
        session.Run(session.Race.RemainingSeconds - Rules.FinalSprintSeconds);
        Assert.True(session.Race.IsFinalSprint);
        session.Give("ana", TestData.Rose());
        Like(session, "luis", 50);
        Assert.Equal(8, session.Car("ana").BoostSeconds, 6);
        Assert.Equal(4, session.Car("luis").BoostSeconds, 6);
    }

    [Fact]
    public void El_apoyo_se_reconoce_por_monedas_y_lo_del_podio_pasa_a_la_siguiente_carrera()
    {
        var session = Running("ana", "luis", "eva");
        session.Give("luis", Worth(5, 2));
        session.Give("ana", Worth(100));
        Assert.Equal(["ana", "luis"], session.Race.TopSupporters(3).Select(r => r.Player.Id.ExternalId));
        session.Run(Rules.BigSpotlightSeconds + 0.1);
        session.FinishRace();
        session.Give("eva", Worth(600));
        session.Run(Rules.ResultsSeconds + 1);
        Assert.Equal((600L, true), (session.Car("eva").Diamonds, session.Car("eva").IsGold));
        Assert.Equal(GiftTier.Legendary, session.Spotlight?.Tier);
        Assert.Equal("eva", Assert.Single(session.Race.TopSupporters(3)).Player.Id.ExternalId);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(10_001, false)]
    public void Se_rechazan_cantidades_de_likes_imposibles(int likes, bool valid) =>
        Assert.Equal(valid, LiveEventValidator.Validate(
            TestData.Event(LiveEventType.Like, "ana") with { Likes = likes }).Error is null);

    [Fact]
    public void Los_likes_no_se_guardan_y_la_pantalla_recibe_las_reglas_del_servidor()
    {
        var journal = new RaceJournal(enabled: true);
        var host = new SessionRegistry(["s1"], Rules, TestData.Straight, journal, TimeProvider.System).Find("s1")!;
        host.Handle(TestData.Event(LiveEventType.Like, "ana") with { Likes = 7 });
        Assert.IsType<RaceChanged>(Assert.Single(Drain(journal)));
        var interaction = host.Snapshot().Interaction;
        Assert.Equal((7, 500), (interaction.Likes, interaction.LikeGoal));
        Assert.Equal(new GuideDto(50, 30, 500, 2), interaction.Guide);
    }

    private static IEnumerable<JournalEntry> Drain(RaceJournal journal)
    {
        while (journal.Reader.TryRead(out var entry)) yield return entry;
    }
}

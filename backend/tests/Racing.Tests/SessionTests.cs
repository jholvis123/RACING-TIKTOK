using Racing.Application;
using Racing.Domain;

namespace Racing.Tests;

public class SessionTests
{
    [Fact]
    public void Un_espectador_repetido_conserva_su_unico_coche()
    {
        var session = TestData.Session();
        session.Join("ana");
        var car = session.Car("ana");
        session.Join("ana");
        Assert.Same(car, session.Car("ana"));
        Assert.Single(session.Race.Ranking);
    }

    [Fact]
    public void Al_bajar_los_espectadores_se_retiran_al_instante_los_coches_que_sobran()
    {
        var session = TestData.Session();
        foreach (var user in new[] { "regala", "a", "b", "c" }) session.Join(user);
        session.Give("regala", TestData.Rose());
        session.Run(20);
        session.Handle(TestData.Event(LiveEventType.Comment, "a"));
        session.Join("nuevo");

        session.ReportViewers(2); // «nuevo» acaba de llegar y TikTok aún no lo cuenta.
        Assert.Equal(["a", "nuevo", "regala"], Racers(session));
        Assert.Equal([1, 2, 3], session.Race.Ranking.Select(r => r.Position));
        session.Run(5);
        session.ReportViewers(1);
        Assert.Equal(["regala"], Racers(session));
        session.ReportViewers(0);
        Assert.Empty(session.Race.Ranking);
    }

    [Fact]
    public void Al_irse_gente_baja_la_meta_de_likes()
    {
        var session = TestData.Session();
        for (var i = 0; i < 20; i++) session.Join($"u{i}");
        session.Run(20);
        Assert.Equal(3000, session.CrowdLikeGoal);
        session.ReportViewers(2);
        Assert.Equal(500, session.CrowdLikeGoal);
        for (var i = 0; i < 20; i++) session.Join($"n{i}");
        session.ReportViewers(22);
        Assert.Equal(500, session.CrowdLikeGoal);
    }

    [Fact]
    public void Quien_vuelve_recupera_su_coche_con_su_distancia_y_su_impulso()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Join("luis");
        session.Give("ana", new Gift("x", "Galaxia", 1000, 1));
        session.Run(20);
        var (car, distance, boost) = (session.Car("ana"), session.Car("ana").Distance, session.Car("ana").BoostSeconds);
        session.ReportViewers(0);
        session.Run(10);
        session.Handle(TestData.Event(LiveEventType.Comment, "ana"));
        Assert.Same(car, session.Car("ana"));
        Assert.Equal((distance, boost, true), (car.Distance, car.BoostSeconds, car.IsGold));
        Assert.Equal(1, car.Position);
    }

    private static IEnumerable<string> Racers(LiveSession session) =>
        session.Race.Ranking.Select(r => r.Player.Id.ExternalId).Order();

    [Fact]
    public void Quien_se_desconecta_sale_al_instante_y_al_volver_recupera_su_coche()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Run(30);
        var car = session.Car("ana");
        session.Handle(TestData.Event(LiveEventType.Leave, "ana"));
        Assert.False(car.Player.IsConnected);
        var before = car.Distance;
        Assert.Empty(session.Race.Ranking);
        session.Run(10);
        session.Join("ana");
        Assert.True(car.Player.IsConnected);
        Assert.Same(car, session.Car("ana"));
        Assert.Equal(before, car.Distance);
    }

    [Fact]
    public void Un_aviso_de_salida_atrasado_no_desconecta_a_quien_ya_volvio()
    {
        var session = TestData.Session();
        var now = DateTimeOffset.UnixEpoch;
        session.Handle(TestData.Event(LiveEventType.Join, "ana") with { Timestamp = now.AddSeconds(9) });
        var late = TestData.Event(LiveEventType.Leave, "ana") with { Timestamp = now.AddSeconds(5) };
        Assert.Equal(EventOutcome.Ignored, session.Handle(late));
        Assert.True(session.Car("ana").Player.IsConnected);
    }

    [Fact]
    public void Un_regalo_atrasado_cuenta_pero_no_reconecta_a_quien_se_fue()
    {
        var session = TestData.Session();
        var now = DateTimeOffset.UnixEpoch;
        session.Join("ana");
        session.Handle(TestData.Event(LiveEventType.Leave, "ana") with { Timestamp = now.AddSeconds(9) });
        session.Handle(TestData.Event(LiveEventType.Gift, "ana", TestData.Rose()) with { Timestamp = now.AddSeconds(5) });
        Assert.False(session.Car("ana").Player.IsConnected);
        Assert.Equal(4, session.Car("ana").BoostSeconds, 6);
    }

    [Fact]
    public void Quien_sigue_desconectado_no_ocupa_plaza_en_la_siguiente_carrera()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Join("luis");
        session.Run(30);
        session.Handle(TestData.Event(LiveEventType.Leave, "ana"));
        session.FinishRace();
        session.Run(12);
        Assert.Equal(["luis"], session.Race.Ranking.Select(r => r.Player.Id.ExternalId));
        Assert.Equal(EventOutcome.Ignored, session.Handle(TestData.Event(LiveEventType.Leave, "nadie")));
    }

    [Fact]
    public void Quien_lleva_mucho_sin_actividad_no_sale_en_la_siguiente_pero_vuelve_al_interactuar()
    {
        var session = TestData.Session(TestData.Rules with { InactiveSeconds = 150 });
        session.Join("ana");
        session.Join("luis");
        session.Run(100);
        session.Handle(TestData.Event(LiveEventType.Comment, "luis"));
        session.Run(103);
        Assert.Equal(2, session.Race.Number);
        Assert.Equal(["luis"], session.Race.Ranking.Select(r => r.Player.Id.ExternalId));
        session.Handle(TestData.Event(LiveEventType.Comment, "ana"));
        Assert.Equal(2, session.Race.Ranking.Count);
    }

    [Fact]
    public void Con_la_carrera_llena_espera_a_la_siguiente()
    {
        var session = TestData.Session(TestData.Rules with { MaxRacers = 2 });
        session.Join("a");
        session.Join("b");
        Assert.Equal(EventOutcome.RaceFull, session.Join("c"));
        session.Run(191);
        session.Run(12);
        Assert.Equal(2, session.Race.Ranking.Count);
        Assert.NotNull(session.Race.Find(TestData.Id("c")));
    }

    [Fact]
    public void Las_sesiones_no_interfieren()
    {
        var first = TestData.Session(id: "uno");
        var second = TestData.Session(id: "dos");
        first.Join("ana");
        second.Join("ana");
        first.Run(30);
        first.Give("ana", TestData.Rose());
        Assert.Equal(RaceStatus.Waiting, second.Race.Status);
        Assert.Equal(0, second.Car("ana").BoostSeconds);
        first.Reset();
        Assert.NotNull(second.Race.Find(TestData.Id("ana")));
    }

    [Fact]
    public void Reiniciar_vacia_la_sesion_y_prepara_otra_carrera()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Run(191);
        session.Reset();
        Assert.Empty(session.Race.Ranking);
        Assert.Equal(RaceStatus.Waiting, session.Race.Status);
        Assert.Equal(2, session.Race.Number);
    }

    [Fact]
    public void Olvida_a_los_menos_recientes_para_no_crecer_sin_limite()
    {
        var session = TestData.Session(TestData.Rules with { MaxRacers = 1, MaxViewers = 3 });
        for (var i = 0; i < 10; i++) session.Join($"u{i}");
        Assert.Equal(EventOutcome.Ignored, session.Handle(TestData.Event(LiveEventType.Leave, "u3")));
        Assert.Equal(EventOutcome.Accepted, session.Handle(TestData.Event(LiveEventType.Leave, "u9")));
        Assert.Equal(EventOutcome.Accepted, session.Handle(TestData.Event(LiveEventType.Leave, "u0")));
    }

    [Theory]
    [InlineData("", "ana", null)]
    [InlineData("u1 ", "ana", null)]
    [InlineData("u1", " \u202E\u0007 ", null)]
    [InlineData("u1", "ana", 0)]
    [InlineData("u1", "ana", -5)]
    [InlineData("u1", "ana", 1_000_000)]
    public void Rechaza_sucesos_no_validos(string user, string name, int? giftCount)
    {
        var type = giftCount is null ? LiveEventType.Join : LiveEventType.Gift;
        var gift = giftCount is { } count ? TestData.Rose(count) : null;
        var candidate = TestData.Event(type, user, gift) with { Username = name };
        Assert.NotNull(LiveEventValidator.Validate(candidate).Error);
    }

    [Fact]
    public void Rechaza_un_regalo_sin_datos_y_limpia_los_nombres()
    {
        Assert.NotNull(LiveEventValidator.Validate(TestData.Event(LiveEventType.Gift, "u1")).Error);
        var candidate = TestData.Event(LiveEventType.Join, "u1") with { Username = " a\u202Ena\n" + new string('x', 90) };
        var name = LiveEventValidator.Validate(candidate).Event!.Username;
        Assert.StartsWith("anax", name);
        Assert.True(name.Length <= 40);
    }

    [Fact]
    public void El_mismo_identificador_en_dos_proveedores_son_dos_personas()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Handle(TestData.Event(LiveEventType.Join, "ana") with { Provider = "otro" });
        Assert.Equal(2, session.Race.Ranking.Count);
    }

    [Fact]
    public void Tras_un_reinicio_no_repite_regalos_ni_numeros_de_carrera()
    {
        var gift = TestData.Event(LiveEventType.Gift, "ana", TestData.Rose(3, "r1"));
        var session = new LiveSession(
            "s1",
            TestData.Rules,
            new SpeedProfile(TestData.Straight, TestData.Rules),
            new SessionPast(7, [gift]));
        Assert.Equal(8, session.Race.Number);
        Assert.Equal(EventOutcome.Duplicate, session.Handle(gift));
        session.Give("ana", TestData.Rose(4, "r1"));
        Assert.Equal(4, session.Car("ana").BoostSeconds, 6); // Solo la unidad nueva.
    }

    [Fact]
    public void Las_reglas_incoherentes_impiden_arrancar() =>
        Assert.Throws<InvalidOperationException>(() => new RaceRules { MaxSpeed = 1 }.EnsureValid());
}

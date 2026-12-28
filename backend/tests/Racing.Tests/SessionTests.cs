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
    public void Quien_se_reconecta_recupera_su_coche_donde_este()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Run(30);
        var car = session.Car("ana");
        session.Handle(TestData.Event(LiveEventType.Leave, "ana"));
        Assert.False(car.Player.IsConnected);
        session.Run(10);
        session.Join("ana");
        Assert.True(car.Player.IsConnected);
        Assert.Same(car, session.Car("ana"));
        Assert.True(car.Distance > 1000);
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
        Assert.Equal(["luis"], session.Race.Ranking.Select(r => r.Player.Id));
        Assert.Equal(EventOutcome.Ignored, session.Handle(TestData.Event(LiveEventType.Leave, "nadie")));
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
        Assert.NotNull(session.Race.Find("c"));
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
        Assert.NotNull(second.Race.Find("ana"));
    }

    [Fact]
    public void Reiniciar_vacia_la_sesion_pero_conserva_los_resultados()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Run(191);
        session.Reset();
        Assert.Empty(session.Race.Ranking);
        Assert.Equal(RaceStatus.Waiting, session.Race.Status);
        Assert.Single(session.History);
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
    public void Las_reglas_incoherentes_impiden_arrancar() =>
        Assert.Throws<InvalidOperationException>(() => new RaceRules { MaxSpeed = 1 }.EnsureValid());
}

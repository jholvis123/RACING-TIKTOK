using Racing.Domain;

namespace Racing.Tests;

public class GiftTests
{
    private static LiveSession Running(params string[] users)
    {
        var session = TestData.Session();
        foreach (var user in users) session.Join(user);
        session.Run(30);
        return session;
    }

    [Fact]
    public void Una_rosa_acelera_4_segundos_y_despues_se_agota()
    {
        var session = Running("ana");
        session.Give("ana", TestData.Rose());
        Assert.Equal(4, session.Car("ana").BoostSeconds, 6);
        session.Run(3);
        Assert.InRange(session.Car("ana").Speed, 40, 50); // Desde 10 km/h.
        session.Run(4);
        Assert.Equal(0, session.Car("ana").BoostSeconds);
        Assert.InRange(session.Car("ana").Speed, 30, 60);
        session.Run(60);
        Assert.InRange(session.Car("ana").Speed, 2.5, 4);
    }

    [Fact]
    public void Sin_regla_propia_cuentan_los_diamantes()
    {
        var rules = TestData.Rules;
        Assert.Equal(2, rules.BoostSecondsFor(new Gift("otro", "Otro", 5, 1), 1), 6);
        Assert.Equal(40, rules.BoostSecondsFor(new Gift("otro", "Otro", 100, 1), 1), 6);
    }

    [Fact]
    public void Ningun_regalo_supera_los_limites_de_velocidad_ni_de_duracion()
    {
        var session = Running("ana");
        for (var i = 0; i < 50; i++) session.Give("ana", new Gift("x", "Galaxia", 1000, 99));
        Assert.Equal(60, session.Car("ana").BoostSeconds);
        for (var i = 0; i < 400; i++)
        {
            session.Step();
            Assert.InRange(session.Car("ana").Speed, 0, 80);
        }
    }

    [Fact]
    public void El_impulso_se_reparte_en_tramos_con_descanso_sin_perder_segundos()
    {
        var session = Running("ana");
        session.Give("ana", new Gift("x", "Corona", 60, 1)); // 24 s
        var pattern = new List<(bool Boosting, int Steps)>();
        for (var i = 0; i < 40 / Race.StepSeconds; i++)
        {
            session.Step();
            var boosting = session.Car("ana").IsBoosting;
            if (pattern.Count == 0 || pattern[^1].Boosting != boosting) pattern.Add((boosting, 0));
            pattern[^1] = (boosting, pattern[^1].Steps + 1);
        }
        Assert.Equal([(true, 200), (false, 40), (true, 200), (false, 40), (true, 80)], pattern.Take(5));
    }

    [Fact]
    public void Una_pausa_minima_entre_regalos_no_evita_el_descanso()
    {
        var session = Running("ana");
        session.Give("ana", new Gift("x", "Regalo", 24, 1)); // 9,6 s
        session.Run(9.7);
        session.Give("ana", TestData.Rose());
        session.Run(1.5);
        Assert.False(session.Car("ana").IsBoosting);
        Assert.True(session.Car("ana").BoostSeconds > 0);
    }

    [Fact]
    public void El_mismo_suceso_no_se_procesa_dos_veces()
    {
        var session = Running("ana");
        Assert.Equal(EventOutcome.Accepted, session.Give("ana", TestData.Rose(), "g1"));
        Assert.Equal(EventOutcome.Duplicate, session.Give("ana", TestData.Rose(), "g1"));
        Assert.Equal(4, session.Car("ana").BoostSeconds, 6);
    }

    [Theory]
    [InlineData(new[] { 1, 2, 3, 3 })]
    [InlineData(new[] { 3, 1, 2 })]
    [InlineData(new[] { 1, 3 })]
    public void Una_racha_suma_cada_unidad_una_vez_aunque_los_avisos_se_repitan_desordenen_o_pierdan(int[] totals)
    {
        var session = Running("ana");
        foreach (var total in totals) session.Give("ana", TestData.Rose(total, "racha-1"));
        Assert.Equal(12, session.Car("ana").BoostSeconds, 6);
    }

    [Fact]
    public void Una_racha_ocupa_una_sola_entrada_con_el_total()
    {
        var session = Running("ana");
        session.Give("ana", TestData.Rose(1, "r1"));
        var id = session.Feed.Last().Id;
        session.Handle(TestData.Event(LiveEventType.Follow, "ana"));
        for (var total = 2; total <= 5; total++) session.Give("ana", TestData.Rose(total, "r1"));
        var entry = Assert.Single(session.Feed, e => e.Type == LiveEventType.Gift);
        Assert.Equal((id, 5), (entry.Id, entry.GiftCount));
        Assert.Same(entry, session.Feed.Last());
    }

    [Fact]
    public void Dos_rachas_y_dos_personas_no_se_mezclan()
    {
        var session = Running("ana", "luis");
        session.Give("ana", TestData.Rose(2, "r1"));
        session.Give("ana", TestData.Rose(1, "r2"));
        session.Give("luis", TestData.Rose(1, "r1"));
        Assert.Equal(12, session.Car("ana").BoostSeconds, 6);
        Assert.Equal(4, session.Car("luis").BoostSeconds, 6);
    }

    [Fact]
    public void Un_regalo_durante_el_podio_se_guarda_para_la_siguiente_carrera()
    {
        var session = Running("ana");
        session.FinishRace();
        session.Give("ana", TestData.Rose());
        Assert.Equal(EventOutcome.Accepted, session.Join("luis"));
        session.Run(12);
        Assert.Equal(2, session.Race.Number);
        Assert.Equal(4, session.Car("ana").BoostSeconds, 6);
        Assert.NotNull(session.Race.Find(TestData.Id("luis")));
    }

    [Fact]
    public void Un_regalo_de_alguien_desconocido_le_da_coche_e_impulso()
    {
        var session = Running("ana");
        session.Give("nuevo", TestData.Rose());
        Assert.Equal(4, session.Car("nuevo").BoostSeconds, 6);
    }
}

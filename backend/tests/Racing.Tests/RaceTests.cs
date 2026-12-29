using Racing.Domain;

namespace Racing.Tests;

public class RaceTests
{
    [Fact]
    public void Dura_10_segundos_de_cuenta_atras_y_180_de_carrera()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Step();
        Assert.Equal(RaceStatus.Countdown, session.Race.Status);
        session.Run(9.9);
        Assert.Equal(RaceStatus.Countdown, session.Race.Status);
        session.Run(0.1);
        Assert.Equal(RaceStatus.Running, session.Race.Status);
        session.Run(179.95);
        Assert.Equal(RaceStatus.Running, session.Race.Status);
        session.Run(0.05);
        Assert.Equal(RaceStatus.Finished, session.Race.Status);
    }

    [Fact]
    public void Nadie_se_mueve_antes_de_la_salida()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Run(9);
        Assert.Equal(0, session.Car("ana").Distance);
    }

    [Fact]
    public void Quien_entra_tarde_sale_de_la_linea_sin_detener_la_carrera()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Run(60);
        var before = session.Car("ana").Distance;
        Assert.Equal(EventOutcome.Accepted, session.Join("luis"));
        Assert.Equal(0, session.Car("luis").Distance);
        Assert.Equal(2, session.Car("luis").Position);
        session.Run(5);
        Assert.True(session.Car("ana").Distance > before);
        Assert.True(session.Car("luis").Distance > 0);
    }

    [Fact]
    public void Gana_quien_recorre_mas_distancia_y_el_resultado_queda_cerrado()
    {
        var session = TestData.Session();
        session.Join("ana");
        session.Join("luis");
        session.Give("luis", TestData.Rose(3));
        session.Run(191);
        var result = session.Race.Result!;
        Assert.Equal(["luis", "ana"], result.Standings.Select(s => s.PlayerId.ExternalId));
        Assert.True(result.Standings[0].Distance > result.Standings[1].Distance);

        var official = result.Standings[0].Distance;
        session.Run(5);
        Assert.Equal(0, session.Car("luis").Speed); // Se ha detenido tras la meta.
        Assert.Equal(official, session.Race.Result!.Standings[0].Distance);
        Assert.Equal(1, session.Car("luis").Position);
    }

    [Fact]
    public void Los_mismos_sucesos_producen_el_mismo_resultado()
    {
        static IEnumerable<(string, double)> Play()
        {
            var session = TestData.Session();
            foreach (var user in Enumerable.Range(1, 20)) session.Join($"u{user}");
            session.Run(40);
            session.Give("u7", TestData.Rose(2));
            session.Run(152);
            return session.Race.Result!.Standings.Select(s => (s.PlayerId.ExternalId, s.Distance));
        }
        Assert.Equal(Play(), Play());
    }

    [Fact]
    public void Sin_regalos_la_diferencia_final_es_menor_que_lo_que_aporta_una_rosa()
    {
        var session = TestData.Session();
        foreach (var user in Enumerable.Range(1, 200)) session.Join($"u{user}");
        session.Run(191);
        var standings = session.Race.Result!.Standings;
        Assert.InRange(standings[0].Distance - standings[^1].Distance, 0.1, 60);
    }

    [Fact]
    public void Frena_antes_de_las_curvas()
    {
        var curvature = Enumerable.Range(0, 250).Select(i => i is >= 100 and < 120 ? 0.03 : 0).ToArray();
        var profile = new SpeedProfile(new TrackData(1000, curvature), TestData.Rules);
        Assert.Equal(Math.Sqrt(30 / 0.03), profile.LimitAt(420), 3);
        Assert.InRange(profile.LimitAt(390), 32, 45);
        Assert.True(profile.LimitAt(100) > 100);
    }

    [Fact]
    public void Una_carrera_finalizada_o_en_marcha_no_se_puede_iniciar()
    {
        var session = TestData.Session();
        session.StartRace();
        Assert.Throws<InvalidOperationException>(session.FinishRace); // Aún en la cuenta atrás.
        session.StartRace(); // La acorta.
        while (session.Race.Status == RaceStatus.Countdown)
        {
            session.Step();
        }
        Assert.Throws<InvalidOperationException>(session.StartRace);
    }
}

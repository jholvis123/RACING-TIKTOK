namespace Racing.Domain;

/// <summary>Reglas del juego. Se configuran en el servidor; ningún cliente puede cambiarlas.</summary>
public sealed record RaceRules
{
    public double CountdownSeconds { get; init; } = 10;
    public double RaceSeconds { get; init; } = 180;

    /// <summary>Tiempo que se muestra el podio antes de la siguiente carrera.</summary>
    public double ResultsSeconds { get; init; } = 12;

    /// <summary>Encadena carreras mientras haya espectadores.</summary>
    public bool AutoStart { get; init; } = true;

    public int MaxRacers { get; init; } = 200;

    /// <summary>Espectadores recordados por sesión; al superarlo se olvida al menos reciente.</summary>
    public int MaxViewers { get; init; } = 5000;

    /// <summary>
    /// Sin actividad durante este tiempo no se sale en la siguiente carrera: TikTok no avisa de quién se va.
    /// Cualquier interacción devuelve el coche al momento.
    /// </summary>
    public double InactiveSeconds { get; init; } = 900;

    /// <summary>Velocidad de crucero en recta, en m/s.</summary>
    public double CruiseSpeed { get; init; } = 60;

    /// <summary>Límite absoluto en m/s, con cualquier impulso.</summary>
    public double MaxSpeed { get; init; } = 80;

    public double Acceleration { get; init; } = 14;
    public double Braking { get; init; } = 24;

    /// <summary>Aceleración lateral admisible (m/s²): cuánto hay que frenar en las curvas.</summary>
    public double Grip { get; init; } = 30;

    /// <summary>
    /// Oscilación del ritmo de cada coche, de media nula: evita que todos vayan en fila sin dar
    /// ventaja permanente a nadie.
    /// </summary>
    public double PaceVariation { get; init; } = 0.03;

    /// <summary>Un impulso multiplica la velocidad; un regalo mayor lo hace durar más, no ir más rápido.</summary>
    public double BoostFactor { get; init; } = 1.3;

    public double BoostSecondsPerPoint { get; init; } = 0.4;

    /// <summary>Máximo de impulso acumulado por coche.</summary>
    public double MaxBoostSeconds { get; init; } = 60;

    /// <summary>Tramo máximo de impulso seguido. Lo que sobra no se pierde: se usa tras el descanso.</summary>
    public double BoostBurstSeconds { get; init; } = 10;

    public double BoostRestSeconds { get; init; } = 2;

    public double PointsPerDiamond { get; init; } = 1;

    /// <summary>Puntos de regalos concretos, por identificador; el resto usa los diamantes.</summary>
    public IReadOnlyDictionary<string, double> GiftPoints { get; init; } = new Dictionary<string, double>();

    public double BoostSecondsFor(Gift gift, int units)
    {
        var points = GiftPoints.TryGetValue(gift.Id, out var fixedPoints)
            ? fixedPoints
            : gift.Diamonds * PointsPerDiamond;
        return Math.Min(MaxBoostSeconds, points * units * BoostSecondsPerPoint);
    }

    /// <summary>Falla al arrancar si la configuración no tiene sentido.</summary>
    public void EnsureValid()
    {
        Require(CountdownSeconds >= 0 && RaceSeconds > 0 && ResultsSeconds >= 0, "las duraciones");
        Require(MaxRacers > 0 && MaxViewers >= MaxRacers, "MaxRacers y MaxViewers");
        Require(InactiveSeconds > 0, "InactiveSeconds");
        Require(CruiseSpeed > 0 && MaxSpeed >= CruiseSpeed, "CruiseSpeed y MaxSpeed");
        Require(Acceleration > 0 && Braking > 0 && Grip > 0, "la aceleración, la frenada y el agarre");
        Require(PaceVariation is >= 0 and < 0.5, "PaceVariation");
        Require(BoostFactor >= 1 && BoostSecondsPerPoint >= 0 && MaxBoostSeconds >= 0, "los impulsos");
        Require(BoostBurstSeconds > 0 && BoostRestSeconds >= 0, "los tramos de impulso");
        Require(PointsPerDiamond >= 0 && GiftPoints.Values.All(p => p >= 0), "los puntos de los regalos");
    }

    private static void Require(bool condition, string what)
    {
        if (!condition)
        {
            throw new InvalidOperationException($"Reglas de carrera no válidas: revisa {what}.");
        }
    }
}

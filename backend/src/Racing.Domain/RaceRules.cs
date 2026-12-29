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

    /// <summary>
    /// Segundos que tarda TikTok en contar a quien acaba de llegar. Hasta entonces su coche no se
    /// compara con el número de espectadores: haría retirar el de otra persona.
    /// </summary>
    public double ArrivalGraceSeconds { get; init; } = 5;

    /// <summary>Velocidad en m/s de quien no participa: 10 km/h.</summary>
    public double BaseSpeed { get; init; } = 2.8;

    /// <summary>Lo que suma cada like, en m/s: 2 km/h.</summary>
    public double SpeedPerLike { get; init; } = 0.55;

    /// <summary>Segundos en los que se pierde la mitad de la velocidad ganada. Hay que seguir tocando.</summary>
    public double MomentumHalfLife { get; init; } = 10;

    /// <summary>Velocidad máxima en recta solo con likes, en m/s. Con un impulso se parte de ella.</summary>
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

    /// <summary>Likes de una misma persona que dan impulso a su coche.</summary>
    public int LikesPerBoost { get; init; } = 50;
    public double LikeBoostSeconds { get; init; } = 2;

    /// <summary>
    /// Likes de todo el público que dan impulso a todos los coches a la vez: los de cada coche en
    /// carrera, con un mínimo. Con una meta fija, un público grande la alcanzaría sin parar.
    /// </summary>
    public int CrowdLikesPerRacer { get; init; } = 150;
    public int MinCrowdLikeGoal { get; init; } = 500;
    public double CrowdBoostSeconds { get; init; } = 5;

    /// <summary>Monedas desde las que un regalo, o una racha, es grande.</summary>
    public int BigGiftDiamonds { get; init; } = 30;
    public int LegendaryGiftDiamonds { get; init; } = 500;

    /// <summary>Tiempo que la cámara sigue a quien envía un regalo grande.</summary>
    public double BigSpotlightSeconds { get; init; } = 5;
    public double LegendarySpotlightSeconds { get; init; } = 10;

    /// <summary>Al final de la carrera, los regalos y los likes propios dan más impulso.</summary>
    public double FinalSprintSeconds { get; init; } = 30;
    public double FinalSprintFactor { get; init; } = 2;

    /// <summary>Obstáculos, rampas, zonas de aceleración y meteoritos.</summary>
    public bool TrackItems { get; init; }

    /// <summary>Impulso por regalos que admite un coche en una carrera. Ayuda, pero no asegura la victoria.</summary>
    public double MaxGiftBoostPerRace { get; init; } = 600;

    /// <summary>Energía que se recupera sola cada segundo; las órdenes la gastan.</summary>
    public double EnergyPerSecond { get; init; } = 4;
    public double TurboEnergy { get; init; } = 35;
    public double TurboSeconds { get; init; } = 4;
    public double ShieldEnergy { get; init; } = 25;
    public double ShieldSeconds { get; init; } = 7;
    public double JumpSeconds { get; init; } = 0.9;
    public double RepairEnergy { get; init; } = 30;

    /// <summary>Parte de la velocidad que pierde un coche con todo el daño.</summary>
    public double DamageSlowdown { get; init; } = 0.3;

    public GiftTier TierOf(Gift gift, int units) => ((long)gift.Diamonds * units) switch
    {
        var value when value >= LegendaryGiftDiamonds => GiftTier.Legendary,
        var value when value >= BigGiftDiamonds => GiftTier.Big,
        _ => GiftTier.Normal,
    };

    public double SpotlightSecondsFor(GiftTier tier) => tier switch
    {
        GiftTier.Legendary => LegendarySpotlightSeconds,
        GiftTier.Big => BigSpotlightSeconds,
        _ => 0,
    };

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
        Require(InactiveSeconds > 0 && ArrivalGraceSeconds >= 0, "InactiveSeconds y ArrivalGraceSeconds");
        Require(BaseSpeed > 0 && BaseSpeed <= CruiseSpeed, "BaseSpeed");
        Require(SpeedPerLike >= 0 && MomentumHalfLife > 0, "la velocidad por likes");
        Require(CruiseSpeed > 0 && MaxSpeed >= CruiseSpeed, "CruiseSpeed y MaxSpeed");
        Require(Acceleration > 0 && Braking > 0 && Grip > 0, "la aceleración, la frenada y el agarre");
        Require(PaceVariation is >= 0 and < 0.5, "PaceVariation");
        Require(BoostFactor >= 1 && BoostSecondsPerPoint >= 0 && MaxBoostSeconds >= 0, "los impulsos");
        Require(BoostBurstSeconds > 0 && BoostRestSeconds >= 0, "los tramos de impulso");
        Require(PointsPerDiamond >= 0 && GiftPoints.Values.All(p => p >= 0), "los puntos de los regalos");
        Require(LikesPerBoost > 0 && CrowdLikesPerRacer >= 0 && MinCrowdLikeGoal > 0, "las metas de likes");
        Require(LikeBoostSeconds >= 0 && CrowdBoostSeconds >= 0, "los impulsos por likes");
        Require(BigGiftDiamonds > 0 && LegendaryGiftDiamonds > BigGiftDiamonds, "los regalos grandes");
        Require(BigSpotlightSeconds >= 0 && LegendarySpotlightSeconds >= 0, "los segundos de cámara");
        Require(FinalSprintSeconds >= 0 && FinalSprintFactor >= 1, "la recta final");
        Require(MaxGiftBoostPerRace >= 0 && EnergyPerSecond >= 0, "MaxGiftBoostPerRace y EnergyPerSecond");
        Require(TurboEnergy >= 0 && ShieldEnergy >= 0 && RepairEnergy >= 0, "la energía de las órdenes");
        Require(TurboSeconds > 0 && ShieldSeconds > 0 && JumpSeconds > 0, "la duración de las órdenes");
        Require(DamageSlowdown is >= 0 and < 1, "DamageSlowdown");
    }

    private static void Require(bool condition, string what)
    {
        if (!condition)
        {
            throw new InvalidOperationException($"Reglas de carrera no válidas: revisa {what}.");
        }
    }
}

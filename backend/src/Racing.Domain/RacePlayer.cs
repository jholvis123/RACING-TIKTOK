namespace Racing.Domain;

/// <summary>Coche de un espectador en una carrera concreta.</summary>
public sealed class RacePlayer
{
    private const double MinPacePeriod = 23;
    private const double PacePeriodRange = 14;
    private readonly double pacePeriod;
    private readonly double pacePhase;
    private double burstSeconds;
    private double restSeconds;

    internal RacePlayer(Player player, int joinOrder, int raceNumber)
    {
        Player = player;
        JoinOrder = joinOrder;
        var seed = StableHash($"{raceNumber}:{player.Id}");
        pacePeriod = MinPacePeriod + PacePeriodRange * (seed & 0xFFFF) / 0xFFFF;
        pacePhase = (double)(seed >> 16) / 0xFFFF;
    }

    public Player Player { get; }

    /// <summary>Desempata a igual distancia: gana quien entró antes.</summary>
    public int JoinOrder { get; }

    /// <summary>Metros desde la salida, acumulados entre vueltas.</summary>
    public double Distance { get; private set; }

    /// <summary>Metros por segundo.</summary>
    public double Speed { get; private set; }

    /// <summary>Velocidad ganada con likes e impulsos (m/s), que se va perdiendo.</summary>
    public double Momentum { get; private set; }

    /// <summary>Impulso pendiente de gastar.</summary>
    public double BoostSeconds { get; private set; }
    public bool IsBoosting { get; private set; }
    public int Position { get; internal set; }

    /// <summary>Monedas regaladas en esta carrera.</summary>
    public long Diamonds { get; internal set; }

    /// <summary>Coche dorado, por un regalo legendario.</summary>
    public bool IsGold { get; internal set; }

    internal void AddBoost(double seconds, RaceRules rules) =>
        BoostSeconds = Math.Min(rules.MaxBoostSeconds, BoostSeconds + seconds);

    internal void AddMomentum(double speed, RaceRules rules) =>
        Momentum = Math.Min(rules.CruiseSpeed - rules.BaseSpeed, Momentum + speed);

    internal void Drive(double raceSeconds, double dt, RaceRules rules, SpeedProfile track)
    {
        var pace = 1 + rules.PaceVariation * Math.Sin(2 * Math.PI * (raceSeconds / pacePeriod + pacePhase));
        IsBoosting = SpendBoost(dt, rules);
        Momentum *= Math.Pow(0.5, dt / rules.MomentumHalfLife);
        // Un impulso lleva al máximo a cualquiera, haya tocado o no la pantalla.
        var cruise = IsBoosting ? rules.CruiseSpeed : rules.BaseSpeed + Momentum;
        var factor = IsBoosting ? rules.BoostFactor : 1;
        var target = Math.Min(cruise * pace, track.LimitAt(Distance)) * factor;
        Move(Math.Min(target, rules.MaxSpeed), dt, rules);
        if (IsBoosting)
        {
            // Al acabar el impulso queda la inercia de la velocidad alcanzada.
            Momentum = Math.Clamp(Speed - rules.BaseSpeed, Momentum, rules.CruiseSpeed - rules.BaseSpeed);
        }
    }

    /// <summary>Frenada tras la meta: solo visual, el resultado ya está cerrado.</summary>
    internal void CoastToStop(double dt, RaceRules rules)
    {
        BoostSeconds = 0;
        IsBoosting = false;
        Move(0, dt, rules);
    }

    private bool SpendBoost(double dt, RaceRules rules)
    {
        const double rounding = 1e-6;
        if (restSeconds > rounding)
        {
            restSeconds -= dt;
            return false;
        }
        if (BoostSeconds <= rounding)
        {
            BoostSeconds = 0;
            // Una pausa breve recupera solo en proporción: si no, bastaría para saltarse el descanso.
            burstSeconds = Math.Max(0, burstSeconds - dt * rules.BoostBurstSeconds / Math.Max(rules.BoostRestSeconds, dt));
            return false;
        }
        BoostSeconds -= dt;
        burstSeconds += dt;
        if (burstSeconds >= rules.BoostBurstSeconds - rounding)
        {
            burstSeconds = 0;
            restSeconds = rules.BoostRestSeconds;
        }
        return true;
    }

    private void Move(double target, double dt, RaceRules rules)
    {
        Speed = Math.Clamp(target, Speed - rules.Braking * dt, Speed + rules.Acceleration * dt);
        Distance += Speed * dt;
    }

    /// <summary>FNV-1a: string.GetHashCode cambia en cada ejecución y rompería el determinismo.</summary>
    private static uint StableHash(string text) =>
        text.Aggregate(2166136261u, (hash, c) => unchecked((hash ^ c) * 16777619u));
}

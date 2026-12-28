namespace Racing.Domain;

/// <summary>Coche de un espectador en una carrera concreta.</summary>
public sealed class RacePlayer
{
    private const double MinPacePeriod = 23;
    private const double PacePeriodRange = 14;
    private readonly double pacePeriod;
    private readonly double pacePhase;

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

    public double BoostSeconds { get; private set; }
    public int Position { get; internal set; }

    internal void AddBoost(double seconds, RaceRules rules) =>
        BoostSeconds = Math.Min(rules.MaxBoostSeconds, BoostSeconds + seconds);

    internal void Drive(double raceSeconds, double dt, RaceRules rules, SpeedProfile track)
    {
        var pace = 1 + rules.PaceVariation * Math.Sin(2 * Math.PI * (raceSeconds / pacePeriod + pacePhase));
        var factor = BoostSeconds > 0 ? rules.BoostFactor : 1;
        BoostSeconds = Math.Max(0, BoostSeconds - dt);
        var target = Math.Min(rules.CruiseSpeed * pace, track.LimitAt(Distance)) * factor;
        Move(Math.Min(target, rules.MaxSpeed), dt, rules);
    }

    /// <summary>Frenada tras la meta: solo visual, el resultado ya está cerrado.</summary>
    internal void CoastToStop(double dt, RaceRules rules)
    {
        BoostSeconds = 0;
        Move(0, dt, rules);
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

using Racing.Domain.Arcade;

namespace Racing.Domain;

/// <summary>Coche de un espectador en una carrera concreta.</summary>
public sealed class RacePlayer
{
    private const double MinPacePeriod = 23;
    private const double PacePeriodRange = 14;
    private readonly double pacePeriod;
    private readonly double pacePhase;
    private readonly Dictionary<GameCommand, double> readyAt = [];
    private double nextOrderAt;

    /// <summary>Impulso ya recibido por regalos en esta carrera.</summary>
    private double giftBoost;
    private double burstSeconds;
    private double restSeconds;

    internal RacePlayer(Player player, int joinOrder, int raceNumber)
    {
        Player = player;
        JoinOrder = joinOrder;
        Lane = joinOrder % TrackItems.Lanes;
        var seed = StableHash.Of($"{raceNumber}:{player.Id}");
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

    /// <summary>Carril que ha elegido, desde 0 a la izquierda.</summary>
    public int Lane { get; private set; }

    /// <summary>Energía para dar órdenes, de 0 a 100.</summary>
    public double Energy { get; private set; } = 60;
    public double ShieldSeconds { get; private set; }

    /// <summary>En el aire no pisa nada.</summary>
    public double AirSeconds { get; private set; }

    /// <summary>Trompo tras un golpe.</summary>
    public double SpinSeconds { get; private set; }

    /// <summary>De 0, nuevo, a 100.</summary>
    public double Damage { get; private set; }

    /// <summary>Añade impulso por un regalo sin pasar del tope de la carrera.</summary>
    internal void AddGiftBoost(double seconds, RaceRules rules)
    {
        var allowed = Math.Clamp(rules.MaxGiftBoostPerRace - giftBoost, 0, seconds);
        giftBoost += allowed;
        AddBoost(allowed, rules);
    }

    internal bool IsReady(GameCommand command, double now) =>
        now >= nextOrderAt && now >= readyAt.GetValueOrDefault(command);

    internal void Wait(GameCommand command, double now, double interval, double cooldown)
    {
        nextOrderAt = now + interval;
        readyAt[command] = now + cooldown;
    }

    /// <returns>Si la orden se pudo cumplir.</returns>
    internal bool Obey(GameCommand command, RaceRules rules)
    {
        switch (command)
        {
            case GameCommand.Turbo when Energy >= rules.TurboEnergy:
                Energy -= rules.TurboEnergy;
                AddBoost(rules.TurboSeconds, rules);
                return true;
            case GameCommand.Shield when Energy >= rules.ShieldEnergy:
                Energy -= rules.ShieldEnergy;
                ShieldSeconds = rules.ShieldSeconds;
                return true;
            case GameCommand.Left when Lane > 0:
                Lane--;
                return true;
            case GameCommand.Right when Lane < TrackItems.Lanes - 1:
                Lane++;
                return true;
            case GameCommand.Jump when AirSeconds <= 0 && SpinSeconds <= 0:
                AirSeconds = rules.JumpSeconds;
                return true;
            case GameCommand.Repair when Damage > 0 && Energy >= rules.RepairEnergy:
                Energy -= rules.RepairEnergy;
                Damage = 0;
                return true;
            default:
                return false;
        }
    }

    /// <summary>Aplica lo que el coche acaba de pisar.</summary>
    /// <returns>Si ha sido un golpe.</returns>
    internal bool Touch(TrackItemKind kind, RaceRules rules)
    {
        if (AirSeconds > 0)
        {
            return false;
        }
        switch (kind)
        {
            case TrackItemKind.Boost:
                AddMomentum(9, rules);
                return false;
            case TrackItemKind.Ramp:
                AirSeconds = rules.JumpSeconds * 1.3;
                AddMomentum(4, rules);
                return false;
            default:
                if (ShieldSeconds > 0)
                {
                    ShieldSeconds = 0; // El escudo aguanta un golpe.
                    return false;
                }
                var isRock = kind != TrackItemKind.Oil;
                SpinSeconds = isRock ? 1.5 : 1.1;
                Momentum *= isRock ? 0.45 : 0.65;
                Damage = Math.Min(100, Damage + (isRock ? 30 : 8));
                return true;
        }
    }

    internal void AddBoost(double seconds, RaceRules rules) =>
        BoostSeconds = Math.Min(rules.MaxBoostSeconds, BoostSeconds + seconds);

    internal void AddMomentum(double speed, RaceRules rules) =>
        Momentum = Math.Min(rules.CruiseSpeed - rules.BaseSpeed, Momentum + speed);

    internal void Drive(double raceSeconds, double dt, RaceRules rules, SpeedProfile track)
    {
        var pace = 1 + rules.PaceVariation * Math.Sin(2 * Math.PI * (raceSeconds / pacePeriod + pacePhase));
        Energy = Math.Min(100, Energy + rules.EnergyPerSecond * dt);
        ShieldSeconds = Math.Max(0, ShieldSeconds - dt);
        AirSeconds = Math.Max(0, AirSeconds - dt);
        SpinSeconds = Math.Max(0, SpinSeconds - dt);
        IsBoosting = SpinSeconds <= 0 && SpendBoost(dt, rules);
        Momentum *= Math.Pow(0.5, dt / rules.MomentumHalfLife);
        // Un impulso lleva al máximo a cualquiera, haya tocado o no la pantalla.
        var cruise = IsBoosting ? rules.CruiseSpeed : rules.BaseSpeed + Momentum;
        var factor = (IsBoosting ? rules.BoostFactor : 1) * (SpinSeconds > 0 ? 0.35 : 1)
            * (1 - rules.DamageSlowdown * Damage / 100);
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
}

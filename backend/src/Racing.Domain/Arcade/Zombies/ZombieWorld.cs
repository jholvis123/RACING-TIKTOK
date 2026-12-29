namespace Racing.Domain.Arcade.Zombies;

public enum SurvivorClass
{
    Soldier,
    Medic,
    Engineer,
    Scout,
    Sniper,
}

public enum ZombieKind
{
    Normal,
    Fast,
    Tank,
    Spitter,
    Boss,
}

/// <summary>Superviviente controlado por un espectador.</summary>
public sealed class Survivor(PlayerId id, string username, string color, int order, bool isBot, SurvivorClass role)
    : Fighter(id, username, color, order, isBot)
{
    public const int MaxAmmo = 30;
    private const int XpPerLevel = 120;

    public SurvivorClass Class { get; internal set; } = role;
    public int Ammo { get; internal set; } = MaxAmmo;
    public int Experience { get; private set; }
    public int Level => 1 + Math.Min(9, Experience / XpPerLevel);
    public int Kills { get; internal set; }
    internal double GuardSeconds { get; set; }
    public double HiddenSeconds { get; internal set; }
    internal double ReloadSeconds { get; set; }
    internal double FireIn { get; set; }

    /// <summary>Caído, segundos que aguanta hasta quedar fuera.</summary>
    public double BleedSeconds { get; internal set; }

    /// <summary>Zombi al que dispara; cero si a ninguno.</summary>
    public int TargetId { get; internal set; }

    /// <summary>Lo que rinde de más por nivel.</summary>
    internal double Skill => 1 + 0.06 * (Level - 1);

    internal void Earn(int points)
    {
        Score += points;
        Experience += points;
    }

    internal override void Tick(double dt, double energyPerSecond)
    {
        base.Tick(dt, energyPerSecond);
        GuardSeconds = Math.Max(0, GuardSeconds - dt);
        HiddenSeconds = Math.Max(0, HiddenSeconds - dt);
        FireIn -= dt;
        if (ReloadSeconds > 0 && (ReloadSeconds -= dt) <= 0)
        {
            Ammo = MaxAmmo;
        }
    }
}

public sealed class Zombie(int id, ZombieKind kind, double x, double z, double health, double speed)
{
    public int Id { get; } = id;
    public ZombieKind Kind { get; } = kind;
    public double X { get; internal set; } = x;
    public double Z { get; internal set; } = z;
    public double Health { get; internal set; } = health;
    public double MaxHealth { get; } = health;
    public double Speed { get; } = speed;
    public bool IsAttacking { get; internal set; }
    internal double HitIn { get; set; }
    internal bool TargetsBase { get; init; }
}

/// <summary>Tramo de la barrera que protege la base.</summary>
public sealed class Barricade(double x, double health)
{
    public double X { get; } = x;
    public double MaxHealth { get; internal set; } = health;
    public double Health { get; internal set; } = health;
    public bool IsStanding => Health > 0;
}

/// <summary>Caja de suministros en el suelo.</summary>
public sealed record Supply(int Id, double X, double Z);

/// <summary>Torreta o ayuda temporal en la base.</summary>
public sealed class Turret(int id, double x, double seconds)
{
    public int Id { get; } = id;
    public double X { get; } = x;
    public double Seconds { get; internal set; } = seconds;
    internal double FireIn { get; set; }
}

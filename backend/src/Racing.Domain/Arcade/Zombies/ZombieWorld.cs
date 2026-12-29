namespace Racing.Domain.Arcade.Zombies;

public enum SurvivorClass
{
    Soldier,
    Medic,
    Engineer,
    Scout,
    Sniper,
}

/// <summary>De peor a mejor: cada caja da la siguiente.</summary>
public enum Weapon
{
    Pistol,
    Smg,
    Shotgun,
    Rifle,
    Cannon,
}

public enum ZombieKind
{
    Normal,
    Fast,
    Tank,
    Spitter,
    Boss,
}

/// <param name="Interval">Segundos entre disparos sin tocar la pantalla.</param>
/// <param name="Splash">Metros alrededor del blanco que también reciben daño.</param>
internal sealed record WeaponStats(double Damage, double Interval, double Range, double Splash)
{
    private static readonly WeaponStats[] All =
    [
        new(5, 0.6, 13, 0),
        new(3.8, 0.28, 13, 0),
        new(9, 0.8, 9, 2.2),
        new(17, 0.75, 19, 0),
        new(20, 1.15, 16, 3.2),
    ];

    public static WeaponStats Of(Weapon weapon) => All[(int)weapon];
}

/// <summary>Superviviente controlado por un espectador.</summary>
public sealed class Survivor(PlayerId id, string username, string color, int order, bool isBot, SurvivorClass role)
    : Fighter(id, username, color, order, isBot)
{
    public const int MaxAmmo = 30;
    public const double MaxFury = 100;
    private const double FuryDecay = 9;
    private const int XpPerLevel = 120;

    public SurvivorClass Class { get; internal set; } = role;
    public Weapon Weapon { get; internal set; }
    public int Ammo { get; internal set; } = MaxAmmo;
    public int Experience { get; private set; }
    public int Level => 1 + Math.Min(9, Experience / XpPerLevel);
    public int Kills { get; internal set; }

    /// <summary>La sube cada toque en la pantalla: dispara y corre más deprisa mientras dura.</summary>
    public double Fury { get; internal set; }
    internal double GuardSeconds { get; set; }
    public double HiddenSeconds { get; internal set; }
    internal double ReloadSeconds { get; set; }
    internal double SprintSeconds { get; set; }
    internal double FireIn { get; set; }
    internal double LookIn { get; set; }

    /// <summary>Caído, segundos que aguanta hasta quedar fuera.</summary>
    public double BleedSeconds { get; internal set; }

    /// <summary>Caído, cuánto falta para levantarse, de 0 a 1.</summary>
    public double Recovery { get; internal set; }

    /// <summary>Zombi al que dispara; cero si a ninguno.</summary>
    public int TargetId { get; internal set; }
    internal Zombie? Threat { get; set; }
    internal int Grenades { get; set; }
    internal double GrenadeIn { get; set; }
    internal double GoalX { get; set; }
    internal double GoalZ { get; set; }
    internal double GoalSeconds { get; set; }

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
        SprintSeconds = Math.Max(0, SprintSeconds - dt);
        Fury = Math.Max(0, Fury - FuryDecay * dt);
        FireIn -= dt;
        if (ReloadSeconds > 0 && (ReloadSeconds -= dt) <= 0)
        {
            Ammo = MaxAmmo;
        }
    }
}

public sealed class Zombie(int id, ZombieKind kind, double x, double z, double health, double speed)
{
    public const double RiseTime = 1.2;

    public int Id { get; } = id;
    public ZombieKind Kind { get; } = kind;
    public double X { get; internal set; } = x;
    public double Z { get; internal set; } = z;
    public double Health { get; internal set; } = health;
    public double MaxHealth { get; } = health;
    public double Speed { get; } = speed;
    public bool IsAttacking { get; internal set; }

    /// <summary>Mientras es mayor que cero sale de la tierra: aún no ataca.</summary>
    public double RiseSeconds { get; internal set; } = RiseTime;
    internal double HitIn { get; set; }
    internal double LookIn { get; set; }
    internal Survivor? Prey { get; set; }
}

/// <summary>Barricada que levanta el público. Frena a los zombis, no a las personas.</summary>
public sealed class Barricade(int id, double x, double z, double angle, double health)
{
    public const double Radius = 1.5;

    public int Id { get; } = id;
    public double X { get; } = x;
    public double Z { get; } = z;
    public double Angle { get; } = angle;
    public double MaxHealth { get; } = health;
    public double Health { get; internal set; } = health;
}

/// <summary>Caja con un arma mejor, en el suelo.</summary>
public sealed record Supply(int Id, double X, double Z);

/// <summary>Torreta temporal que deja un regalo grande donde está quien lo envió.</summary>
public sealed class Turret(int id, double x, double z, double seconds, Survivor owner)
{
    public int Id { get; } = id;
    public double X { get; } = x;
    public double Z { get; } = z;
    public double Seconds { get; internal set; } = seconds;
    internal Survivor Owner { get; } = owner;
    internal double FireIn { get; set; }
}

/// <summary>Explosión reciente, para que la pantalla la dibuje una vez.</summary>
public sealed record Blast(int Id, double X, double Z, double Radius, double At);

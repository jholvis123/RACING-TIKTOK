namespace Racing.Domain.Arcade.Zombies;

/// <summary>
/// Todos contra la horda. La calle va de z = -62, por donde llegan los zombis, a la barrera en z = 0;
/// detrás están los supervivientes y el generador de la base.
/// </summary>
public sealed class ZombieSession(GameSettings settings, int number) : ArcadeSession<Survivor>(settings, number)
{
    public const double SpawnZ = -62;
    public const double StreetHalfWidth = 12.5;
    public const double BaseX = 11.5;
    public const double BaseZ = 7;
    public const double MaxBaseHealth = 1000;
    private const int MaxZombies = 70;
    private const int Segments = 5;
    private const double SegmentWidth = 5;
    private const double BreakSeconds = 8;
    private const double BleedTime = 25;
    private const double FireEvery = 0.9;

    private readonly List<Zombie> zombies = [];
    private readonly List<Barricade> barricades = [];
    private readonly List<Supply> supplies = [];
    private readonly List<Turret> turrets = [];
    private readonly Queue<ZombieKind> incoming = new();
    private int ids;
    private double breakSeconds;
    private double spawnIn;
    private double eventIn;
    private double healthFactor = 1;
    private double damageFactor = 1;
    private bool baseWarned;
    private bool bossTold;

    public override GameKind Game => GameKind.Zombies;
    public IReadOnlyList<Zombie> Zombies => zombies;
    public IReadOnlyList<Barricade> Barricades => barricades;
    public IReadOnlyList<Supply> Supplies => supplies;
    public IReadOnlyList<Turret> Turrets => turrets;
    public double BaseHealth { get; private set; } = MaxBaseHealth;

    /// <summary>Oleada actual, desde 1; cero antes de la primera.</summary>
    public int Wave { get; private set; }
    public int Waves => Settings.Waves;

    /// <summary>Zombis que quedan por caer en esta oleada.</summary>
    public int Remaining => zombies.Count + incoming.Count;

    /// <summary>Entre dos oleadas, cuánto falta para la siguiente.</summary>
    public double BreakRemaining => Math.Max(0, breakSeconds);
    public bool IsFoggy { get; private set; }
    protected override bool AcceptsLateFighters => true;

    protected override Survivor Create(PlayerId id, string username, string color, int order, bool isBot) =>
        new(id, username, color, order, isBot, (SurvivorClass)(order % 5));

    /// <summary>Filas detrás de la barrera, desde el centro hacia los lados.</summary>
    protected override void Place(Survivor fighter)
    {
        const int columns = 11;
        var taken = Fighters.Where(f => f != fighter).Select(f => (f.X, f.Z)).ToHashSet();
        for (var slot = 0; ; slot++)
        {
            var column = slot % columns;
            var row = slot / columns;
            var side = (column + 1) / 2 * (column % 2 == 0 ? 1 : -1);
            var (x, z) = (side * 2.1 + (row % 2 == 0 ? 0 : 0.5), 2.4 + row * 1.9);
            if (taken.Add((x, z)))
            {
                (fighter.X, fighter.Z, fighter.Heading) = (x, z, Math.PI);
                return;
            }
        }
    }

    protected override void Begin()
    {
        ClearWorld();
        for (var i = 0; i < Segments; i++)
        {
            barricades.Add(new Barricade((i - Segments / 2) * SegmentWidth, 160 + 9 * Fighters.Count));
        }
        breakSeconds = 3;
        eventIn = 25;
    }

    protected override void ClearWorld()
    {
        zombies.Clear();
        barricades.Clear();
        supplies.Clear();
        turrets.Clear();
        incoming.Clear();
        Wave = 0;
        BaseHealth = MaxBaseHealth;
        IsFoggy = baseWarned = bossTold = false;
        breakSeconds = 0;
    }

    protected override IEnumerable<Survivor> Rank(IEnumerable<Survivor> fighters) =>
        fighters.OrderByDescending(f => f.Score).ThenBy(f => f.Order);

    protected override double CooldownOf(GameCommand command) => command switch
    {
        GameCommand.Attack => 2.5,
        GameCommand.Defend => 8,
        GameCommand.Heal => 6,
        GameCommand.Reload => 3,
        GameCommand.Rescue => 4,
        GameCommand.Collect => 5,
        GameCommand.Hide => 14,
        GameCommand.Repair => 4,
        _ => 10,
    };

    protected override bool Obey(Survivor f, GameCommand command)
    {
        if (command >= GameCommand.Soldier)
        {
            var chosen = (SurvivorClass)(command - GameCommand.Soldier);
            if (f.Class == chosen)
            {
                return false;
            }
            f.Class = chosen;
            return true;
        }
        if (!f.IsAlive)
        {
            return false;
        }
        var done = command switch
        {
            GameCommand.Attack => Attack(f),
            GameCommand.Defend => Defend(f),
            GameCommand.Heal => HealSomeone(f),
            GameCommand.Reload => Reload(f),
            GameCommand.Rescue => Rescue(f),
            GameCommand.Collect => Collect(f),
            GameCommand.Repair => Repair(f),
            GameCommand.Hide => Hide(f),
            _ => false,
        };
        if (done)
        {
            f.Act(command, 1.2);
        }
        return done;
    }

    protected override void Empower(Survivor f, GiftTier tier)
    {
        f.Ammo = Survivor.MaxAmmo;
        f.Heal(40);
        f.Shield = Math.Min(80, f.Shield + 25 * ((int)tier + 1));
        if (tier == GiftTier.Normal)
        {
            DropSupply();
            return;
        }
        // Los regalos grandes ayudan a todo el equipo.
        foreach (var barricade in barricades)
        {
            barricade.Health = Math.Min(barricade.MaxHealth, Math.Max(0, barricade.Health) + barricade.MaxHealth * 0.35);
        }
        turrets.Add(new Turret(++ids, turrets.Count % 2 == 0 ? -7.5 : 7.5, tier == GiftTier.Legendary ? 40 : 20));
        if (turrets.Count > 4)
        {
            turrets.RemoveAt(0);
        }
        if (tier == GiftTier.Legendary)
        {
            foreach (var zombie in zombies.ToList())
            {
                Damage(zombie, zombie.Kind == ZombieKind.Boss ? zombie.MaxHealth * 0.08 : zombie.MaxHealth * 0.6, f);
            }
        }
    }

    protected override void Advance(double dt)
    {
        if (!RunWave(dt))
        {
            return;
        }
        RunEvents(dt);
        foreach (var survivor in Fighters)
        {
            RunSurvivor(survivor, dt);
        }
        RunTurrets(dt);
        foreach (var zombie in zombies)
        {
            RunZombie(zombie, dt);
        }
        zombies.RemoveAll(z => z.Health <= 0);
        if (!baseWarned && BaseHealth < MaxBaseHealth * 0.35)
        {
            baseWarned = true;
            Tell(new Moment(MomentKind.BaseInDanger, MomentPriority.Emergency));
        }
        if (BaseHealth <= 0 || !Fighters.Any(f => f.IsAlive))
        {
            End(won: false);
        }
        else if (RemainingSeconds <= dt)
        {
            End(won: true); // Han aguantado hasta el rescate.
        }
    }

    /// <returns>Falso si la partida ha terminado.</returns>
    private bool RunWave(double dt)
    {
        if (breakSeconds > 0)
        {
            if ((breakSeconds -= dt) <= 0)
            {
                StartWave();
            }
            return true;
        }
        if (incoming.Count > 0 && (spawnIn -= dt) <= 0 && zombies.Count < MaxZombies)
        {
            Spawn(incoming.Dequeue());
            spawnIn = Math.Max(0.12, 14.0 / (incoming.Count + 14));
        }
        if (Remaining > 0)
        {
            return true;
        }
        if (Wave >= Waves)
        {
            End(won: true);
            return false;
        }
        Tell(new Moment(MomentKind.WaveCleared, MomentPriority.RoundEnd, Amount: Wave));
        breakSeconds = BreakSeconds;
        IsFoggy = false;
        foreach (var survivor in Fighters)
        {
            // Entre oleadas vuelven los que quedaron fuera.
            if (!survivor.IsAlive)
            {
                Revive(survivor, 0.5);
            }
            survivor.Heal(20);
            survivor.Ammo = Survivor.MaxAmmo;
        }
        return true;
    }

    private void StartWave()
    {
        Wave++;
        var team = Fighters.Count;
        var isBossWave = Wave == Waves || (Waves > 3 && Wave == (Waves + 1) / 2);
        var count = Math.Clamp((int)(5 + team * 0.9 + Wave * 3), 8, MaxZombies);
        // La vida total crece con el equipo aunque el número de zombis en pantalla tenga un tope.
        // Un equipo muy grande no dispara todo a la vez: solo cuenta en parte.
        var strength = team <= 40 ? team : 40 + (team - 40) * 0.55;
        healthFactor = Math.Max(0.55, strength * (58.0 + 26 * Wave) / (count * 34.0));
        damageFactor = Math.Max(0.8, 0.75 + 0.12 * Wave) * Math.Max(1, team / 80.0);
        for (var i = 0; i < count; i++)
        {
            var roll = Dice.NextDouble();
            incoming.Enqueue(
                Wave >= 2 && roll < 0.22 ? ZombieKind.Fast
                : Wave >= 3 && roll < 0.34 ? ZombieKind.Tank
                : Wave >= 3 && roll < 0.44 ? ZombieKind.Spitter
                : ZombieKind.Normal);
        }
        bossTold = false;
        if (isBossWave)
        {
            incoming.Enqueue(ZombieKind.Boss);
        }
        spawnIn = 0;
        Tell(new Moment(MomentKind.WaveStarted, MomentPriority.RoundEnd, Amount: Wave));
    }

    private void Spawn(ZombieKind kind)
    {
        var (health, speed) = kind switch
        {
            ZombieKind.Fast => (20.0, 5.4),
            ZombieKind.Tank => (110, 1.7),
            ZombieKind.Spitter => (30, 2.6),
            ZombieKind.Boss => (420 + 34.0 * Fighters.Count, 1.5),
            _ => (34, 2.9),
        };
        var x = kind == ZombieKind.Boss ? 0 : (Dice.NextDouble() * 2 - 1) * (StreetHalfWidth - 1.5);
        var factor = kind == ZombieKind.Boss ? 1 + 0.15 * Wave : healthFactor;
        zombies.Add(new Zombie(
            ++ids, kind, x, SpawnZ + Dice.NextDouble() * 6, health * factor, speed * (0.88 + 0.24 * Dice.NextDouble()))
        {
            TargetsBase = Dice.NextDouble() < 0.4,
        });
        if (kind == ZombieKind.Boss && !bossTold)
        {
            bossTold = true;
            Tell(new Moment(MomentKind.BossArrived, MomentPriority.Emergency));
        }
    }

    private void RunEvents(double dt)
    {
        if (breakSeconds > 0 || (eventIn -= dt) > 0)
        {
            return;
        }
        eventIn = 22 + Dice.NextDouble() * 16;
        Happen(Dice.Next(3));
    }

    protected override void Happen(SpecialEvent special) => Happen(special == SpecialEvent.Supplies ? 2 : Wave > 1 ? 1 : 0);

    private void Happen(int which)
    {
        switch (which)
        {
            case 0:
                IsFoggy = true;
                Tell(new Moment(MomentKind.HordeEvent, MomentPriority.Emergency, Detail: "niebla"));
                break;
            case 1 when Wave > 1:
                for (var i = 0; i < 4 + Fighters.Count / 8; i++)
                {
                    incoming.Enqueue(ZombieKind.Fast);
                }
                Tell(new Moment(MomentKind.HordeEvent, MomentPriority.Emergency, Detail: "rapidos"));
                break;
            default:
                DropSupply();
                DropSupply();
                Tell(new Moment(MomentKind.SupplyDrop, MomentPriority.Highlight));
                break;
        }
    }

    private void DropSupply()
    {
        if (supplies.Count < 6)
        {
            supplies.Add(new Supply(++ids, (Dice.NextDouble() * 2 - 1) * 10, 1.4 + Dice.NextDouble() * 6));
        }
    }

    private void RunSurvivor(Survivor f, double dt)
    {
        if (f.Status == FighterStatus.Down)
        {
            if ((f.BleedSeconds -= dt) <= 0)
            {
                f.Status = FighterStatus.Out;
            }
            return;
        }
        if (!f.IsAlive || f.HiddenSeconds > 0 || f.ReloadSeconds > 0)
        {
            f.TargetId = 0;
            return;
        }
        if (f.IsBot)
        {
            RunBot(f);
        }
        // Disparan solos con poca fuerza: quien solo mira también defiende.
        if (f.FireIn > 0)
        {
            return;
        }
        f.FireIn = FireEvery * (0.9 + 0.2 * Dice.NextDouble());
        if (Aim(f) is { } target)
        {
            f.TargetId = target.Id;
            Damage(target, 3.2 * f.Skill * (f.PowerSeconds > 0 ? 1.5 : 1), f);
        }
        else
        {
            f.TargetId = 0;
        }
    }

    /// <summary>Un BOT hace lo justo: no debe quitar protagonismo al público.</summary>
    private void RunBot(Survivor f)
    {
        if (Dice.NextDouble() > 0.012 || !f.IsReady(GameCommand.Attack, ElapsedSeconds))
        {
            return;
        }
        var command = f.Ammo < 6 ? GameCommand.Reload
            : f.Health < 45 ? GameCommand.Heal
            : Dice.NextDouble() < 0.2 ? GameCommand.Repair
            : GameCommand.Attack;
        if (Obey(f, command))
        {
            f.Spend(command, ElapsedSeconds, Settings.CommandIntervalSeconds, CooldownOf(command));
        }
    }

    private Zombie? Aim(Survivor f)
    {
        var range = IsFoggy ? 15 : f.Class == SurvivorClass.Sniper ? 38 : 25;
        Zombie? best = null;
        var bestDistance = double.MaxValue;
        foreach (var zombie in zombies)
        {
            if (zombie.Health <= 0)
            {
                continue;
            }
            var distance = Math.Abs(zombie.Z - f.Z) + Math.Abs(zombie.X - f.X) * 0.8;
            // El francotirador prefiere las piezas grandes.
            if (f.Class == SurvivorClass.Sniper && zombie.Kind is ZombieKind.Boss or ZombieKind.Tank)
            {
                distance *= 0.4;
            }
            if (distance < range && distance < bestDistance)
            {
                (best, bestDistance) = (zombie, distance);
            }
        }
        if (best is not null)
        {
            f.Heading = Math.Atan2(best.X - f.X, best.Z - f.Z);
        }
        return best;
    }

    private bool Attack(Survivor f)
    {
        if (f.Ammo < 5)
        {
            return Reload(f);
        }
        if (Aim(f) is not { } target)
        {
            return false;
        }
        f.Ammo -= 5;
        f.TargetId = target.Id;
        var damage = f.Skill * (f.PowerSeconds > 0 ? 1.4 : 1) * (f.Class switch
        {
            SurvivorClass.Soldier => 34,
            SurvivorClass.Sniper => target.Kind is ZombieKind.Boss or ZombieKind.Tank ? 52 : 38,
            SurvivorClass.Medic => 22,
            _ => 27,
        });
        Damage(target, damage, f);
        if (f.Class == SurvivorClass.Soldier)
        {
            foreach (var near in zombies.Where(z => z != target && Distance(z.X, z.Z, target.X, target.Z) < 3).Take(3))
            {
                Damage(near, damage * 0.4, f);
            }
        }
        f.Earn(4);
        return true;
    }

    private static bool Defend(Survivor f)
    {
        if (!f.TakeEnergy(20))
        {
            return false;
        }
        f.GuardSeconds = 7;
        f.Shield = Math.Min(60, f.Shield + 20);
        f.Earn(3);
        return true;
    }

    private bool HealSomeone(Survivor f)
    {
        var amount = f.Class == SurvivorClass.Medic ? 45 : 22;
        var patient = Fighters.Where(p => p.IsAlive).MinBy(p => p.Health / p.MaxHealth);
        if (patient is null || patient.Health >= patient.MaxHealth || !f.TakeEnergy(25))
        {
            return false;
        }
        patient.Heal(amount * f.Skill);
        f.Earn(patient == f ? 5 : 12);
        return true;
    }

    private static bool Reload(Survivor f)
    {
        if (f.Ammo >= Survivor.MaxAmmo || f.ReloadSeconds > 0)
        {
            return false;
        }
        f.ReloadSeconds = f.Class == SurvivorClass.Scout ? 0.9 : 1.8;
        return true;
    }

    private bool Rescue(Survivor f)
    {
        var fallen = Fighters
            .Where(p => p.Status == FighterStatus.Down)
            .MinBy(p => Distance(p.X, p.Z, f.X, f.Z));
        if (fallen is null || !f.TakeEnergy(20))
        {
            return false;
        }
        Revive(fallen, f.Class == SurvivorClass.Medic ? 0.8 : 0.5);
        f.Earn(35);
        Tell(new Moment(MomentKind.PlayerRescued, MomentPriority.Highlight, fallen.Username, f.Username));
        return true;
    }

    private bool Collect(Survivor f)
    {
        if (supplies.MinBy(s => Distance(s.X, s.Z, f.X, f.Z)) is not { } supply)
        {
            return false;
        }
        supplies.Remove(supply);
        var share = f.Class == SurvivorClass.Scout ? 1.6 : 1;
        // El contenido se reparte con quien está al lado.
        foreach (var mate in Fighters.Where(p => p.IsAlive).OrderBy(p => Distance(p.X, p.Z, f.X, f.Z)).Take(4))
        {
            mate.Ammo = Survivor.MaxAmmo;
            mate.Heal(18 * share);
        }
        if (Weakest() is { } weak)
        {
            weak.Health = Math.Min(weak.MaxHealth, Math.Max(0, weak.Health) + 70 * share);
        }
        f.Earn(18);
        return true;
    }

    private bool Repair(Survivor f)
    {
        if (Weakest() is not { } weak || weak.Health >= weak.MaxHealth || !f.TakeEnergy(20))
        {
            return false;
        }
        weak.Health = Math.Min(
            weak.MaxHealth, Math.Max(0, weak.Health) + (f.Class == SurvivorClass.Engineer ? 95 : 40) * f.Skill);
        if (f.Class == SurvivorClass.Engineer)
        {
            BaseHealth = Math.Min(MaxBaseHealth, BaseHealth + 15);
        }
        f.Earn(10);
        return true;
    }

    private static bool Hide(Survivor f)
    {
        f.HiddenSeconds = 5;
        return true;
    }

    private Barricade? Weakest() => barricades.MinBy(b => b.Health / b.MaxHealth);

    private static void Revive(Survivor f, double share)
    {
        f.Status = FighterStatus.Alive;
        f.Health = f.MaxHealth * share;
        f.HiddenSeconds = 2;
    }

    private void RunTurrets(double dt)
    {
        foreach (var turret in turrets)
        {
            turret.Seconds -= dt;
            if ((turret.FireIn -= dt) > 0)
            {
                continue;
            }
            turret.FireIn = 0.35;
            if (zombies.Where(z => z.Health > 0).MinBy(z => Math.Abs(z.Z) + Math.Abs(z.X - turret.X)) is { } target)
            {
                Damage(target, 6 + Fighters.Count * 0.18, null);
            }
        }
        turrets.RemoveAll(t => t.Seconds <= 0);
    }

    private void Damage(Zombie zombie, double amount, Survivor? by)
    {
        if (zombie.Health <= 0)
        {
            return;
        }
        zombie.Health -= amount;
        if (zombie.Health > 0)
        {
            return;
        }
        if (by is not null)
        {
            by.Kills++;
            by.Earn(zombie.Kind switch { ZombieKind.Boss => 120, ZombieKind.Tank => 25, _ => 10 });
        }
        if (zombie.Kind == ZombieKind.Boss)
        {
            Tell(new Moment(MomentKind.BossDefeated, MomentPriority.RoundEnd, by?.Username));
        }
    }

    private void RunZombie(Zombie z, double dt)
    {
        if (z.Health <= 0)
        {
            return;
        }
        z.HitIn -= dt;
        z.IsAttacking = false;
        var blocking = z.Z < -0.2 ? Segment(z.X) : null;
        if (blocking is { IsStanding: true })
        {
            var reach = z.Kind switch { ZombieKind.Spitter => 11.0, ZombieKind.Boss => 3.2, _ => 1.2 };
            if (z.Z < -reach)
            {
                z.Z = Math.Min(-reach, z.Z + z.Speed * dt);
                return;
            }
            if (z.Kind == ZombieKind.Spitter && Nearest(z) is { } victim)
            {
                Strike(z, 4, damage => Wound(victim, damage));
                return;
            }
            Strike(z, 9, damage =>
            {
                blocking.Health -= damage * 1.5;
                if (blocking.Health <= 0)
                {
                    blocking.Health = 0;
                    Tell(new Moment(MomentKind.BarricadeBroken, MomentPriority.Emergency));
                }
            });
            return;
        }
        // Dentro de la base: a por el generador o a por quien esté más cerca.
        if (z.TargetsBase || Nearest(z) is not { } prey)
        {
            Chase(z, BaseX - 1.5, BaseZ, dt, () => Strike(z, 7, damage => BaseHealth = Math.Max(0, BaseHealth - damage)));
            return;
        }
        Chase(z, prey.X, prey.Z, dt, () => Strike(z, 8, damage => Wound(prey, damage)));
    }

    private static void Chase(Zombie z, double x, double toZ, double dt, Action arrived)
    {
        var distance = Distance(x, toZ, z.X, z.Z);
        var reach = z.Kind == ZombieKind.Boss ? 3 : 1.3;
        if (distance <= reach)
        {
            arrived();
            return;
        }
        var step = Math.Min(z.Speed * 0.8 * dt, distance - reach + 0.01);
        z.X += (x - z.X) / distance * step;
        z.Z += (toZ - z.Z) / distance * step;
    }

    private void Strike(Zombie z, double damage, Action<double> hit)
    {
        z.IsAttacking = true;
        if (z.HitIn > 0)
        {
            return;
        }
        z.HitIn = 1.1;
        hit(damage * damageFactor * (z.Kind switch { ZombieKind.Boss => 4.5, ZombieKind.Tank => 2, ZombieKind.Fast => 0.7, _ => 1 }));
    }

    private void Wound(Survivor f, double damage)
    {
        f.Hurt(damage * (f.GuardSeconds > 0 ? 0.4 : 1));
        if (f.Health > 0)
        {
            return;
        }
        f.Status = FighterStatus.Down;
        f.BleedSeconds = BleedTime;
        f.TargetId = 0;
        Tell(new Moment(MomentKind.PlayerDown, MomentPriority.Elimination, f.Username));
    }

    private Survivor? Nearest(Zombie z)
    {
        Survivor? best = null;
        var bestDistance = double.MaxValue;
        foreach (var f in Fighters)
        {
            if (f.IsAlive && f.HiddenSeconds <= 0 && Distance(f.X, f.Z, z.X, z.Z) is var distance && distance < bestDistance)
            {
                (best, bestDistance) = (f, distance);
            }
        }
        return best;
    }

    private Barricade? Segment(double x) =>
        barricades.Count == 0 ? null : barricades[Math.Clamp((int)Math.Round(x / SegmentWidth) + Segments / 2, 0, Segments - 1)];

    private static double Distance(double x1, double z1, double x2, double z2) =>
        Math.Sqrt((x1 - x2) * (x1 - x2) + (z1 - z2) * (z1 - z2));
}

namespace Racing.Domain.Arcade.Zombies;

/// <summary>
/// Todos contra la horda en un pueblo abierto. El grupo recorre las calles, los zombis salen de la tierra por
/// todos lados y cada persona se mueve, dispara y busca cajas con mejores armas. Quien toca la pantalla dispara
/// y corre más; quien solo mira también se defiende, con menos fuerza.
/// </summary>
public sealed class ZombieSession(GameSettings settings, int number) : ArcadeSession<Survivor>(settings, number)
{
    private const int MaxZombies = 130;
    private const int MaxBarricades = 14;
    private const int MaxTurrets = 5;
    private const int MaxGrenades = 20;
    private const double WalkSpeed = 3;
    private const double BreakSeconds = 6;
    private const double BleedTime = 25;
    private const double BlastMemory = 0.8;

    /// <summary>Toques para levantarse uno mismo.</summary>
    private const double TapsToRise = 25;

    /// <summary>Cruces de calles por los que pasa el grupo.</summary>
    private static readonly double[] Crossings = [-27.5, 0, 27.5];

    private readonly TownMap map = TownMap.Default;
    private readonly List<Zombie> zombies = [];
    private readonly List<Barricade> barricades = [];
    private readonly List<Supply> supplies = [];
    private readonly List<Turret> turrets = [];
    private readonly List<Blast> blasts = [];
    private readonly List<(double At, double X, double Z, Survivor By)> strikes = [];
    private readonly Queue<ZombieKind> incoming = new();
    private readonly SpatialGrid<Survivor> crowd = new(1.6, f => (f.X, f.Z));
    private readonly SpatialGrid<Zombie> horde = new(1.8, z => (z.X, z.Z));
    private int ids;
    private double breakSeconds;
    private double spawnIn;
    private double eventIn;
    private double supplyIn;
    private double healthFactor = 1;
    private double damageFactor = 1;
    private bool dangerWarned;
    private bool bossTold;
    private int rallyColumn = 1, rallyRow = 1;
    private double rallyIn;

    public override GameKind Game => GameKind.Zombies;
    public IReadOnlyList<Zombie> Zombies => zombies;
    public IReadOnlyList<Barricade> Barricades => barricades;
    public IReadOnlyList<Supply> Supplies => supplies;
    public IReadOnlyList<Turret> Turrets => turrets;
    public IReadOnlyList<Blast> Blasts => blasts;

    /// <summary>Punto alrededor del que se mueve el grupo.</summary>
    public double RallyX { get; private set; }
    public double RallyZ { get; private set; }

    /// <summary>Oleada actual, desde 1; cero antes de la primera.</summary>
    public int Wave { get; private set; }
    public int Waves => Settings.Waves;

    /// <summary>Zombis que quedan por caer en esta oleada.</summary>
    public int Remaining => zombies.Count + incoming.Count;

    /// <summary>Entre dos oleadas, cuánto falta para la siguiente.</summary>
    public double BreakRemaining => Math.Max(0, breakSeconds);
    public bool IsFoggy { get; private set; }

    /// <summary>Parte del equipo que sigue en pie, de 0 a 1.</summary>
    public double TeamHealth => Fighters.Count == 0 ? 1 : (double)Fighters.Count(f => f.IsAlive) / Fighters.Count;
    protected override bool AcceptsLateFighters => true;

    /// <summary>Con más gente ocupan más calle.</summary>
    private double Spread => Math.Min(map.Radius - 6, 4 + 1.9 * Math.Sqrt(Fighters.Count));

    protected override Survivor Create(PlayerId id, string username, string color, int order, bool isBot) =>
        Equip(new Survivor(id, username, color, order, isBot, (SurvivorClass)(order % 5)));

    /// <summary>En espiral alrededor del grupo.</summary>
    protected override void Place(Survivor fighter)
    {
        var index = Fighters.Count - 1;
        var radius = Math.Min(Spread, 1.7 * Math.Sqrt(index + 0.5));
        var angle = index * 2.399963;
        (fighter.X, fighter.Z) = map.Clear(RallyX + radius * Math.Cos(angle), RallyZ + radius * Math.Sin(angle), 0.5);
        fighter.Heading = angle;
    }

    protected override void Begin()
    {
        ClearWorld();
        breakSeconds = 1;
        eventIn = 25;
        supplyIn = 1;
        rallyIn = 12;
    }

    protected override void ClearWorld()
    {
        zombies.Clear();
        barricades.Clear();
        supplies.Clear();
        turrets.Clear();
        blasts.Clear();
        strikes.Clear();
        incoming.Clear();
        Wave = 0;
        IsFoggy = dangerWarned = bossTold = false;
        breakSeconds = 0;
        (RallyX, RallyZ) = (0, 0);
        rallyColumn = rallyRow = 1;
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
        GameCommand.Collect => 4,
        GameCommand.Hide => 14,
        GameCommand.Repair => 5,
        GameCommand.Run => 4,
        GameCommand.Left or GameCommand.Right => 1.5,
        _ => 10,
    };

    /// <summary>Tocar es disparar y correr más. Caído, es levantarse.</summary>
    protected override void Tap(Survivor f, int likes)
    {
        if (f.Status == FighterStatus.Down)
        {
            Recover(f, likes / TapsToRise, by: null);
        }
        else if (f.IsAlive)
        {
            f.Fury = Math.Min(Survivor.MaxFury, f.Fury + 3 * likes);
        }
    }

    /// <summary>Un regalo pequeño es una granada al zombi más cercano.</summary>
    protected override void Throw(Survivor f, int units) => f.Grenades = Math.Min(MaxGrenades, f.Grenades + units);

    protected override void HelpFromCrowd() => DropSupply();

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
            Equip(f);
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
            GameCommand.Run => Flee(f),
            GameCommand.Left => Dash(f, -8),
            GameCommand.Right => Dash(f, 8),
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
        if (!f.IsAlive)
        {
            Recover(f, 1, by: null);
        }
        f.Ammo = Survivor.MaxAmmo;
        f.Heal(40);
        f.Shield = tier == GiftTier.Normal ? f.Shield : Math.Min(80, f.Shield + 25 * ((int)tier + 1));
        if (tier == GiftTier.Normal)
        {
            return;
        }
        // Los regalos grandes ayudan a todo el equipo.
        Upgrade(f);
        DropSupply();
        DropSupply();
        turrets.Add(new Turret(++ids, f.X, f.Z, tier == GiftTier.Legendary ? 40 : 22, f));
        if (turrets.Count > MaxTurrets)
        {
            turrets.RemoveAt(0);
        }
        if (tier == GiftTier.Legendary)
        {
            for (var i = 0; i < 12; i++)
            {
                var angle = i * 2.399963;
                var radius = 4 + 3.4 * Math.Sqrt(i);
                strikes.Add((RoundTime + 0.6 + i * 0.22, f.X + radius * Math.Cos(angle), f.Z + radius * Math.Sin(angle), f));
            }
        }
    }

    protected override void Advance(double dt)
    {
        if (!RunWave(dt))
        {
            return;
        }
        MoveRally(dt);
        RunEvents(dt);
        crowd.Fill(Fighters.Where(f => f.Status != FighterStatus.Out));
        horde.Fill(zombies);
        foreach (var survivor in Fighters)
        {
            RunSurvivor(survivor, dt);
        }
        RunTurrets(dt);
        RunStrikes();
        foreach (var zombie in zombies)
        {
            RunZombie(zombie, dt);
        }
        zombies.RemoveAll(z => z.Health <= 0);
        barricades.RemoveAll(b => b.Health <= 0);
        TakeSupplies();
        blasts.RemoveAll(b => RoundTime - b.At > BlastMemory);
        if (!dangerWarned && Wave > 0 && TeamHealth < 0.35)
        {
            dangerWarned = true;
            Tell(new Moment(MomentKind.TeamInDanger, MomentPriority.Emergency, Amount: Fighters.Count(f => f.IsAlive)));
        }
        if (!Fighters.Any(f => f.IsAlive))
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
            spawnIn = Math.Max(0.08, 12.0 / (incoming.Count + 14));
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
        IsFoggy = dangerWarned = false;
        foreach (var survivor in Fighters)
        {
            // Entre oleadas vuelven los que quedaron fuera.
            if (!survivor.IsAlive)
            {
                if (survivor.Status == FighterStatus.Out)
                {
                    Place(survivor);
                }
                Revive(survivor, 0.6);
            }
            survivor.Heal(25);
            survivor.Ammo = Survivor.MaxAmmo;
        }
        DropSupply();
        return true;
    }

    private void StartWave()
    {
        Wave++;
        var team = Fighters.Count;
        var isBossWave = Wave == Waves || (Waves > 3 && Wave == (Waves + 1) / 2);
        var count = Math.Clamp((int)(16 + team * 0.9 + Wave * 6), 22, 200);
        // La vida total crece con el equipo aunque el número de zombis en pantalla tenga un tope.
        // Un equipo muy grande no dispara todo a la vez: solo cuenta en parte.
        var strength = team <= 40 ? team : 40 + (team - 40) * 0.42;
        healthFactor = Math.Max(0.45, strength * (78.0 + 46 * Wave) / (count * 34.0));
        damageFactor = (0.3 + 0.34 * Wave) * (1 + Math.Min(team, 500) / 60.0);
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
        // Media oleada de golpe: el peligro se ve al instante.
        for (var i = incoming.Count / 2; i > 0; i--)
        {
            Spawn(incoming.Dequeue());
        }
        Tell(new Moment(MomentKind.WaveStarted, MomentPriority.RoundEnd, Amount: Wave));
    }

    /// <summary>Salen de la tierra cerca de alguien al azar: el peligro llega por todos lados.</summary>
    private void Spawn(ZombieKind kind)
    {
        var (health, speed) = kind switch
        {
            ZombieKind.Fast => (20.0, 4.9),
            ZombieKind.Tank => (110, 2.2),
            ZombieKind.Spitter => (30, 2.6),
            ZombieKind.Boss => (900 + 110.0 * Fighters.Count, 2.1),
            _ => (34, 3.1),
        };
        var alive = Fighters.Where(f => f.IsAlive).ToList();
        var (x, z) = alive.Count > 0 && alive[Dice.Next(alive.Count)] is var near ? (near.X, near.Z) : (RallyX, RallyZ);
        var angle = Dice.NextDouble() * Math.Tau;
        var distance = kind == ZombieKind.Boss ? 15 : 8 + 9 * Dice.NextDouble();
        (x, z) = map.Clear(x + distance * Math.Cos(angle), z + distance * Math.Sin(angle), 1);
        var factor = kind == ZombieKind.Boss ? 0.8 + 0.15 * Wave : healthFactor;
        zombies.Add(new Zombie(++ids, kind, x, z, health * factor, speed * (0.88 + 0.24 * Dice.NextDouble())));
        if (kind == ZombieKind.Boss && !bossTold)
        {
            bossTold = true;
            Tell(new Moment(MomentKind.BossArrived, MomentPriority.Emergency));
        }
    }

    /// <summary>El grupo pasa de un cruce a otro: el escenario cambia y nadie se queda quieto.</summary>
    private void MoveRally(double dt)
    {
        if ((rallyIn -= dt) <= 0)
        {
            rallyIn = 16 + 8 * Dice.NextDouble();
            var step = Dice.Next(2) == 0 ? 1 : -1;
            if (Dice.Next(2) == 0)
            {
                rallyColumn = rallyColumn + step is >= 0 and <= 2 ? rallyColumn + step : 1;
            }
            else
            {
                rallyRow = rallyRow + step is >= 0 and <= 2 ? rallyRow + step : 1;
            }
        }
        var (x, z) = (Crossings[rallyColumn], Crossings[rallyRow]);
        var distance = Distance(x, z, RallyX, RallyZ);
        if (distance > 0.1)
        {
            var move = Math.Min(distance, 2.3 * dt);
            RallyX += (x - RallyX) / distance * move;
            RallyZ += (z - RallyZ) / distance * move;
        }
    }

    private void RunEvents(double dt)
    {
        if ((supplyIn -= dt) <= 0)
        {
            supplyIn = 9.0 / (1 + Fighters.Count / 30.0);
            DropSupply();
        }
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
                DropSupply();
                Tell(new Moment(MomentKind.SupplyDrop, MomentPriority.Highlight));
                break;
        }
    }

    private void DropSupply()
    {
        if (supplies.Count >= 4 + Fighters.Count / 25)
        {
            return;
        }
        var radius = Spread * (0.35 + 0.75 * Math.Sqrt(Dice.NextDouble()));
        var angle = Dice.NextDouble() * Math.Tau;
        var (x, z) = map.Clear(RallyX + radius * Math.Cos(angle), RallyZ + radius * Math.Sin(angle), 1);
        supplies.Add(new Supply(++ids, x, z));
    }

    private void TakeSupplies()
    {
        foreach (var supply in supplies.ToList())
        {
            if (Fighters.Where(f => f.IsAlive && Distance(f.X, f.Z, supply.X, supply.Z) < 1.3)
                .MinBy(f => f.IsBot) is not { } lucky)
            {
                continue;
            }
            supplies.Remove(supply);
            Upgrade(lucky);
            lucky.Heal(lucky.Class == SurvivorClass.Scout ? 45 : 25);
            lucky.Ammo = Survivor.MaxAmmo;
            lucky.Earn(18);
            lucky.Act(GameCommand.Collect, 1);
        }
    }

    private static void Upgrade(Survivor f)
    {
        if (f.Weapon < Weapon.Cannon)
        {
            f.Weapon++;
        }
    }

    /// <summary>Cada clase empieza con lo suyo, sin perder un arma mejor.</summary>
    private static Survivor Equip(Survivor f)
    {
        var own = f.Class switch
        {
            SurvivorClass.Soldier => Weapon.Smg,
            SurvivorClass.Sniper => Weapon.Rifle,
            _ => Weapon.Pistol,
        };
        if (f.Weapon < own)
        {
            f.Weapon = own;
        }
        return f;
    }

    private void RunSurvivor(Survivor f, double dt)
    {
        if (f.Status == FighterStatus.Down)
        {
            LieDown(f, dt);
            return;
        }
        if (!f.IsAlive)
        {
            return;
        }
        if ((f.LookIn -= dt) <= 0 || f.Threat is { Health: <= 0 })
        {
            f.LookIn = 0.25 + 0.1 * Dice.NextDouble();
            f.Threat = Nearest(f.X, f.Z, 40);
        }
        if (f.IsBot)
        {
            RunBot(f);
        }
        Move(f, dt);
        LaunchGrenades(f, dt);
        if (f.HiddenSeconds > 0 || f.ReloadSeconds > 0)
        {
            f.TargetId = 0;
            return;
        }
        Shoot(f);
    }

    /// <summary>Quien está al lado levanta a un caído sin que nadie escriba; los toques lo hacen más deprisa.</summary>
    private void LieDown(Survivor f, double dt)
    {
        f.TargetId = 0;
        foreach (var mate in crowd.Near(f.X, f.Z))
        {
            if (mate.IsAlive && Distance(mate.X, mate.Z, f.X, f.Z) < 1.8)
            {
                Recover(f, dt / (mate.Class == SurvivorClass.Medic ? 3 : 6), mate);
                return;
            }
        }
        if ((f.BleedSeconds -= dt) <= 0)
        {
            f.Status = FighterStatus.Out;
        }
    }

    private void Recover(Survivor f, double share, Survivor? by)
    {
        if (f.Status != FighterStatus.Down || (f.Recovery += share) < 1)
        {
            return;
        }
        Revive(f, 0.5);
        if (by is null)
        {
            Tell(new Moment(MomentKind.PlayerRose, MomentPriority.Highlight, f.Username));
            return;
        }
        by.Earn(35);
        Tell(new Moment(MomentKind.PlayerRescued, MomentPriority.Highlight, f.Username, by.Username));
    }

    private void Move(Survivor f, double dt)
    {
        f.GoalSeconds -= dt;
        var toGoal = Distance(f.GoalX, f.GoalZ, f.X, f.Z);
        if (f.GoalSeconds <= 0 || toGoal < 0.7)
        {
            ChooseGoal(f);
            toGoal = Math.Max(0.01, Distance(f.GoalX, f.GoalZ, f.X, f.Z));
        }
        var (dx, dz) = ((f.GoalX - f.X) / toGoal, (f.GoalZ - f.Z) / toGoal);
        var pace = f.HiddenSeconds > 0 ? 0 : 1.0;
        if (f.Threat is { Health: > 0 } threat && f.HiddenSeconds <= 0)
        {
            var distance = Math.Max(0.1, Distance(threat.X, threat.Z, f.X, f.Z));
            var fear = threat.Kind == ZombieKind.Boss ? 6 : 3.2;
            if (distance < fear)
            {
                // Retrocede disparando: más lento que quien huye corriendo.
                var push = 1.6 * (1 - distance / fear) + 0.6;
                dx = dx * 0.5 + (f.X - threat.X) / distance * push;
                dz = dz * 0.5 + (f.Z - threat.Z) / distance * push;
                pace = f.SprintSeconds > 0 ? 1 : 0.62;
            }
        }
        foreach (var mate in crowd.Near(f.X, f.Z))
        {
            var distance = Distance(mate.X, mate.Z, f.X, f.Z);
            if (mate != f && distance is > 0.001 and < 1.3)
            {
                dx += (f.X - mate.X) / distance * (1.3 - distance) * 1.4;
                dz += (f.Z - mate.Z) / distance * (1.3 - distance) * 1.4;
            }
        }
        var length = Math.Sqrt(dx * dx + dz * dz);
        if (length < 0.05 || pace <= 0)
        {
            return;
        }
        (dx, dz) = map.Around(f.X, f.Z, dx / length, dz / length, 0.45);
        var isBehind = Distance(f.X, f.Z, RallyX, RallyZ) > Spread + 5;
        var speed = WalkSpeed * pace * (1 + 0.45 * f.Fury / Survivor.MaxFury)
            * (f.SprintSeconds > 0 ? 1.8 : isBehind ? 1.3 : 1)
            * (f.Class == SurvivorClass.Scout ? 1.18 : 1);
        (f.X, f.Z) = map.Clear(f.X + dx * speed * dt, f.Z + dz * speed * dt, 0.45);
        if (f.TargetId == 0)
        {
            f.Heading = Math.Atan2(dx, dz);
        }
    }

    private void ChooseGoal(Survivor f)
    {
        f.GoalSeconds = 1.6 + 2.4 * Dice.NextDouble();
        if (Dice.NextDouble() < 0.6
            && Fighters.Where(p => p.Status == FighterStatus.Down && Distance(p.X, p.Z, f.X, f.Z) < 13)
                .MinBy(p => Distance(p.X, p.Z, f.X, f.Z)) is { } fallen)
        {
            (f.GoalX, f.GoalZ) = (fallen.X + 0.9, fallen.Z);
            return;
        }
        if (Dice.NextDouble() < (f.IsBot ? 0.12 : 0.35)
            && supplies.MinBy(s => Distance(s.X, s.Z, f.X, f.Z)) is { } supply
            && Distance(supply.X, supply.Z, f.X, f.Z) < 16)
        {
            (f.GoalX, f.GoalZ, f.GoalSeconds) = (supply.X, supply.Z, 5);
            return;
        }
        var radius = Spread * Math.Sqrt(Dice.NextDouble());
        var angle = Dice.NextDouble() * Math.Tau;
        (f.GoalX, f.GoalZ) = map.Clear(RallyX + radius * Math.Cos(angle), RallyZ + radius * Math.Sin(angle), 0.8);
    }

    /// <summary>Disparan solos con poca cadencia; tocar la pantalla la multiplica.</summary>
    private void Shoot(Survivor f)
    {
        if (f.FireIn > 0)
        {
            return;
        }
        var weapon = WeaponStats.Of(f.Weapon);
        f.FireIn = weapon.Interval / (1 + 1.7 * f.Fury / Survivor.MaxFury) * (0.9 + 0.2 * Dice.NextDouble());
        if (Aim(f, weapon.Range) is not { } target)
        {
            f.TargetId = 0;
            return;
        }
        f.TargetId = target.Id;
        Fire(f, target, weapon, f.PowerSeconds > 0 ? 1.5 : 1);
    }

    private void Fire(Survivor f, Zombie target, WeaponStats weapon, double factor)
    {
        var damage = weapon.Damage * f.Skill * factor;
        var (x, z) = (target.X, target.Z);
        Damage(target, damage, f);
        if (weapon.Splash <= 0)
        {
            return;
        }
        foreach (var near in horde.Near(x, z).Where(o => o != target && Distance(o.X, o.Z, x, z) < weapon.Splash).Take(3).ToList())
        {
            Damage(near, damage * 0.6, f);
        }
        if (f.Weapon == Weapon.Cannon)
        {
            blasts.Add(new Blast(++ids, x, z, weapon.Splash * 0.6, RoundTime));
        }
    }

    private Zombie? Aim(Survivor f, double range)
    {
        range = IsFoggy ? Math.Min(range, 9) : f.Class == SurvivorClass.Sniper ? range + 5 : range;
        if (f.Threat is not { Health: > 0 } target || Distance(target.X, target.Z, f.X, f.Z) > range)
        {
            return null;
        }
        f.Heading = Math.Atan2(target.X - f.X, target.Z - f.Z);
        return target;
    }

    private Zombie? Nearest(double x, double z, double range)
    {
        Zombie? best = null;
        foreach (var zombie in zombies)
        {
            if (zombie.Health > 0 && Distance(zombie.X, zombie.Z, x, z) is var distance && distance < range)
            {
                (best, range) = (zombie, distance);
            }
        }
        return best;
    }

    private void LaunchGrenades(Survivor f, double dt)
    {
        if (f.Grenades == 0 || (f.GrenadeIn -= dt) > 0 || f.Threat is not { Health: > 0 } target
            || Distance(target.X, target.Z, f.X, f.Z) > 22)
        {
            return;
        }
        f.Grenades--;
        f.GrenadeIn = 0.4;
        f.Heading = Math.Atan2(target.X - f.X, target.Z - f.Z);
        f.Act(GameCommand.Attack, 0.6);
        Explode(target.X, target.Z, 3.2, 30 * f.Skill, f);
    }

    private void Explode(double x, double z, double radius, double damage, Survivor by)
    {
        blasts.Add(new Blast(++ids, x, z, radius, RoundTime));
        foreach (var zombie in zombies)
        {
            if (Distance(zombie.X, zombie.Z, x, z) <= radius + (zombie.Kind == ZombieKind.Boss ? 1.5 : 0))
            {
                Damage(zombie, damage, by);
            }
        }
    }

    private void RunStrikes()
    {
        foreach (var strike in strikes.Where(s => s.At <= RoundTime).ToList())
        {
            strikes.Remove(strike);
            Explode(strike.X, strike.Z, 4.5, 90, strike.By);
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
            : Dice.NextDouble() < 0.15 ? GameCommand.Repair
            : GameCommand.Attack;
        if (Obey(f, command))
        {
            f.Spend(command, ElapsedSeconds, Settings.CommandIntervalSeconds, CooldownOf(command));
        }
    }

    /// <summary>Ráfaga: varios disparos de golpe con el arma que lleve.</summary>
    private bool Attack(Survivor f)
    {
        if (f.Ammo < 5)
        {
            return Reload(f);
        }
        var weapon = WeaponStats.Of(f.Weapon);
        if (Aim(f, weapon.Range + 4) is not { } target)
        {
            return false;
        }
        f.Ammo -= 5;
        f.TargetId = target.Id;
        f.Fury = Math.Min(Survivor.MaxFury, f.Fury + 35);
        Fire(f, target, weapon, 2.6);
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
        var amount = f.Class == SurvivorClass.Medic ? 50 : 25;
        var patient = Fighters
            .Where(p => p.IsAlive && Distance(p.X, p.Z, f.X, f.Z) < 14)
            .MinBy(p => p.Health / p.MaxHealth);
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
        f.ReloadSeconds = f.Class == SurvivorClass.Scout ? 0.6 : 1.2;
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
        f.SprintSeconds = 3;
        (f.GoalX, f.GoalZ, f.GoalSeconds) = (fallen.X + 0.9, fallen.Z, 6);
        // Quien lo pide ya ayuda desde lejos; al llegar termina de levantarlo.
        Recover(fallen, f.Class == SurvivorClass.Medic ? 1 : 0.6, f);
        return true;
    }

    private bool Collect(Survivor f)
    {
        if (supplies.MinBy(s => Distance(s.X, s.Z, f.X, f.Z)) is not { } supply)
        {
            return false;
        }
        f.SprintSeconds = 3.5;
        (f.GoalX, f.GoalZ, f.GoalSeconds) = (supply.X, supply.Z, 8);
        return true;
    }

    /// <summary>Refuerza la barricada cercana o levanta otra entre la persona y el peligro.</summary>
    private bool Repair(Survivor f)
    {
        if (!f.TakeEnergy(20))
        {
            return false;
        }
        var factor = f.Class == SurvivorClass.Engineer ? 2.2 : 1;
        f.Earn(10);
        if (barricades.FirstOrDefault(b => b.Health < b.MaxHealth && Distance(b.X, b.Z, f.X, f.Z) < 8) is { } worn)
        {
            worn.Health = Math.Min(worn.MaxHealth, worn.Health + 70 * factor);
            return true;
        }
        var angle = f.Threat is { } threat ? Math.Atan2(threat.X - f.X, threat.Z - f.Z) : f.Heading;
        var (x, z) = map.Clear(f.X + 2.4 * Math.Sin(angle), f.Z + 2.4 * Math.Cos(angle), 0.6);
        barricades.Add(new Barricade(++ids, x, z, angle, (90 + 20 * Wave) * factor));
        if (barricades.Count > MaxBarricades)
        {
            barricades.RemoveAt(0);
        }
        return true;
    }

    private static bool Hide(Survivor f)
    {
        f.HiddenSeconds = 5;
        return true;
    }

    private bool Flee(Survivor f)
    {
        if (!f.TakeEnergy(10))
        {
            return false;
        }
        f.SprintSeconds = 3;
        if (f.Threat is { } threat)
        {
            var distance = Math.Max(0.1, Distance(threat.X, threat.Z, f.X, f.Z));
            (f.GoalX, f.GoalZ) = map.Clear(
                f.X + (f.X - threat.X) / distance * 9, f.Z + (f.Z - threat.Z) / distance * 9, 0.8);
            f.GoalSeconds = 2.5;
        }
        return true;
    }

    private bool Dash(Survivor f, double side)
    {
        f.SprintSeconds = Math.Max(f.SprintSeconds, 1.2);
        (f.GoalX, f.GoalZ) = map.Clear(f.X + side, f.Z, 0.8);
        f.GoalSeconds = 1.8;
        return true;
    }

    private static void Revive(Survivor f, double share)
    {
        f.Status = FighterStatus.Alive;
        f.Health = f.MaxHealth * share;
        f.Recovery = 0;
        f.HiddenSeconds = 1.5; // Un respiro: si no, volvería a caer en el sitio.
        f.GoalSeconds = 0;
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
            turret.FireIn = 0.3;
            if (Nearest(turret.X, turret.Z, 17) is { } target)
            {
                Damage(target, 7 + Math.Min(200, Fighters.Count) * 0.1, turret.Owner);
            }
        }
        turrets.RemoveAll(t => t.Seconds <= 0);
    }

    private void Damage(Zombie zombie, double amount, Survivor by)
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
        by.Kills++;
        by.Earn(zombie.Kind switch { ZombieKind.Boss => 120, ZombieKind.Tank => 25, _ => 10 });
        if (zombie.Kind == ZombieKind.Boss)
        {
            Tell(new Moment(MomentKind.BossDefeated, MomentPriority.RoundEnd, by.Username));
        }
    }

    private void RunZombie(Zombie z, double dt)
    {
        if (z.Health <= 0)
        {
            return;
        }
        if (z.RiseSeconds > 0)
        {
            z.RiseSeconds -= dt;
            return;
        }
        z.HitIn -= dt;
        z.IsAttacking = false;
        if ((z.LookIn -= dt) <= 0 || z.Prey is not { IsAlive: true, HiddenSeconds: <= 0 })
        {
            z.LookIn = 0.5 + 0.3 * Dice.NextDouble();
            z.Prey = NearestSurvivor(z);
        }
        if (z.Prey is not { } prey)
        {
            return;
        }
        var distance = Math.Max(0.01, Distance(prey.X, prey.Z, z.X, z.Z));
        var reach = z.Kind switch { ZombieKind.Boss => 3.4, ZombieKind.Spitter => 8, ZombieKind.Tank => 1.8, _ => 1.35 };
        if (distance <= reach)
        {
            Strike(z, prey);
            return;
        }
        var (dx, dz) = ((prey.X - z.X) / distance, (prey.Z - z.Z) / distance);
        if (barricades.FirstOrDefault(b => Distance(b.X, b.Z, z.X, z.Z) < Barricade.Radius + 0.9
            && (b.X - z.X) * dx + (b.Z - z.Z) * dz > 0.3) is { } wall)
        {
            Batter(z, wall);
            return;
        }
        foreach (var other in horde.Near(z.X, z.Z))
        {
            var gap = Distance(other.X, other.Z, z.X, z.Z);
            if (other != z && gap is > 0.001 and < 1.2)
            {
                dx += (z.X - other.X) / gap * (1.2 - gap);
                dz += (z.Z - other.Z) / gap * (1.2 - gap);
            }
        }
        var length = Math.Max(0.01, Math.Sqrt(dx * dx + dz * dz));
        var body = z.Kind == ZombieKind.Boss ? 1.2 : 0.5;
        (dx, dz) = map.Around(z.X, z.Z, dx / length, dz / length, body);
        (z.X, z.Z) = map.Clear(z.X + dx * z.Speed * dt, z.Z + dz * z.Speed * dt, body);
    }

    private void Strike(Zombie z, Survivor prey)
    {
        z.IsAttacking = true;
        if (z.HitIn > 0)
        {
            return;
        }
        z.HitIn = z.Kind == ZombieKind.Boss ? 1.6 : 1.1;
        var damage = damageFactor * (z.Kind switch
        {
            ZombieKind.Boss => 30,
            ZombieKind.Tank => 24,
            ZombieKind.Fast => 10,
            ZombieKind.Spitter => 7,
            _ => 14.0,
        });
        if (z.Kind != ZombieKind.Boss)
        {
            Wound(prey, damage);
            return;
        }
        // El gigante golpea el suelo: alcanza a todos los que tenga cerca.
        blasts.Add(new Blast(++ids, prey.X, prey.Z, 3.4, RoundTime));
        foreach (var f in crowd.Near(prey.X, prey.Z).Where(f => f.IsAlive && Distance(f.X, f.Z, prey.X, prey.Z) < 3.4).ToList())
        {
            Wound(f, damage);
        }
    }

    private void Batter(Zombie z, Barricade wall)
    {
        z.IsAttacking = true;
        if (z.HitIn > 0)
        {
            return;
        }
        z.HitIn = 1.1;
        wall.Health -= z.Kind == ZombieKind.Boss ? wall.MaxHealth : damageFactor * (z.Kind == ZombieKind.Tank ? 26 : 12);
        if (wall.Health <= 0)
        {
            Tell(new Moment(MomentKind.BarricadeBroken, MomentPriority.Highlight));
        }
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
        f.Recovery = 0;
        f.TargetId = 0;
        Tell(new Moment(MomentKind.PlayerDown, MomentPriority.Elimination, f.Username));
    }

    private Survivor? NearestSurvivor(Zombie z)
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

    private static double Distance(double x1, double z1, double x2, double z2) =>
        Math.Sqrt((x1 - x2) * (x1 - x2) + (z1 - z2) * (z1 - z2));
}

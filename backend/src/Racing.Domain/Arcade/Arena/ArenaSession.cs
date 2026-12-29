namespace Racing.Domain.Arcade.Arena;

public enum HazardKind
{
    Lightning,
    Trap,
    Quake,
    Flood,
    Beast,
    Poison,
}

/// <summary>Peligro del mapa. Mientras <see cref="Warning"/> es mayor que cero solo avisa.</summary>
public sealed class Hazard(int id, HazardKind kind, double x, double z, double radius, double warning, double seconds)
{
    public int Id { get; } = id;
    public HazardKind Kind { get; } = kind;
    public double X { get; internal set; } = x;
    public double Z { get; internal set; } = z;
    public double Radius { get; } = radius;
    public double Warning { get; internal set; } = warning;
    public double Seconds { get; internal set; } = seconds;
    internal double HitIn { get; set; }
}

public sealed record Crate(int Id, double X, double Z);

/// <summary>Participante de la isla.</summary>
public sealed class Islander(PlayerId id, string username, string color, int order, bool isBot)
    : Fighter(id, username, color, order, isBot)
{
    public double RunSeconds { get; internal set; }
    public double AirSeconds { get; internal set; }
    public double HiddenSeconds { get; internal set; }
    public double GuardSeconds { get; internal set; }
    public double Speed { get; internal set; }
    public int Eliminations { get; internal set; }
    internal double GoalX { get; set; }
    internal double GoalZ { get; set; }
    internal double GoalSeconds { get; set; }
    internal double HitIn { get; set; }
    internal double PushX { get; set; }
    internal double PushZ { get; set; }

    /// <summary>Orden de salida; los que siguen en pie no tienen.</summary>
    internal int? OutOrder { get; set; }
    internal Islander? LastHitBy { get; set; }
    internal double LastHitAt { get; set; }

    /// <summary>Reflejos: cuánto esquiva por sí mismo, igual para la misma persona.</summary>
    internal double Wits => 0.35 + Look % 40 / 100.0;

    internal override void Tick(double dt, double energyPerSecond)
    {
        base.Tick(dt, energyPerSecond);
        RunSeconds = Math.Max(0, RunSeconds - dt);
        AirSeconds = Math.Max(0, AirSeconds - dt);
        HiddenSeconds = Math.Max(0, HiddenSeconds - dt);
        GuardSeconds = Math.Max(0, GuardSeconds - dt);
        HitIn -= dt;
    }
}

/// <summary>
/// Gana el último en pie. La zona segura se cierra hasta desaparecer, así que la partida siempre termina.
/// Los personajes se mueven solos; las órdenes del público deciden cuándo arriesgar y cuándo protegerse.
/// </summary>
public sealed class ArenaSession(GameSettings settings, int number) : ArcadeSession<Islander>(settings, number)
{
    public const double IslandRadius = 44;
    private const double WalkSpeed = 3.1;
    private const double AttackRange = 6.5;
    private const int MaxHazards = 14;

    private readonly List<Hazard> hazards = [];
    private readonly List<Crate> crates = [];
    private int ids;
    private int outs;
    private double hazardIn;
    private double crateIn;
    private double fromX, fromZ, fromRadius;
    private double phaseStart, phaseWait, phaseShrink;
    private int phase;
    private int toldPhase = -1;
    private bool lastThreeTold;
    private double dangerToldAt;

    /// <summary>Radio de la zona al final de cada fase, sobre el de la isla.</summary>
    private static readonly double[] Radii = [0.72, 0.5, 0.33, 0.19, 0.08, 0];

    public override GameKind Game => GameKind.Arena;
    public IReadOnlyList<Hazard> Hazards => hazards;
    public IReadOnlyList<Crate> Crates => crates;
    public double ZoneX { get; private set; }
    public double ZoneZ { get; private set; }
    public double ZoneRadius { get; private set; } = IslandRadius;
    public double NextX { get; private set; }
    public double NextZ { get; private set; }
    public double NextRadius { get; private set; } = IslandRadius;
    public int AliveCount { get; private set; }
    protected override bool AcceptsLateFighters => false;

    protected override Islander Create(PlayerId id, string username, string color, int order, bool isBot) =>
        new(id, username, color, order, isBot);

    protected override void Place(Islander fighter)
    {
        // Espiral de girasol: reparte a cualquier cantidad de gente sin amontonarla.
        var index = Fighters.Count - 1;
        var radius = Math.Min(IslandRadius - 4, 3.2 * Math.Sqrt(index + 0.6));
        var angle = index * 2.399963;
        fighter.X = radius * Math.Cos(angle);
        fighter.Z = radius * Math.Sin(angle);
        fighter.Heading = Math.Atan2(-fighter.X, -fighter.Z);
        AliveCount = Fighters.Count;
    }

    protected override void Begin()
    {
        ClearWorld();
        AliveCount = Fighters.Count;
        PlanZone();
        hazardIn = 7;
        crateIn = 6;
        for (var i = 0; i < 5; i++)
        {
            AddHazard(HazardKind.Trap, 1.7, warning: 4, seconds: 45);
        }
    }

    protected override void ClearWorld()
    {
        hazards.Clear();
        crates.Clear();
        outs = phase = 0;
        phaseStart = 0;
        ZoneX = ZoneZ = NextX = NextZ = 0;
        ZoneRadius = NextRadius = IslandRadius;
        lastThreeTold = false;
        dangerToldAt = -60;
        toldPhase = -1;
    }

    /// <summary>En pie primero, por vida; después, quien más tardó en caer.</summary>
    protected override IEnumerable<Islander> Rank(IEnumerable<Islander> fighters) =>
        fighters
            .OrderByDescending(f => f.OutOrder ?? int.MaxValue)
            .ThenByDescending(f => f.OutOrder is null ? f.Score : 0)
            .ThenByDescending(f => f.Health)
            .ThenBy(f => f.Order);

    protected override double CooldownOf(GameCommand command) => command switch
    {
        GameCommand.Run => 6,
        GameCommand.Jump => 3,
        GameCommand.Left or GameCommand.Right => 2,
        GameCommand.Hide => 14,
        GameCommand.Attack => 3,
        GameCommand.Defend => 8,
        GameCommand.Heal => 12,
        _ => 5,
    };

    protected override bool Obey(Islander f, GameCommand command)
    {
        if (!f.IsAlive)
        {
            return false;
        }
        switch (command)
        {
            case GameCommand.Run when f.TakeEnergy(20):
                f.RunSeconds = 4;
                HeadTo(f, NextX, NextZ, 3);
                break;
            case GameCommand.Jump when f.AirSeconds <= 0:
                f.AirSeconds = 0.95;
                break;
            case GameCommand.Left:
                HeadTo(f, f.X - 9, f.Z, 2);
                f.RunSeconds = Math.Max(f.RunSeconds, 1);
                break;
            case GameCommand.Right:
                HeadTo(f, f.X + 9, f.Z, 2);
                f.RunSeconds = Math.Max(f.RunSeconds, 1);
                break;
            case GameCommand.Hide when f.TakeEnergy(25):
                f.HiddenSeconds = 4.5;
                break;
            case GameCommand.Attack:
                if (!Attack(f))
                {
                    return false;
                }
                break;
            case GameCommand.Defend when f.TakeEnergy(20):
                f.GuardSeconds = 5;
                break;
            case GameCommand.Heal when f.Health < f.MaxHealth && f.TakeEnergy(40):
                f.Heal(28);
                break;
            default:
                return false;
        }
        f.Act(command, command == GameCommand.Hide ? 4.5 : command == GameCommand.Defend ? 5 : 0.9);
        return true;
    }

    protected override void Empower(Islander f, GiftTier tier)
    {
        if (!f.IsAlive)
        {
            return; // Un regalo no devuelve a nadie a la partida.
        }
        f.Shield = Math.Min(60, f.Shield + 20 + 10 * (int)tier);
        f.Heal(15 + 10 * (int)tier);
        f.RunSeconds = Math.Max(f.RunSeconds, 3);
        if (tier != GiftTier.Normal)
        {
            // Los regalos grandes también traen suministros para los demás.
            DropCrate();
            DropCrate();
        }
    }

    protected override void Advance(double dt)
    {
        MoveZone();
        RunEvents(dt);
        foreach (var f in Fighters)
        {
            if (f.IsAlive)
            {
                Steer(f, dt);
            }
        }
        Spar();
        TakeCrates();
        RunHazards(dt);
        HurtOutside(dt);
        Settle();
    }

    private double PhaseLength => Settings.RoundSeconds / Radii.Length;

    private void PlanZone()
    {
        (fromX, fromZ, fromRadius) = (ZoneX, ZoneZ, ZoneRadius);
        phaseStart = RoundTime;
        phaseWait = PhaseLength * 0.45;
        phaseShrink = PhaseLength * 0.55;
        NextRadius = IslandRadius * Radii[phase];
        // La siguiente siempre cabe dentro de la actual.
        var shift = (fromRadius - NextRadius) * 0.7 * Dice.NextDouble();
        var angle = Dice.NextDouble() * Math.Tau;
        NextX = fromX + shift * Math.Cos(angle);
        NextZ = fromZ + shift * Math.Sin(angle);
    }

    private void MoveZone()
    {
        var elapsed = RoundTime - phaseStart;
        if (elapsed >= phaseWait && WarnOnceForPhase())
        {
            Tell(new Moment(MomentKind.ZoneMoves, MomentPriority.Emergency, Amount: AliveCount));
        }
        var progress = Math.Clamp((elapsed - phaseWait) / phaseShrink, 0, 1);
        ZoneX = fromX + (NextX - fromX) * progress;
        ZoneZ = fromZ + (NextZ - fromZ) * progress;
        ZoneRadius = fromRadius + (NextRadius - fromRadius) * progress;
        if (progress >= 1 && phase < Radii.Length - 1)
        {
            phase++;
            PlanZone();
        }
    }

    private bool WarnOnceForPhase()
    {
        var isNew = toldPhase != phase;
        toldPhase = phase;
        return isNew;
    }

    private void RunEvents(double dt)
    {
        if ((crateIn -= dt) <= 0)
        {
            crateIn = 9 + Dice.NextDouble() * 6;
            DropCrate();
            if (Dice.NextDouble() < 0.3)
            {
                Tell(new Moment(MomentKind.SupplyDrop, MomentPriority.Highlight));
            }
        }
        if ((hazardIn -= dt) > 0 || hazards.Count >= MaxHazards)
        {
            return;
        }
        hazardIn = 6 + Dice.NextDouble() * 6;
        Endanger();
    }

    protected override void Happen(SpecialEvent special)
    {
        if (special == SpecialEvent.Danger)
        {
            Endanger();
            return;
        }
        DropCrate();
        DropCrate();
        DropCrate();
        Tell(new Moment(MomentKind.SupplyDrop, MomentPriority.Highlight));
    }

    private void Endanger()
    {
        switch (Dice.Next(6))
        {
            case 0 or 1:
                for (var i = 0; i < 3 + AliveCount / 25; i++)
                {
                    AddHazard(HazardKind.Lightning, 3.4, warning: 2.6, seconds: 0.35);
                }
                Warn("tormenta");
                break;
            case 2:
                // El temblor alcanza a toda la isla: solo se esquiva saltando o cubriéndose.
                hazards.Add(new Hazard(++ids, HazardKind.Quake, 0, 0, IslandRadius, 3.2, 0.6));
                Warn("terremoto");
                break;
            case 3:
                AddHazard(HazardKind.Flood, 9, warning: 3, seconds: 9);
                Warn("inundacion");
                break;
            case 4:
                AddHazard(HazardKind.Beast, 1.6, warning: 1.5, seconds: 14);
                Warn("animal");
                break;
            default:
                AddHazard(HazardKind.Poison, 6, warning: 2.5, seconds: 11);
                Warn("toxica");
                break;
        }
    }

    private void Warn(string what) =>
        Tell(new Moment(MomentKind.HazardSoon, MomentPriority.Highlight, Detail: what));

    private void AddHazard(HazardKind kind, double radius, double warning, double seconds)
    {
        var (x, z) = SomewhereInZone(0.92);
        hazards.Add(new Hazard(++ids, kind, x, z, radius, warning, seconds));
    }

    private void DropCrate()
    {
        if (crates.Count < 8)
        {
            var (x, z) = SomewhereInZone(0.85);
            crates.Add(new Crate(++ids, x, z));
        }
    }

    private (double X, double Z) SomewhereInZone(double share)
    {
        var radius = Math.Max(1, ZoneRadius) * share * Math.Sqrt(Dice.NextDouble());
        var angle = Dice.NextDouble() * Math.Tau;
        return (ZoneX + radius * Math.Cos(angle), ZoneZ + radius * Math.Sin(angle));
    }

    private static void HeadTo(Islander f, double x, double z, double seconds)
    {
        f.GoalX = x;
        f.GoalZ = z;
        f.GoalSeconds = seconds;
        f.HiddenSeconds = 0;
    }

    private void Steer(Islander f, double dt)
    {
        f.GoalSeconds -= dt;
        var outside = Distance(f.X, f.Z, ZoneX, ZoneZ) > ZoneRadius - 1.5;
        if (f.GoalSeconds <= 0 || (outside && Distance(f.GoalX, f.GoalZ, ZoneX, ZoneZ) > ZoneRadius))
        {
            ChooseGoal(f, outside);
        }
        if (f.IsBot)
        {
            RunBot(f);
        }
        var speed = f.HiddenSeconds > 0 && !outside ? 0
            : WalkSpeed * (f.RunSeconds > 0 ? 1.9 : outside ? 1.25 : 1) * (f.GuardSeconds > 0 ? 0.6 : 1) * (InFlood(f) ? 0.55 : 1);
        var distance = Distance(f.GoalX, f.GoalZ, f.X, f.Z);
        if (distance < 0.6)
        {
            f.GoalSeconds = 0;
            speed = 0;
        }
        f.Speed = speed;
        if (speed > 0)
        {
            var (dx, dz) = ((f.GoalX - f.X) / distance, (f.GoalZ - f.Z) / distance);
            f.X += dx * speed * dt;
            f.Z += dz * speed * dt;
            f.Heading = Math.Atan2(dx, dz);
        }
        f.X += f.PushX * dt;
        f.Z += f.PushZ * dt;
        f.PushX *= Math.Pow(0.02, dt);
        f.PushZ *= Math.Pow(0.02, dt);
        KeepOnIsland(f);
    }

    private static void KeepOnIsland(Islander f)
    {
        var fromCenter = Math.Sqrt(f.X * f.X + f.Z * f.Z);
        if (fromCenter > IslandRadius)
        {
            f.X *= IslandRadius / fromCenter;
            f.Z *= IslandRadius / fromCenter;
        }
    }

    private void ChooseGoal(Islander f, bool outside)
    {
        f.GoalSeconds = 2 + 3 * Dice.NextDouble();
        if (Threat(f) is { } threat && Dice.NextDouble() < f.Wits)
        {
            var away = Math.Max(0.1, Distance(f.X, f.Z, threat.X, threat.Z));
            f.GoalX = f.X + (f.X - threat.X) / away * (threat.Radius + 4);
            f.GoalZ = f.Z + (f.Z - threat.Z) / away * (threat.Radius + 4);
            return;
        }
        if (!outside && crates.Count > 0 && Dice.NextDouble() < 0.4)
        {
            var crate = crates.MinBy(c => Distance(c.X, c.Z, f.X, f.Z))!;
            (f.GoalX, f.GoalZ) = (crate.X, crate.Z);
            f.GoalSeconds = 6;
            return;
        }
        var radius = Math.Max(0.5, NextRadius) * Math.Sqrt(Dice.NextDouble()) * 0.95;
        var angle = Dice.NextDouble() * Math.Tau;
        f.GoalX = NextX + radius * Math.Cos(angle);
        f.GoalZ = NextZ + radius * Math.Sin(angle);
    }

    private Hazard? Threat(Islander f) =>
        hazards.FirstOrDefault(h => h.Kind != HazardKind.Quake && Distance(h.X, h.Z, f.X, f.Z) < h.Radius + 1.5);

    private bool InFlood(Islander f) =>
        hazards.Any(h => h.Kind == HazardKind.Flood && h.Warning <= 0 && Distance(h.X, h.Z, f.X, f.Z) < h.Radius);

    private void RunBot(Islander f)
    {
        if (Dice.NextDouble() > 0.01 || !f.IsReady(GameCommand.Attack, ElapsedSeconds))
        {
            return;
        }
        var command = f.Health < 40 ? GameCommand.Heal
            : hazards.Any(h => h.Kind == HazardKind.Quake) ? GameCommand.Jump
            : GameCommand.Attack;
        if (Obey(f, command))
        {
            f.Spend(command, ElapsedSeconds, Settings.CommandIntervalSeconds, CooldownOf(command));
        }
    }

    private bool Attack(Islander f)
    {
        var target = Fighters
            .Where(o => o != f && o.IsAlive && o.HiddenSeconds <= 0 && Distance(o.X, o.Z, f.X, f.Z) < AttackRange)
            .MinBy(o => Distance(o.X, o.Z, f.X, f.Z));
        if (target is null || !f.TakeEnergy(15))
        {
            return false;
        }
        f.Heading = Math.Atan2(target.X - f.X, target.Z - f.Z);
        Hit(f, target, 17, push: 9);
        return true;
    }

    private void Hit(Islander from, Islander to, double damage, double push)
    {
        if (to.AirSeconds > 0)
        {
            return;
        }
        to.Hurt(damage * (to.GuardSeconds > 0 ? 0.3 : 1));
        to.LastHitBy = from;
        to.LastHitAt = RoundTime;
        from.Score += (int)damage;
        var distance = Math.Max(0.3, Distance(to.X, to.Z, from.X, from.Z));
        to.PushX += (to.X - from.X) / distance * push;
        to.PushZ += (to.Z - from.Z) / distance * push;
    }

    /// <summary>Quien se cruza con otro se empuja: mantiene viva la partida sin que nadie escriba.</summary>
    private void Spar()
    {
        Islander[] alive = [.. Fighters.Where(f => f.IsAlive && f.HiddenSeconds <= 0)];
        for (var i = 0; i < alive.Length; i++)
        {
            for (var j = i + 1; j < alive.Length; j++)
            {
                var (a, b) = (alive[i], alive[j]);
                if (Math.Abs(a.X - b.X) > 1.3 || Math.Abs(a.Z - b.Z) > 1.3 || Distance(a.X, a.Z, b.X, b.Z) > 1.3)
                {
                    continue;
                }
                if (a.HitIn <= 0 && b.IsAlive)
                {
                    a.HitIn = 1.4;
                    Hit(a, b, 4, push: 4);
                }
                if (b.HitIn <= 0 && a.IsAlive)
                {
                    b.HitIn = 1.4;
                    Hit(b, a, 4, push: 4);
                }
            }
        }
    }

    private void TakeCrates()
    {
        foreach (var crate in crates.ToList())
        {
            if (Fighters.FirstOrDefault(f => f.IsAlive && Distance(f.X, f.Z, crate.X, crate.Z) < 1.4) is not { } lucky)
            {
                continue;
            }
            crates.Remove(crate);
            lucky.Heal(20);
            lucky.Shield = Math.Min(60, lucky.Shield + 15);
            lucky.Energy = Fighter.MaxEnergy;
            lucky.Score += 10;
        }
    }

    private void RunHazards(double dt)
    {
        foreach (var h in hazards)
        {
            if (h.Warning > 0)
            {
                h.Warning -= dt;
                continue;
            }
            h.Seconds -= dt;
            if (h.Kind == HazardKind.Beast)
            {
                Hunt(h, dt);
            }
            if ((h.HitIn -= dt) > 0)
            {
                continue;
            }
            h.HitIn = h.Kind is HazardKind.Lightning or HazardKind.Quake ? 60 : 1;
            foreach (var f in Fighters.Where(f => f.IsAlive && Distance(f.X, f.Z, h.X, h.Z) < h.Radius))
            {
                Suffer(f, h);
            }
        }
        hazards.RemoveAll(h => h.Seconds <= 0);
    }

    private static void Suffer(Islander f, Hazard h)
    {
        // En el aire no alcanzan los peligros del suelo.
        if (f.AirSeconds > 0 && h.Kind is HazardKind.Quake or HazardKind.Trap or HazardKind.Flood)
        {
            return;
        }
        var damage = h.Kind switch
        {
            HazardKind.Lightning => 32,
            HazardKind.Trap => 18,
            HazardKind.Quake => 13,
            HazardKind.Beast => 16,
            HazardKind.Flood => 5,
            _ => 7,
        };
        f.Hurt(damage * (f.GuardSeconds > 0 ? 0.35 : 1));
        if (h.Kind == HazardKind.Trap)
        {
            h.Seconds = 0; // Salta una sola vez.
        }
    }

    private void Hunt(Hazard beast, double dt)
    {
        if (Fighters.Where(f => f.IsAlive && f.HiddenSeconds <= 0).MinBy(f => Distance(f.X, f.Z, beast.X, beast.Z)) is not { } prey)
        {
            return;
        }
        var distance = Distance(prey.X, prey.Z, beast.X, beast.Z);
        if (distance > 0.8)
        {
            beast.X += (prey.X - beast.X) / distance * 4.2 * dt;
            beast.Z += (prey.Z - beast.Z) / distance * 4.2 * dt;
        }
    }

    private void HurtOutside(double dt)
    {
        foreach (var f in Fighters)
        {
            if (!f.IsAlive || Distance(f.X, f.Z, ZoneX, ZoneZ) <= ZoneRadius)
            {
                continue;
            }
            f.Hurt((4 + 3 * phase) * dt);
            if (f.Health < 30 && !f.IsBot && RoundTime - dangerToldAt > 20)
            {
                dangerToldAt = RoundTime;
                Tell(new Moment(MomentKind.PlayerInDanger, MomentPriority.Highlight, f.Username));
            }
        }
    }

    /// <summary>
    /// Retira a quien se quedó sin vida, de menos a más. Si caen todos a la vez queda en pie el mejor:
    /// siempre hay un ganador.
    /// </summary>
    private void Settle()
    {
        foreach (var f in Fighters.Where(f => f.IsAlive && f.Health <= 0).OrderBy(f => f.Score).ThenByDescending(f => f.Order).ToList())
        {
            if (AliveCount <= 1)
            {
                f.Health = 1;
                break;
            }
            f.Status = FighterStatus.Out;
            f.OutOrder = ++outs;
            AliveCount--;
            var by = f.LastHitBy is { IsAlive: true } rival && RoundTime - f.LastHitAt < 4 ? rival : null;
            if (by is not null)
            {
                by.Eliminations++;
                by.Score += 50;
            }
            Tell(new Moment(MomentKind.Eliminated, MomentPriority.Elimination, f.Username, by?.Username, AliveCount));
        }
        if (AliveCount <= 1 || RemainingSeconds <= StepSeconds)
        {
            End(won: null);
        }
        else if (AliveCount <= 3 && Fighters.Count > 4 && !lastThreeTold)
        {
            lastThreeTold = true;
            Tell(new Moment(MomentKind.LastThree, MomentPriority.RoundEnd, Amount: AliveCount));
        }
    }

    private static double Distance(double x1, double z1, double x2, double z2) =>
        Math.Sqrt((x1 - x2) * (x1 - x2) + (z1 - z2) * (z1 - z2));
}

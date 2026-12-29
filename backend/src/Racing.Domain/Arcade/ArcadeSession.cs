namespace Racing.Domain.Arcade;

public enum RoundStatus
{
    Waiting,
    Countdown,
    Running,
    Finished,
}

public sealed record RoundStanding(PlayerId PlayerId, string Username, int Position, int Score, bool Survived);

/// <summary>Resultado de una partida.</summary>
/// <param name="Won">En un juego cooperativo, si el equipo ganó; nulo en los demás.</param>
/// <param name="Standings">Del primero al último, sin participantes automáticos.</param>
public sealed record RoundResult(bool? Won, string? Winner, IReadOnlyList<RoundStanding> Standings);

/// <summary>Acontecimientos que el panel o Luna pueden pedir. El motor decide cómo y cuándo ocurren.</summary>
public enum SpecialEvent
{
    Supplies,
    Danger,
}

/// <summary>Un juego por partidas, sin importar cuál.</summary>
public interface IArcadeSession
{
    GameKind Game { get; }
    Guid RoundId { get; }
    int Number { get; }
    RoundStatus Status { get; }
    double RemainingSeconds { get; }
    double ElapsedSeconds { get; }
    IReadOnlyList<FeedEntry> Feed { get; }
    IReadOnlyList<Fighter> Ranking { get; }
    RoundResult? Result { get; }
    int HumanCount { get; }

    /// <summary>Lo que falta para la próxima ayuda de quienes solo pueden tocar, de 0 a 1.</summary>
    double CrowdHelp { get; }

    EventOutcome Handle(LiveEvent liveEvent, int units);
    void Step();
    void Start();
    void Finish();
    void Restart();
    GameSettings Settings { get; }
    void Configure(GameSettings changed);
    void ReportViewers(int count);
    IReadOnlyList<Moment> TakeMoments();

    /// <returns>Falso si ahora no hay partida en marcha.</returns>
    bool Trigger(SpecialEvent special);
}

/// <summary>
/// Lo que comparten los juegos por partidas: público, participantes, órdenes, regalos y fases. Cada juego
/// solo añade su mundo y sus reglas. Avanza en pasos fijos y no es seguro entre hilos.
/// </summary>
public abstract class ArcadeSession<TFighter> : IArcadeSession
    where TFighter : Fighter
{
    public const double StepSeconds = 0.05;
    private const int FeedSize = 8;
    private const int MaxMoments = 100;
    private const int MaxViewers = 5000;
    private const int LikesPerEnergy = 2;
    private const double SpotlightSeconds = 6;
    private const double ShowcaseWait = 4;

    /// <summary>Toques de quienes están fuera para mandar una ayuda; crece con la gente que toca.</summary>
    private const int TapsPerHelp = 40;

    private static readonly string[] Palette =
    [
        "#ff3b5c", "#2f8dff", "#ff7ac8", "#35d06a", "#b566ff", "#ff7a2f", "#5fd4ff", "#ffd23f", "#f2f2f7", "#2fd6b5",
    ];

    private static readonly string[] BotNames =
        ["Nube", "Rayo", "Pixel", "Chispa", "Bit", "Cometa", "Turbo", "Panda", "Kiwi", "Trueno", "Coco", "Zorro"];

    private readonly Dictionary<PlayerId, Viewer> viewers = [];
    private readonly Dictionary<PlayerId, TFighter> byId = [];
    private readonly List<FeedEntry> feed = [];
    private readonly List<Moment> moments = [];
    private GameSettings pending;
    private long activity;
    private long feedEntries;
    private int created;
    private int joined;
    private int? reportedViewers;
    private double phaseSeconds;
    private double crowdTaps;

    private sealed class Viewer(string username, string color)
    {
        public string Username { get; set; } = username;
        public string Color { get; } = color;
        public bool IsConnected { get; set; } = true;
        public DateTimeOffset LastEventAt { get; set; }
        public double LastSeenSeconds { get; set; }
        public long LastSeen { get; set; }
    }

    protected ArcadeSession(GameSettings settings, int number)
    {
        Settings = pending = settings;
        Number = number;
        Dice = new Random(number);
    }

    public abstract GameKind Game { get; }
    public Guid RoundId { get; private set; } = Guid.NewGuid();
    public int Number { get; private set; }
    public RoundStatus Status { get; private set; } = RoundStatus.Waiting;
    public double ElapsedSeconds { get; private set; }
    public IReadOnlyList<FeedEntry> Feed => feed;
    public IReadOnlyList<Fighter> Ranking { get; private set; } = [];
    public RoundResult? Result { get; private set; }
    public int HumanCount => byId.Values.Count(f => !f.IsBot);
    public double CrowdHelp => crowdTaps / TapsNeeded;
    private double TapsNeeded => TapsPerHelp + byId.Values.Count(f => !f.IsBot && !f.IsAlive) * 4;

    public double RemainingSeconds => Status switch
    {
        RoundStatus.Countdown => Math.Max(0, Settings.CountdownSeconds - phaseSeconds),
        RoundStatus.Running => Math.Max(0, Settings.RoundSeconds - phaseSeconds),
        RoundStatus.Finished => Math.Max(0, Settings.ResultsSeconds - phaseSeconds),
        _ => 0,
    };

    public GameSettings Settings { get; private set; }

    /// <summary>Azar de la partida: con los mismos sucesos se repite igual.</summary>
    protected Random Dice { get; private set; }

    /// <summary>Segundos desde que empezó la partida.</summary>
    protected double RoundTime => Status == RoundStatus.Running ? phaseSeconds : 0;
    protected IReadOnlyCollection<TFighter> Fighters => byId.Values;

    /// <summary>Energía que se recupera sola.</summary>
    protected virtual double EnergyPerSecond => 5;

    protected abstract TFighter Create(PlayerId id, string username, string color, int order, bool isBot);

    /// <summary>Coloca a quien entra, también con la partida empezada.</summary>
    protected abstract void Place(TFighter fighter);

    /// <summary>Si quien llega con la partida en marcha juega ya o espera a la siguiente.</summary>
    protected abstract bool AcceptsLateFighters { get; }

    protected abstract void Begin();
    protected abstract void Advance(double dt);

    /// <returns>Si la orden se pudo cumplir; solo entonces gasta su espera.</returns>
    protected abstract bool Obey(TFighter fighter, GameCommand command);
    protected abstract double CooldownOf(GameCommand command);
    protected abstract void Empower(TFighter fighter, GiftTier tier);

    /// <summary>Toques en la pantalla de quien participa.</summary>
    protected abstract void Tap(TFighter fighter, int likes);

    /// <summary>Efecto inmediato de cada unidad de regalo, también de la más pequeña.</summary>
    protected abstract void Throw(TFighter fighter, int units);

    /// <summary>Ayuda que consiguen con sus toques quienes están fuera.</summary>
    protected abstract void HelpFromCrowd();

    /// <summary>Quien llega tarde continúa donde estaba un BOT.</summary>
    protected virtual void Inherit(TFighter from, TFighter to)
    {
        (to.X, to.Z, to.Heading) = (from.X, from.Z, from.Heading);
        to.Health = Math.Max(from.Health, to.MaxHealth * 0.7); // Entrar para caer al instante no invita a quedarse.
    }
    protected abstract IEnumerable<TFighter> Rank(IEnumerable<TFighter> fighters);
    protected abstract void ClearWorld();
    protected abstract void Happen(SpecialEvent special);

    public void Configure(GameSettings changed)
    {
        pending = changed;
        if (Status == RoundStatus.Waiting)
        {
            Settings = changed;
        }
    }

    public bool Trigger(SpecialEvent special)
    {
        if (Status != RoundStatus.Running)
        {
            return false;
        }
        Happen(special);
        return true;
    }

    public void ReportViewers(int count) => reportedViewers = count;

    public EventOutcome Handle(LiveEvent liveEvent, int units)
    {
        if (liveEvent.Type == LiveEventType.Leave)
        {
            return Disconnect(liveEvent);
        }
        var viewer = Recognize(liveEvent);
        var fighter = EnsureFighter(liveEvent.PlayerId, viewer);
        if (fighter is not null && liveEvent.Type != LiveEventType.Join)
        {
            fighter.ActiveSeconds = SpotlightSeconds;
        }
        switch (liveEvent.Type)
        {
            case LiveEventType.Gift:
                return ReceiveGift(fighter, viewer, liveEvent.Gift!, units, liveEvent);
            case LiveEventType.Like:
                if (fighter is not null)
                {
                    fighter.Energy = Math.Min(Fighter.MaxEnergy, fighter.Energy + (double)liveEvent.Likes / LikesPerEnergy);
                }
                if (Status == RoundStatus.Running)
                {
                    ReceiveTaps(fighter, liveEvent.Likes);
                }
                return EventOutcome.Accepted;
            case LiveEventType.Comment:
                return ReceiveComment(fighter, liveEvent.Comment);
            case LiveEventType.Follow:
                Announce(LiveEventType.Follow, viewer.Username);
                return EventOutcome.Accepted;
            default:
                return fighter is null && Status == RoundStatus.Waiting ? EventOutcome.RaceFull : EventOutcome.Accepted;
        }
    }

    /// <summary>Abre la cuenta atrás; si ya corre, la deja en los últimos segundos.</summary>
    public void Start()
    {
        if (Status == RoundStatus.Finished)
        {
            Prepare();
        }
        if (Status == RoundStatus.Countdown)
        {
            phaseSeconds = Math.Max(phaseSeconds, Settings.CountdownSeconds - Race.LastCallSeconds);
            return;
        }
        if (Status != RoundStatus.Waiting)
        {
            throw new InvalidOperationException("La partida ya ha comenzado.");
        }
        Enter(RoundStatus.Countdown);
        FillWithBots();
        Tell(new Moment(MomentKind.RoundSoon, MomentPriority.Highlight, Amount: HumanCount));
    }

    public void Finish()
    {
        if (Status != RoundStatus.Running)
        {
            throw new InvalidOperationException("La partida no está en marcha.");
        }
        End(won: null);
    }

    public void Restart()
    {
        Prepare();
        Tell(new Moment(MomentKind.RoundSoon, MomentPriority.Highlight, Amount: HumanCount));
    }

    public void Step()
    {
        ElapsedSeconds += StepSeconds;
        phaseSeconds += StepSeconds;
        switch (Status)
        {
            case RoundStatus.Waiting when Settings.AutoStart
                && (HumanCount > 0 || (Settings.Showcase && phaseSeconds >= ShowcaseWait)):
                Start();
                break;
            case RoundStatus.Countdown when RemainingSeconds <= 0:
                Enter(RoundStatus.Running);
                Begin();
                Tell(new Moment(MomentKind.RoundStarted, MomentPriority.Highlight, Amount: byId.Count));
                break;
            case RoundStatus.Running:
                foreach (var fighter in byId.Values)
                {
                    fighter.Tick(StepSeconds, EnergyPerSecond);
                }
                Advance(StepSeconds);
                break;
            case RoundStatus.Finished when RemainingSeconds <= 0:
                Prepare();
                break;
        }
        UpdateRanking();
    }

    public IReadOnlyList<Moment> TakeMoments()
    {
        // Sin público, Luna solo invita a entrar: no retransmite una partida entre BOT.
        var hasAudience = HumanCount > 0;
        Moment[] taken = [.. moments.Where(m => hasAudience || m.Kind == MomentKind.RoundSoon)];
        moments.Clear();
        return taken;
    }

    /// <summary>Cierra la partida. A partir de aquí el resultado no cambia.</summary>
    protected void End(bool? won)
    {
        UpdateRanking();
        var first = Ranking.Count > 0 ? Ranking[0] : null;
        Result = new RoundResult(
            won,
            won is null ? first?.Username : null,
            [.. Ranking.Where(f => !f.IsBot).Select(f =>
                new RoundStanding(f.Id, f.Username, f.Position, f.Score, f.Status == FighterStatus.Alive))]);
        Enter(RoundStatus.Finished);
        Tell(won switch
        {
            true => new Moment(MomentKind.CollectiveWin, MomentPriority.RoundEnd, first?.Username),
            false => new Moment(MomentKind.CollectiveLoss, MomentPriority.RoundEnd, first?.Username),
            _ => new Moment(MomentKind.Winner, MomentPriority.RoundEnd, first?.Username),
        });
    }

    protected void Tell(Moment moment)
    {
        moments.Add(moment);
        if (moments.Count > MaxMoments)
        {
            moments.RemoveAt(0);
        }
    }

    private void Enter(RoundStatus next)
    {
        Status = next;
        phaseSeconds = 0;
    }

    private void UpdateRanking()
    {
        // Con el resultado cerrado el orden ya no cambia.
        if (Status == RoundStatus.Finished && Result is not null)
        {
            return;
        }
        TFighter[] ranked = [.. Rank(byId.Values)];
        for (var i = 0; i < ranked.Length; i++)
        {
            ranked[i].Position = i + 1;
        }
        Ranking = ranked;
    }

    private Viewer Recognize(LiveEvent liveEvent)
    {
        if (!viewers.TryGetValue(liveEvent.PlayerId, out var viewer))
        {
            viewer = new Viewer(liveEvent.Username, Palette[created++ % Palette.Length]);
            viewers.Add(liveEvent.PlayerId, viewer);
            if (viewers.Count > MaxViewers)
            {
                viewers.Remove(viewers.Where(v => !byId.ContainsKey(v.Key)).MinBy(v => v.Value.LastSeen).Key);
            }
        }
        if (liveEvent.Timestamp >= viewer.LastEventAt)
        {
            viewer.Username = liveEvent.Username;
            viewer.IsConnected = true;
            viewer.LastEventAt = liveEvent.Timestamp;
        }
        viewer.LastSeen = ++activity;
        viewer.LastSeenSeconds = ElapsedSeconds;
        return viewer;
    }

    private TFighter? EnsureFighter(PlayerId id, Viewer viewer)
    {
        if (byId.TryGetValue(id, out var existing))
        {
            existing.Username = viewer.Username;
            return existing;
        }
        if (Status == RoundStatus.Finished)
        {
            return null; // Jugará la siguiente.
        }
        // Una persona real siempre tiene sitio antes que un participante automático.
        if (byId.Count >= Settings.MaxPlayers || (Status == RoundStatus.Running && !AcceptsLateFighters))
        {
            return byId.Values.FirstOrDefault(f => f.IsBot && f.IsAlive) is { } bot ? TakeOver(bot, id, viewer) : null;
        }
        else if (Status == RoundStatus.Countdown && byId.Count >= Settings.MinFighters
            && byId.Values.FirstOrDefault(f => f.IsBot) is { } spare)
        {
            byId.Remove(spare.Id);
        }
        return Welcome(Add(id, viewer.Username, viewer.Color, isBot: false));
    }

    private TFighter TakeOver(TFighter bot, PlayerId id, Viewer viewer)
    {
        var fighter = Create(id, viewer.Username, viewer.Color, joined++, isBot: false);
        Inherit(bot, fighter);
        byId.Remove(bot.Id);
        byId.Add(id, fighter);
        return Welcome(fighter);
    }

    private TFighter Welcome(TFighter fighter)
    {
        fighter.ActiveSeconds = SpotlightSeconds;
        Announce(LiveEventType.Join, fighter.Username);
        Tell(new Moment(MomentKind.Welcome, MomentPriority.Chatter, fighter.Username));
        return fighter;
    }

    private void ReceiveTaps(TFighter? fighter, int likes)
    {
        if (fighter is not null && fighter.Status != FighterStatus.Out)
        {
            Tap(fighter, likes);
            return;
        }
        crowdTaps += likes;
        if (crowdTaps >= TapsNeeded)
        {
            crowdTaps = 0;
            HelpFromCrowd();
        }
    }

    private TFighter Add(PlayerId id, string username, string color, bool isBot)
    {
        var fighter = Create(id, username, color, joined++, isBot);
        byId.Add(id, fighter);
        Place(fighter);
        return fighter;
    }

    private void FillWithBots()
    {
        for (var i = 0; byId.Count < Math.Min(Settings.MinFighters, Settings.MaxPlayers); i++)
        {
            var id = new PlayerId("bot", $"{Number}-{i}");
            if (!byId.ContainsKey(id))
            {
                Add(id, $"BOT {BotNames[i % BotNames.Length]}", "#8e93a8", isBot: true);
            }
        }
    }

    private EventOutcome Disconnect(LiveEvent liveEvent)
    {
        if (!viewers.TryGetValue(liveEvent.PlayerId, out var viewer) || liveEvent.Timestamp < viewer.LastEventAt)
        {
            return EventOutcome.Ignored;
        }
        viewer.IsConnected = false;
        viewer.LastEventAt = liveEvent.Timestamp;
        if (Status is RoundStatus.Waiting or RoundStatus.Countdown)
        {
            byId.Remove(liveEvent.PlayerId);
        }
        return EventOutcome.Accepted;
    }

    private EventOutcome ReceiveComment(TFighter? fighter, string? comment)
    {
        if (CommandParser.Parse(Game, comment) is not { } command)
        {
            return EventOutcome.Ignored;
        }
        if (command == GameCommand.Join)
        {
            return EventOutcome.Accepted;
        }
        return fighter is not null && TryCommand(fighter, command) ? EventOutcome.Accepted : EventOutcome.Ignored;
    }

    private bool TryCommand(TFighter fighter, GameCommand command)
    {
        // La clase se elige también antes de empezar.
        var isClass = command >= GameCommand.Soldier;
        if (!Settings.CommandsEnabled || Settings.DisabledCommands.Contains(command)
            || !(Status == RoundStatus.Running || (isClass && Status == RoundStatus.Countdown))
            || !fighter.IsReady(command, ElapsedSeconds)
            || !Obey(fighter, command))
        {
            return false;
        }
        var cooldown = Settings.Cooldowns.TryGetValue(command, out var own) ? own : CooldownOf(command);
        fighter.Spend(command, ElapsedSeconds, Settings.CommandIntervalSeconds, cooldown);
        return true;
    }

    private EventOutcome ReceiveGift(TFighter? fighter, Viewer viewer, Gift gift, int units, LiveEvent source)
    {
        if (units <= 0)
        {
            return EventOutcome.Duplicate;
        }
        var tier = Settings.TierOf((long)gift.Diamonds * gift.Count);
        var isNewTier = tier > Settings.TierOf((long)gift.Diamonds * (gift.Count - units));
        Announce(LiveEventType.Gift, viewer.Username, gift, gift.StreakId is null ? null : $"{source.PlayerId}:{gift.Id}:{gift.StreakId}", tier);
        if (isNewTier)
        {
            Tell(new Moment(MomentKind.BigGift, MomentPriority.BigGift, viewer.Username, gift.Name, gift.Count));
        }
        if (!Settings.GiftsEnabled || fighter is null || Status != RoundStatus.Running)
        {
            return EventOutcome.Accepted; // Se agradece igual.
        }
        if (tier == GiftTier.Normal)
        {
            Throw(fighter, units);
        }
        if (fighter.GiftPowers >= Settings.MaxGiftPowers || ElapsedSeconds < fighter.GiftReadyAt)
        {
            return EventOutcome.Accepted; // Sin más ventaja: el tope vale para todos.
        }
        fighter.GiftPowers++;
        fighter.GiftReadyAt = ElapsedSeconds + Settings.GiftPowerSeconds / 2;
        fighter.PowerSeconds = Settings.GiftPowerSeconds;
        Empower(fighter, tier);
        return EventOutcome.Accepted;
    }

    private void Announce(LiveEventType type, string username, Gift? gift = null, string? streak = null, GiftTier tier = GiftTier.Normal)
    {
        var previous = streak is null ? -1 : feed.FindIndex(e => e.Streak == streak);
        var id = previous < 0 ? ++feedEntries : feed[previous].Id;
        if (previous >= 0)
        {
            feed.RemoveAt(previous);
        }
        feed.Add(new FeedEntry(id, type, username, gift?.Name, gift?.Count ?? 0, streak, tier));
        if (feed.Count > FeedSize)
        {
            feed.RemoveAt(0);
        }
    }

    /// <summary>Entra el público presente con actividad más reciente.</summary>
    private void Prepare()
    {
        Settings = pending;
        Number++;
        RoundId = Guid.NewGuid();
        Dice = new Random(Number);
        Result = null;
        crowdTaps = 0;
        byId.Clear();
        ClearWorld();
        Enter(RoundStatus.Waiting);
        var room = Math.Min(Settings.MaxPlayers, Math.Max(1, reportedViewers ?? int.MaxValue));
        foreach (var (id, viewer) in viewers
            .Where(v => v.Value.IsConnected && ElapsedSeconds - v.Value.LastSeenSeconds < Settings.InactiveSeconds)
            .OrderByDescending(v => v.Value.LastSeen)
            .Take(room)
            .ToList())
        {
            Add(id, viewer.Username, viewer.Color, isBot: false);
        }
        UpdateRanking();
    }
}

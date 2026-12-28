namespace Racing.Domain;

/// <summary>Suceso apto para mostrarse en pantalla. No incluye el texto de los comentarios.</summary>
/// <param name="Streak">Identifica la racha; sus avisos comparten una sola entrada con el total.</param>
public sealed record FeedEntry(
    long Id,
    LiveEventType Type,
    string Username,
    string? GiftName,
    int GiftCount,
    string? Streak = null);

/// <summary>
/// Un LIVE: sus espectadores y sus carreras, una tras otra. Las sesiones no comparten estado.
/// No es segura entre hilos; quien la aloja debe sincronizar el acceso.
/// </summary>
public sealed class LiveSession
{
    private const int FeedSize = 8;
    private const int RememberedEvents = 20_000;
    private const int HistorySize = 100;

    private static readonly string[] Palette =
    [
        "#ff2d55", "#0a84ff", "#ffd60a", "#30d158", "#bf5af2", "#ff9f0a", "#64d2ff", "#f2f2f7",
    ];

    private readonly RaceRules rules;
    private readonly SpeedProfile track;
    private readonly Dictionary<string, Player> players = [];
    private readonly RecentKeys<bool> processedEvents = new(RememberedEvents);
    private readonly RecentKeys<int> streakUnits = new(RememberedEvents);
    private readonly List<FeedEntry> feed = [];
    private readonly Queue<RaceResult> history = new();
    private long activity;
    private long feedEntries;
    private long steps;
    private int playersCreated;

    public LiveSession(string id, RaceRules rules, SpeedProfile track)
    {
        Id = id;
        this.rules = rules;
        this.track = track;
        Race = CreateRace(1);
    }

    public string Id { get; }
    public Race Race { get; private set; }

    /// <summary>Tiempo de juego transcurrido; nunca retrocede.</summary>
    public double ElapsedSeconds => steps * Race.StepSeconds;

    /// <summary>Del más antiguo al más reciente.</summary>
    public IReadOnlyCollection<FeedEntry> Feed => feed;

    /// <summary>Resultados cerrados. En la Fase 4 pasarán a la base de datos.</summary>
    public IReadOnlyCollection<RaceResult> History => history;

    public EventOutcome Handle(LiveEvent liveEvent)
    {
        var key = $"{liveEvent.Provider}:{liveEvent.EventId}";
        if (processedEvents.TryGet(key, out _))
        {
            return EventOutcome.Duplicate;
        }
        processedEvents.Set(key, true);

        if (liveEvent.Type == LiveEventType.Leave)
        {
            return Disconnect(liveEvent.UserId);
        }

        // Cualquier interacción da un coche: el aviso de entrada puede haberse perdido.
        var player = Recognize(liveEvent);
        var hasCar = EnsureCar(player);
        return liveEvent.Type switch
        {
            LiveEventType.Gift => ReceiveGift(player, liveEvent),
            LiveEventType.Follow or LiveEventType.Comment => Announce(liveEvent.Type, player),
            _ => hasCar ? EventOutcome.Accepted : EventOutcome.RaceFull,
        };
    }

    /// <summary>Inicia la carrera en espera o, tras un podio, la siguiente.</summary>
    public void StartRace()
    {
        if (Race.Status is RaceStatus.Finished)
        {
            PrepareNextRace();
        }
        Race.Start();
    }

    public void FinishRace()
    {
        Race.Finish();
        Archive();
    }

    /// <summary>Descarta la carrera actual y a los espectadores. Los resultados anteriores se conservan.</summary>
    public void Reset()
    {
        Race.Cancel();
        players.Clear();
        feed.Clear();
        Race = CreateRace(Race.Number + 1);
    }

    /// <summary>Avanza un paso de <see cref="Race.StepSeconds"/>.</summary>
    public void Step()
    {
        steps++;
        var wasRunning = Race.Status == RaceStatus.Running;
        Race.Step();
        if (wasRunning && Race.Status == RaceStatus.Finished)
        {
            Archive();
        }
        if (Race.Status == RaceStatus.Finished && Race.PhaseIsOver)
        {
            PrepareNextRace();
        }
        if (rules.AutoStart && Race.Status == RaceStatus.Waiting && Race.Ranking.Count > 0)
        {
            Race.Start();
        }
    }

    private Player Recognize(LiveEvent liveEvent)
    {
        if (!players.TryGetValue(liveEvent.UserId, out var player))
        {
            var color = Palette[playersCreated++ % Palette.Length];
            player = new Player(liveEvent.UserId, liveEvent.Username, color);
            players.Add(player.Id, player);
        }
        player.Username = liveEvent.Username;
        player.IsConnected = true;
        player.LastSeen = ++activity;
        ForgetOldestViewer();
        return player;
    }

    private void ForgetOldestViewer()
    {
        if (players.Count <= rules.MaxViewers)
        {
            return;
        }
        var oldest = players.Values.Where(p => Race.Find(p.Id) is null).MinBy(p => p.LastSeen);
        if (oldest is not null)
        {
            players.Remove(oldest.Id);
        }
    }

    private bool EnsureCar(Player player)
    {
        if (Race.Find(player.Id) is not null)
        {
            return true;
        }
        if (Race.AcceptsRacers && !Race.IsFull)
        {
            Race.Join(player);
            Announce(LiveEventType.Join, player);
            return true;
        }
        // Con el podio en pantalla no hay carrera a la que entrar: tendrá coche en la siguiente.
        return !Race.AcceptsRacers;
    }

    private EventOutcome Disconnect(string userId)
    {
        if (!players.TryGetValue(userId, out var player))
        {
            return EventOutcome.Ignored;
        }
        // Su coche sigue en carrera: al volver lo recupera donde esté.
        player.IsConnected = false;
        return EventOutcome.Accepted;
    }

    private EventOutcome ReceiveGift(Player player, LiveEvent liveEvent)
    {
        var gift = liveEvent.Gift ?? throw new ArgumentException("Falta el regalo.", nameof(liveEvent));
        var units = NewUnits(liveEvent, gift);
        if (units <= 0)
        {
            return EventOutcome.Duplicate;
        }
        var seconds = rules.BoostSecondsFor(gift, units);
        if (Race.AcceptsRacers && Race.Find(player.Id) is { } racer)
        {
            racer.AddBoost(seconds, rules);
        }
        else
        {
            player.SavedBoostSeconds = Math.Min(rules.MaxBoostSeconds, player.SavedBoostSeconds + seconds);
        }
        return Announce(LiveEventType.Gift, player, gift, StreakKey(liveEvent, gift));
    }

    /// <summary>Cada aviso de una racha trae el total: solo cuentan las unidades aún no vistas.</summary>
    private int NewUnits(LiveEvent liveEvent, Gift gift)
    {
        if (StreakKey(liveEvent, gift) is not { } key)
        {
            return gift.Count;
        }
        streakUnits.TryGet(key, out var seen);
        streakUnits.Set(key, Math.Max(seen, gift.Count));
        return gift.Count - seen;
    }

    private static string? StreakKey(LiveEvent liveEvent, Gift gift) => gift.StreakId is null
        ? null
        : $"{liveEvent.Provider}:{liveEvent.UserId}:{gift.Id}:{gift.StreakId}";

    private EventOutcome Announce(LiveEventType type, Player player, Gift? gift = null, string? streak = null)
    {
        var previous = streak is null ? -1 : feed.FindIndex(e => e.Streak == streak);
        var id = previous < 0 ? ++feedEntries : feed[previous].Id;
        if (previous >= 0)
        {
            feed.RemoveAt(previous);
        }
        feed.Add(new FeedEntry(id, type, player.Username, gift?.Name, gift?.Count ?? 0, streak));
        if (feed.Count > FeedSize)
        {
            feed.RemoveAt(0);
        }
        return EventOutcome.Accepted;
    }

    /// <summary>Parten los espectadores conectados con actividad más reciente, hasta llenar la parrilla.</summary>
    private void PrepareNextRace()
    {
        Race = CreateRace(Race.Number + 1);
        var grid = players.Values
            .Where(p => p.IsConnected)
            .OrderByDescending(p => p.LastSeen)
            .Take(rules.MaxRacers);
        foreach (var player in grid)
        {
            Race.Join(player);
        }
    }

    private void Archive()
    {
        history.Enqueue(Race.Result!);
        if (history.Count > HistorySize)
        {
            history.Dequeue();
        }
    }

    private Race CreateRace(int number) => new(Guid.NewGuid(), number, rules, track);
}

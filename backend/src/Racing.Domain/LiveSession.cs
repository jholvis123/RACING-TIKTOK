using Racing.Domain.Arcade;

namespace Racing.Domain;

/// <summary>Suceso apto para mostrarse en pantalla. No incluye el texto de los comentarios.</summary>
/// <param name="Streak">Identifica la racha; sus avisos comparten una sola entrada con el total.</param>
public sealed record FeedEntry(
    long Id,
    LiveEventType Type,
    string Username,
    string? GiftName,
    int GiftCount,
    string? Streak = null,
    GiftTier Tier = GiftTier.Normal);

/// <param name="Events">Del más antiguo al más reciente.</param>
public sealed record SessionPast(int LastRaceNumber, IReadOnlyList<LiveEvent> Events);

/// <summary>
/// Un LIVE: sus espectadores y sus carreras, una tras otra. Las sesiones no comparten estado.
/// No es segura entre hilos; quien la aloja debe sincronizar el acceso.
/// </summary>
public sealed class LiveSession
{
    private const int FeedSize = 8;
    private const int MaxCars = 200;

    /// <summary>Sucesos recordados para no procesarlos dos veces.</summary>
    public const int RememberedEvents = 20_000;

    /// <summary>Sin amarillos ni dorados: ese aspecto se gana con un regalo legendario.</summary>
    private static readonly string[] Palette =
    [
        "#ff2d55", "#0a84ff", "#ff7ac8", "#30d158", "#bf5af2", "#ff5a1f", "#64d2ff", "#f2f2f7",
    ];

    private const int MaxMoments = 100;
    private readonly IReadOnlyList<Circuit> circuits;
    private readonly List<Moment> moments = [];
    private RaceRules rules;
    private RaceRules pendingRules;
    private PlayerId? leader;
    private double leaderSince;
    private double crashToldAt = -60;
    private bool sprintTold;
    private bool meteorsTold;
    private RaceStatus toldStatus;
    private readonly Dictionary<PlayerId, Player> players = [];
    private readonly RecentKeys<bool> processedEvents = new(RememberedEvents);
    private readonly RecentKeys<int> streakUnits = new(RememberedEvents);
    private readonly List<FeedEntry> feed = [];
    private readonly SpotlightQueue spotlights = new();

    /// <summary>Aparte: llegan a cientos y harían olvidar los regalos ya procesados.</summary>
    private readonly RecentKeys<bool> processedLikes = new(RememberedEvents);
    private double crowdBoostSeconds;
    private long activity;
    private long feedEntries;
    private long steps;
    private int playersCreated;

    /// <param name="past">Lo ocurrido antes de reiniciar el servidor, si lo hubo.</param>
    public LiveSession(string id, RaceRules rules, SpeedProfile track, SessionPast? past = null)
        : this(id, rules, [new Circuit("clasico", "Circuito clásico", track.Length, track)], past)
    {
    }

    /// <param name="circuits">Se corren por turnos.</param>
    public LiveSession(string id, RaceRules rules, IReadOnlyList<Circuit> circuits, SessionPast? past = null)
    {
        CrowdLikeGoal = rules.MinCrowdLikeGoal;
        Id = id;
        this.rules = pendingRules = rules;
        this.circuits = circuits;
        foreach (var liveEvent in past?.Events ?? [])
        {
            processedEvents.Set(EventKey(liveEvent), true);
            if (liveEvent.Gift is { } gift)
            {
                NewUnits(liveEvent, gift);
            }
        }
        Race = CreateRace((past?.LastRaceNumber ?? 0) + 1);
    }

    public string Id { get; }

    /// <summary>Órdenes y regalos admitidos. Vale al momento; las duraciones, desde la siguiente carrera.</summary>
    public GameSettings Settings { get; private set; } = new();

    /// <summary>Circuito fijo, o nulo para recorrerlos por turnos.</summary>
    public string? FixedCircuit { get; set; }
    public Race Race { get; private set; }

    /// <summary>Tiempo de juego transcurrido; nunca retrocede.</summary>
    public double ElapsedSeconds => steps * Race.StepSeconds;

    /// <summary>Del más antiguo al más reciente.</summary>
    public IReadOnlyCollection<FeedEntry> Feed => feed;

    /// <summary>Likes del público hacia el próximo impulso para todos.</summary>
    public int CrowdLikes { get; private set; }

    /// <summary>Meta actual. No cambia a mitad de camino: se fija en la salida y al alcanzarla.</summary>
    public int CrowdLikeGoal { get; private set; }

    /// <summary>El público acaba de alcanzar la meta y todos los coches tienen impulso.</summary>
    public bool IsCrowdBoosting => Race.Status == RaceStatus.Running && crowdBoostSeconds > 0;

    public Spotlight? Spotlight => Race.AcceptsRacers ? spotlights.Current : null;

    public EventOutcome Handle(LiveEvent liveEvent)
    {
        var key = EventKey(liveEvent);
        var processed = liveEvent.Type == LiveEventType.Like ? processedLikes : processedEvents;
        if (processed.TryGet(key, out _))
        {
            return EventOutcome.Duplicate;
        }
        processed.Set(key, true);

        if (liveEvent.Type == LiveEventType.Leave)
        {
            return Disconnect(liveEvent);
        }

        // Cualquier interacción da un coche: el aviso de entrada puede haberse perdido.
        var player = Recognize(liveEvent);
        var hasCar = EnsureCar(player);
        return liveEvent.Type switch
        {
            LiveEventType.Gift => ReceiveGift(player, liveEvent),
            LiveEventType.Like => ReceiveLikes(player, liveEvent.Likes),
            LiveEventType.Comment => ReceiveComment(player, liveEvent.Comment),
            LiveEventType.Follow => Announce(liveEvent.Type, player),
            _ => hasCar ? EventOutcome.Accepted : EventOutcome.RaceFull,
        };
    }

    /// <summary>
    /// Ajusta los coches al número de espectadores que acaba de comunicar el proveedor. TikTok no
    /// dice quién se va, pero sí cuántos quedan: los que sobran son, con toda probabilidad, los de
    /// quienes llevan más tiempo callados. Quien ha regalado es el último en salir.
    /// </summary>
    public void ReportViewers(int viewers)
    {
        if (!Race.AcceptsRacers)
        {
            return;
        }
        var counted = Race.Ranking
            .Where(r => ElapsedSeconds - r.Player.ArrivedSeconds >= rules.ArrivalGraceSeconds)
            .ToList();
        var absent = counted
            .OrderBy(r => r.Diamonds > 0)
            .ThenBy(r => r.Player.LastSeen)
            .Take(Math.Max(0, counted.Count - viewers));
        foreach (var racer in absent)
        {
            racer.Player.IsConnected = false;
            Race.Retire(racer.Player.Id);
        }
        // Con menos público la meta baja; nunca sube a mitad de camino.
        CrowdLikeGoal = Math.Min(CrowdLikeGoal, CrowdGoalNow);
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

    public void FinishRace() => Race.Finish();

    public void Configure(GameSettings settings)
    {
        Settings = settings;
        pendingRules = pendingRules with
        {
            CountdownSeconds = settings.CountdownSeconds,
            RaceSeconds = settings.RoundSeconds,
            ResultsSeconds = settings.ResultsSeconds,
            AutoStart = settings.AutoStart,
            // En la pista no caben más coches, aunque los otros juegos admitan más gente.
            MaxRacers = Math.Min(MaxCars, settings.MaxPlayers),
            InactiveSeconds = settings.InactiveSeconds,
            BigGiftDiamonds = settings.BigGiftDiamonds,
            LegendaryGiftDiamonds = settings.LegendaryGiftDiamonds,
        };
        if (Race.Status == RaceStatus.Waiting && Race.Ranking.Count == 0)
        {
            Race = CreateRace(Race.Number);
        }
    }

    /// <summary>Lo ocurrido desde la última consulta que merece contarse.</summary>
    public IReadOnlyList<Moment> TakeMoments()
    {
        Moment[] taken = [.. moments];
        moments.Clear();
        return taken;
    }

    /// <summary>Descarta la carrera actual y a los espectadores.</summary>
    public void Reset()
    {
        Race.Cancel();
        players.Clear();
        feed.Clear();
        spotlights.Clear();
        CrowdLikes = 0;
        crowdBoostSeconds = 0;
        Race = CreateRace(Race.Number + 1);
    }

    /// <summary>Avanza un paso de <see cref="Race.StepSeconds"/>.</summary>
    public void Step()
    {
        steps++;
        Race.Step();
        BoostCrowdAtGoal();
        NoticeMoments();
        if (Race.AcceptsRacers)
        {
            spotlights.Step(Race.StepSeconds, id => Race.Find(id) is not null);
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

    private EventOutcome ReceiveComment(Player player, string? comment)
    {
        if (CommandParser.Parse(GameKind.Racing, comment) is not { } command)
        {
            return Announce(LiveEventType.Comment, player);
        }
        if (command == GameCommand.Join)
        {
            return EventOutcome.Accepted;
        }
        if (!Settings.CommandsEnabled || Settings.DisabledCommands.Contains(command)
            || Race.Status != RaceStatus.Running
            || Race.Find(player.Id) is not { } racer
            || !racer.IsReady(command, ElapsedSeconds)
            || !racer.Obey(command, rules))
        {
            return EventOutcome.Ignored;
        }
        var cooldown = Settings.Cooldowns.TryGetValue(command, out var own) ? own : command switch
        {
            GameCommand.Turbo => 12,
            GameCommand.Shield => 14,
            GameCommand.Jump => 3,
            GameCommand.Repair => 8,
            _ => 1,
        };
        racer.Wait(command, ElapsedSeconds, Settings.CommandIntervalSeconds, cooldown);
        if (command == GameCommand.Turbo && racer.Position <= 5)
        {
            Tell(new Moment(MomentKind.Ability, MomentPriority.Highlight, player.Username, Amount: racer.Position, Detail: "turbo"));
        }
        return EventOutcome.Accepted;
    }

    /// <summary>Compara la carrera con lo último contado: líder nuevo, golpes, recta final y ganador.</summary>
    private void NoticeMoments()
    {
        if (toldStatus != Race.Status)
        {
            toldStatus = Race.Status;
            var racers = Race.Ranking.Count;
            if (Race.Status == RaceStatus.Countdown)
            {
                Tell(new Moment(MomentKind.RoundSoon, MomentPriority.Highlight, Amount: racers, Detail: Race.CircuitName));
            }
            else if (Race.Status == RaceStatus.Running)
            {
                (leader, sprintTold, meteorsTold, crashToldAt) = (null, false, false, ElapsedSeconds);
                Tell(new Moment(MomentKind.RoundStarted, MomentPriority.Highlight, Amount: racers));
            }
            else if (Race.Result?.Standings.Count > 0)
            {
                var standings = Race.Result.Standings;
                Tell(new Moment(MomentKind.Winner, MomentPriority.RoundEnd, standings[0].Username, standings.Count > 1 ? standings[1].Username : null));
            }
        }
        if (Race.Status != RaceStatus.Running || Race.Ranking.Count == 0)
        {
            return;
        }
        var first = Race.Ranking[0];
        if (leader != first.Player.Id && ElapsedSeconds - leaderSince > 6)
        {
            if (leader is not null)
            {
                Tell(new Moment(MomentKind.LeaderChanged, MomentPriority.Highlight, first.Player.Username,
                    Race.Ranking.Count > 1 ? Race.Ranking[1].Player.Username : null));
            }
            (leader, leaderSince) = (first.Player.Id, ElapsedSeconds);
        }
        if (Race.IsFinalSprint && !sprintTold)
        {
            sprintTold = true;
            Tell(new Moment(MomentKind.FinalSprint, MomentPriority.RoundEnd, first.Player.Username));
        }
        if (Race.MeteorsComing && !meteorsTold)
        {
            Tell(new Moment(MomentKind.HazardSoon, MomentPriority.Highlight, Detail: "meteoritos"));
        }
        meteorsTold = Race.MeteorsComing;
        if (ElapsedSeconds - crashToldAt > 12 && Race.Crashes.MinBy(r => r.Position) is { Position: <= 6 } crashed)
        {
            crashToldAt = ElapsedSeconds;
            Tell(new Moment(MomentKind.Crash, MomentPriority.Highlight, crashed.Player.Username, Amount: crashed.Position));
        }
    }

    private void Tell(Moment moment)
    {
        moments.Add(moment);
        if (moments.Count > MaxMoments)
        {
            moments.RemoveAt(0);
        }
    }

    private Player Recognize(LiveEvent liveEvent)
    {
        if (!players.TryGetValue(liveEvent.PlayerId, out var player))
        {
            var color = Palette[playersCreated++ % Palette.Length];
            player = new Player(liveEvent.PlayerId, liveEvent.Username, color);
            players.Add(player.Id, player);
            player.ArrivedSeconds = ElapsedSeconds;
        }
        if (liveEvent.Timestamp >= player.LastEventAt)
        {
            player.Username = liveEvent.Username;
            if (!player.IsConnected)
            {
                player.ArrivedSeconds = ElapsedSeconds;
            }
            player.IsConnected = true;
            player.LastEventAt = liveEvent.Timestamp;
        }
        player.LastSeen = ++activity;
        player.LastSeenSeconds = ElapsedSeconds;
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
            Tell(new Moment(MomentKind.Welcome, MomentPriority.Chatter, player.Username));
            return true;
        }
        // Con el podio en pantalla no hay carrera a la que entrar: tendrá coche en la siguiente.
        return !Race.AcceptsRacers;
    }

    private EventOutcome Disconnect(LiveEvent liveEvent)
    {
        // Un aviso de salida atrasado no echa a quien ya ha vuelto.
        if (!players.TryGetValue(liveEvent.PlayerId, out var player) || liveEvent.Timestamp < player.LastEventAt)
        {
            return EventOutcome.Ignored;
        }
        // Al volver recupera su coche como lo dejó.
        player.IsConnected = false;
        Race.Retire(player.Id);
        player.LastEventAt = liveEvent.Timestamp;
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
        if (Settings.GiftsEnabled)
        {
            GiveBoost(player, rules.BoostSecondsFor(gift, units), isGift: true);
        }
        // En una racha, cada categoría se celebra una sola vez: cuando el total la alcanza.
        var tier = rules.TierOf(gift, gift.Count);
        var isNewTier = tier > rules.TierOf(gift, gift.Count - units);
        if (isNewTier)
        {
            spotlights.Add(new Spotlight(player.Id, tier), rules.SpotlightSecondsFor(tier));
            Tell(new Moment(MomentKind.BigGift, MomentPriority.BigGift, player.Username, gift.Name, gift.Count));
        }
        Credit(player, (long)gift.Diamonds * units, isNewTier && tier == GiftTier.Legendary);
        return Announce(LiveEventType.Gift, player, gift, StreakKey(liveEvent, gift), tier);
    }

    private EventOutcome ReceiveLikes(Player player, int likes)
    {
        CrowdLikes += likes;
        if (Race.AcceptsRacers && Race.Find(player.Id) is { } racer)
        {
            racer.AddMomentum(likes * rules.SpeedPerLike * SprintFactor, rules);
        }
        player.PendingLikes += likes;
        var boosts = player.PendingLikes / rules.LikesPerBoost;
        player.PendingLikes %= rules.LikesPerBoost;
        GiveBoost(player, boosts * rules.LikeBoostSeconds);
        return EventOutcome.Accepted;
    }

    /// <summary>Sin carrera en marcha, la meta espera a la salida.</summary>
    private void BoostCrowdAtGoal()
    {
        crowdBoostSeconds = Math.Max(0, crowdBoostSeconds - Race.StepSeconds);
        if (Race.Status == RaceStatus.Countdown)
        {
            CrowdLikeGoal = CrowdGoalNow;
        }
        if (Race.Status != RaceStatus.Running || CrowdLikes < CrowdLikeGoal)
        {
            return;
        }
        CrowdLikes %= CrowdLikeGoal;
        CrowdLikeGoal = CrowdGoalNow;
        crowdBoostSeconds = rules.CrowdBoostSeconds;
        foreach (var racer in Race.Ranking)
        {
            racer.AddBoost(rules.CrowdBoostSeconds, rules);
        }
    }

    private int CrowdGoalNow =>
        Math.Max(rules.MinCrowdLikeGoal, Race.Ranking.Count * rules.CrowdLikesPerRacer);

    private double SprintFactor => Race.IsFinalSprint ? rules.FinalSprintFactor : 1;

    private void GiveBoost(Player player, double seconds, bool isGift = false)
    {
        if (Race.AcceptsRacers && Race.Find(player.Id) is { } racer)
        {
            if (isGift)
            {
                racer.AddGiftBoost(seconds * SprintFactor, rules);
            }
            else
            {
                racer.AddBoost(seconds * SprintFactor, rules);
            }
        }
        else
        {
            player.SavedBoostSeconds = Math.Min(rules.MaxBoostSeconds, player.SavedBoostSeconds + seconds);
        }
    }

    private void Credit(Player player, long diamonds, bool gold)
    {
        if (Race.AcceptsRacers && Race.Find(player.Id) is { } racer)
        {
            racer.Diamonds += diamonds;
            racer.IsGold |= gold;
        }
        else
        {
            player.SavedDiamonds += diamonds;
            player.SavedGold |= gold;
        }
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

    private static string EventKey(LiveEvent liveEvent) => $"{liveEvent.Provider}:{liveEvent.EventId}";

    private static string? StreakKey(LiveEvent liveEvent, Gift gift) => gift.StreakId is null
        ? null
        : $"{liveEvent.Provider}:{liveEvent.UserId}:{gift.Id}:{gift.StreakId}";

    private EventOutcome Announce(
        LiveEventType type,
        Player player,
        Gift? gift = null,
        string? streak = null,
        GiftTier tier = GiftTier.Normal)
    {
        var previous = streak is null ? -1 : feed.FindIndex(e => e.Streak == streak);
        var id = previous < 0 ? ++feedEntries : feed[previous].Id;
        if (previous >= 0)
        {
            feed.RemoveAt(previous);
        }
        feed.Add(new FeedEntry(id, type, player.Username, gift?.Name, gift?.Count ?? 0, streak, tier));
        if (feed.Count > FeedSize)
        {
            feed.RemoveAt(0);
        }
        return EventOutcome.Accepted;
    }

    /// <summary>Parten los espectadores presentes con actividad más reciente, hasta llenar la parrilla.</summary>
    private void PrepareNextRace()
    {
        Race = CreateRace(Race.Number + 1);
        var grid = players.Values
            .Where(p => p.IsConnected && ElapsedSeconds - p.LastSeenSeconds < rules.InactiveSeconds)
            .OrderByDescending(p => p.LastSeen)
            .Take(rules.MaxRacers);
        foreach (var player in grid)
        {
            Race.Join(player);
        }
    }

    private Race CreateRace(int number)
    {
        rules = pendingRules;
        var circuit = circuits.FirstOrDefault(c => c.Id == FixedCircuit) ?? circuits[(number - 1) % circuits.Count];
        return new Race(Guid.NewGuid(), number, rules, circuit);
    }
}

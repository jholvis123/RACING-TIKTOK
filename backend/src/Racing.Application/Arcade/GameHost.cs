using Racing.Domain;
using Racing.Domain.Arcade;
using Racing.Domain.Arcade.Arena;
using Racing.Domain.Arcade.Zombies;

namespace Racing.Application.Arcade;

/// <summary>Votación abierta para elegir el siguiente juego.</summary>
public sealed record VoteDto(double RemainingSeconds, IReadOnlyList<VoteOptionDto> Options);

public sealed record VoteOptionDto(int Number, GameKind Game, int Votes);

/// <summary>Lo que se está emitiendo: qué juego, si está en pausa y si hay votación.</summary>
/// <param name="LunaRoom">El juego espera y se ve el cuarto de Luna a pantalla completa.</param>
public sealed record StageState(
    string SessionId, GameKind Game, bool Paused, VoteDto? Vote, LunaState Luna, string? LunaScreen, bool LunaRoom);

public sealed record RoundSummary(
    Guid Id, GameKind Game, int Number, DateTimeOffset StartedAt, DateTimeOffset FinishedAt, int Participants, bool? Won, string? Winner);

public sealed record RoundStandingRow(int Position, string Username, int Score, bool Survived);

/// <param name="Rounds">Partidas terminadas.</param>
public sealed record GameStats(GameKind Game, int Rounds, int Participants, int TeamWins);

public sealed record TopPlayer(string Username, int Rounds, int Wins);

/// <summary>Partida terminada que debe guardarse.</summary>
public sealed record RoundPlayed(
    string SessionId, DateTimeOffset At, Guid RoundId, GameKind Game, int Number, DateTimeOffset StartedAt, RoundResult Result)
    : JournalEntry(SessionId, At);

/// <summary>Ajustes de un juego cambiados desde el panel.</summary>
public sealed record SettingsChanged(string SessionId, DateTimeOffset At, GameKind Game, GameSettings Settings)
    : JournalEntry(SessionId, At);

/// <param name="LastNumbers">Última partida guardada de cada juego.</param>
public sealed record GamesPast(
    IReadOnlyDictionary<GameKind, GameSettings> Settings, IReadOnlyDictionary<GameKind, int> LastNumbers);

/// <summary>
/// Un LIVE con sus tres juegos. Solo uno está activo; los demás no avanzan ni reciben sucesos. Es la única
/// puerta del público, del panel y de Luna hacia el motor.
/// </summary>
public sealed class GameHost
{
    private const double MaxCatchUpSeconds = 10;
    private const double VoteSeconds = 25;
    private const double QuietSeconds = 28;

    private readonly Lock gate = new();
    private readonly RaceJournal journal;
    private readonly TimeProvider clock;
    private readonly ILunaLink luna;
    private readonly string? lunaScreen;
    private readonly Narrator narrator = new();
    private readonly Dictionary<GameKind, GameSettings> settings;
    private readonly Dictionary<GameKind, int> numbers = [];
    private readonly RecentEvents recent = new();
    private readonly long startMs;
    private IArcadeSession? arcade;
    private double pendingSeconds;
    private double seconds;
    private double lastEventAt;
    private (int Count, DateTimeOffset At)? viewers;
    private DateTimeOffset roundStartedAt;
    private (Guid Round, RoundStatus Status) noted;
    private Dictionary<PlayerId, GameKind>? votes;
    private double voteEnds;

    public GameHost(
        SessionHost racing,
        IReadOnlyDictionary<GameKind, GameSettings> defaults,
        RaceJournal journal,
        ILunaLink luna,
        string? lunaScreen,
        TimeProvider clock)
    {
        Racing = racing;
        this.journal = journal;
        this.luna = luna;
        this.lunaScreen = lunaScreen;
        this.clock = clock;
        settings = new Dictionary<GameKind, GameSettings>(defaults);
        startMs = clock.GetUtcNow().ToUnixTimeMilliseconds();
        racing.Configure(settings[GameKind.Racing]);
    }

    public string Id => Racing.Id;
    public SessionHost Racing { get; }
    public GameKind Game { get; private set; } = GameKind.Racing;
    public bool IsPaused { get; private set; }

    /// <summary>Se ve el cuarto de Luna. El juego espera tal como estaba, y todo el público habla con ella.</summary>
    public bool IsInLunaRoom { get; private set; }

    /// <summary>Luna puede pedir suministros cuando la partida se queda tranquila.</summary>
    public bool LunaEvents { get; set; } = true;

    /// <summary>Solo al arrancar.</summary>
    public void Restore(GamesPast past)
    {
        lock (gate)
        {
            foreach (var (game, number) in past.LastNumbers)
            {
                numbers[game] = number;
            }
            foreach (var (game, saved) in past.Settings)
            {
                if (saved.Problem() is null)
                {
                    settings[game] = saved;
                }
            }
            Racing.Configure(settings[GameKind.Racing]);
        }
    }

    public GameSettings SettingsOf(GameKind game)
    {
        lock (gate)
        {
            return settings[game];
        }
    }

    /// <exception cref="InvalidOperationException">Los ajustes no son válidos.</exception>
    public void Configure(GameKind game, GameSettings changed)
    {
        if (changed.Problem() is { } problem)
        {
            throw new InvalidOperationException(problem);
        }
        lock (gate)
        {
            settings[game] = changed;
            journal.Write(new SettingsChanged(Id, clock.GetUtcNow(), game, changed));
            if (game == GameKind.Racing)
            {
                Racing.Configure(changed);
            }
            else if (arcade?.Game == game)
            {
                arcade.Configure(changed);
            }
        }
    }

    public EventOutcome Handle(LiveEvent liveEvent)
    {
        lock (gate)
        {
            // Común a los tres juegos: reenviar un suceso tras cambiar de juego no lo repite.
            var units = recent.NewUnits(liveEvent);
            if (units == 0)
            {
                return EventOutcome.Duplicate;
            }
            if (IsInLunaRoom)
            {
                luna.Forward(liveEvent);
                return EventOutcome.Accepted;
            }
            ShareWithLuna(liveEvent);
            if (votes is not null && TryVote(liveEvent))
            {
                return EventOutcome.Accepted;
            }
            return arcade is null ? Racing.Handle(liveEvent) : arcade.Handle(liveEvent, units);
        }
    }

    public void SetViewers(int count)
    {
        lock (gate)
        {
            viewers = (count, clock.GetUtcNow());
            luna.SetViewers(count);
            if (arcade is null)
            {
                Racing.SetViewers(count);
            }
            else
            {
                arcade.ReportViewers(count);
            }
        }
    }

    /// <summary>Cambia de juego. La partida en marcha se descarta; el público conserva su sitio.</summary>
    public void Select(GameKind game)
    {
        lock (gate)
        {
            LeaveLunaRoom();
            Change(game);
        }
    }

    /// <summary>Deja la partida esperando y enseña el cuarto de Luna.</summary>
    /// <exception cref="InvalidOperationException">Luna no está.</exception>
    public void ShowLunaRoom()
    {
        lock (gate)
        {
            if (lunaScreen is null || luna.State != LunaState.Connected)
            {
                throw new InvalidOperationException("Luna no está conectada.");
            }
            IsInLunaRoom = true;
            votes = null;
            narrator.Clear();
            luna.Accompany(null);
        }
    }

    /// <summary>La partida sigue donde se quedó.</summary>
    private void LeaveLunaRoom()
    {
        if (IsInLunaRoom)
        {
            IsInLunaRoom = false;
            luna.Accompany(Game);
        }
    }

    public void SetPaused(bool paused)
    {
        lock (gate)
        {
            LeaveLunaRoom();
            IsPaused = paused;
        }
    }

    /// <exception cref="InvalidOperationException">El estado de la partida no lo permite.</exception>
    public void Start()
    {
        lock (gate)
        {
            LeaveLunaRoom();
            IsPaused = false;
            if (arcade is null)
            {
                Racing.Command(s => s.StartRace());
                return;
            }
            arcade.Start();
        }
    }

    public void Finish()
    {
        lock (gate)
        {
            if (arcade is null)
            {
                Racing.Command(s => s.FinishRace());
                return;
            }
            arcade.Finish();
            NoteRound();
        }
    }

    public void Restart()
    {
        lock (gate)
        {
            LeaveLunaRoom();
            IsPaused = false;
            narrator.Clear();
            if (arcade is null)
            {
                Racing.Command(s => s.Reset());
                BringAudience();
                return;
            }
            arcade.Restart();
        }
    }

    /// <summary>Empieza de cero, también sin público: solo para ensayar.</summary>
    public void Clear()
    {
        lock (gate)
        {
            recent.ForgetAudience();
            if (arcade is null)
            {
                Racing.Command(s => s.Reset());
                return;
            }
            numbers[Game] = arcade.Number;
            arcade = Create(Game);
        }
    }

    public bool Trigger(SpecialEvent special)
    {
        lock (gate)
        {
            return arcade?.Trigger(special) ?? false;
        }
    }

    /// <summary>El público elige el siguiente juego escribiendo su número.</summary>
    public void OpenVote()
    {
        lock (gate)
        {
            if (votes is not null)
            {
                throw new InvalidOperationException("Ya hay una votación abierta.");
            }
            LeaveLunaRoom();
            votes = [];
            voteEnds = seconds + VoteSeconds;
            luna.Narrate(new Narration(
                "¿Qué jugamos ahora? Escribe uno para carreras, dos para zombis o tres para la isla.", [], 2, false, 10));
        }
    }

    /// <returns>Segundos descartados por acumular demasiado retraso; normalmente 0.</returns>
    public double Advance(TimeSpan elapsed)
    {
        lock (gate)
        {
            seconds += elapsed.TotalSeconds;
            Grant(luna.TakeWish());
            CloseVote();
            if (IsPaused || IsInLunaRoom)
            {
                return 0;
            }
            var dropped = 0.0;
            if (arcade is null)
            {
                dropped = Racing.Advance(elapsed);
                narrator.Observe(GameKind.Racing, Racing.TakeMoments(), seconds);
            }
            else
            {
                pendingSeconds += elapsed.TotalSeconds;
                dropped = Math.Max(0, pendingSeconds - MaxCatchUpSeconds);
                pendingSeconds -= dropped;
                while (pendingSeconds >= Race.StepSeconds)
                {
                    pendingSeconds -= Race.StepSeconds;
                    arcade.Step();
                    NoteRound();
                }
                var moments = arcade.TakeMoments();
                if (moments.Any(m => m.Priority <= MomentPriority.Highlight))
                {
                    lastEventAt = seconds;
                }
                narrator.Observe(Game, moments, seconds);
                HelpWhenQuiet();
            }
            if (narrator.Next(Game, seconds) is { } narration)
            {
                luna.Narrate(narration);
            }
            return dropped;
        }
    }

    public StageState Stage()
    {
        lock (gate)
        {
            return new StageState(Id, Game, IsPaused, CurrentVote(), luna.State, lunaScreen, IsInLunaRoom);
        }
    }

    /// <returns>Nulo mientras se corre: las carreras tienen su propio estado.</returns>
    public ArcadeSnapshot? Snapshot()
    {
        lock (gate)
        {
            return arcade?.ToSnapshot(startMs, RecentViewers());
        }
    }

    /// <summary>Resumen para el panel.</summary>
    public (string Status, int Participants, double RemainingSeconds, int? Viewers) Describe()
    {
        lock (gate)
        {
            if (arcade is not null)
            {
                return ($"{arcade.Status}", arcade.HumanCount, arcade.RemainingSeconds, RecentViewers());
            }
            var race = Racing.Snapshot();
            return ($"{race.Status}", race.Racers.Count, race.RemainingSeconds, race.Viewers);
        }
    }

    /// <summary>Lo pide quien presenta, por voz.</summary>
    private void Grant(LunaWish? wish)
    {
        if (wish is { Game: { } game })
        {
            LeaveLunaRoom();
            IsPaused = false;
            Change(game);
        }
        else if (wish is not null && !IsInLunaRoom && lunaScreen is not null && luna.State == LunaState.Connected)
        {
            ShowLunaRoom();
        }
    }

    private void Change(GameKind game)
    {
        if (game == Game)
        {
            return;
        }
        narrator.Clear();
        votes = null;
        pendingSeconds = 0;
        IsPaused = false;
        if (arcade is null)
        {
            Racing.Command(s => s.Reset());
        }
        else
        {
            numbers[Game] = arcade.Number;
        }
        Game = game;
        arcade = Create(game);
        BringAudience();
        luna.Accompany(game);
        luna.Narrate(new Narration(
            game switch
            {
                GameKind.Racing => "¡Cambiamos de juego! ¡Vamos a las carreras!",
                GameKind.Zombies => "¡Cambiamos de juego! Esta noche los zombis tomaron el pueblo.",
                _ => "¡Cambiamos de juego! Nos vamos a la isla, y solo quedará una persona en pie.",
            },
            [], 2, false, 10));
    }

    private IArcadeSession? Create(GameKind game)
    {
        var number = numbers.GetValueOrDefault(game) + 1;
        return game switch
        {
            GameKind.Zombies => new ZombieSession(settings[game], number),
            GameKind.Arena => new ArenaSession(settings[game], number),
            _ => null,
        };
    }

    /// <summary>Quien estaba jugando sigue dentro sin tener que escribir otra vez.</summary>
    private void BringAudience()
    {
        foreach (var known in recent.Audience(clock.GetUtcNow().AddSeconds(-settings[Game].InactiveSeconds)))
        {
            if (arcade is null)
            {
                Racing.Handle(known with { EventId = $"{Guid.NewGuid():N}" });
            }
            else
            {
                arcade.Handle(known, 1);
            }
        }
    }

    /// <summary>
    /// Luna conversa con el público, pero las órdenes son del juego. Los regalos grandes ya los celebra la
    /// narración.
    /// </summary>
    private void ShareWithLuna(LiveEvent liveEvent)
    {
        var isOrder = liveEvent.Type == LiveEventType.Comment
            && (string.IsNullOrWhiteSpace(liveEvent.Comment)
                || CommandParser.Parse(Game, liveEvent.Comment) is not null
                || (votes is not null && VoteOf(liveEvent.Comment) is not null));
        var isBigGift = liveEvent.Gift is { } gift
            && settings[Game].TierOf((long)gift.Diamonds * gift.Count) != GiftTier.Normal;
        if (!isOrder && !isBigGift)
        {
            luna.Forward(liveEvent);
        }
    }

    private bool TryVote(LiveEvent liveEvent)
    {
        if (liveEvent.Type != LiveEventType.Comment || VoteOf(liveEvent.Comment) is not { } choice)
        {
            return false;
        }
        votes![liveEvent.PlayerId] = choice; // Se puede cambiar de opinión; cuenta el último.
        return true;
    }

    private static GameKind? VoteOf(string? comment) => comment?.Trim() switch
    {
        "1" => GameKind.Racing,
        "2" => GameKind.Zombies,
        "3" => GameKind.Arena,
        _ => null,
    };

    private VoteDto? CurrentVote() => votes is null
        ? null
        : new VoteDto(
            Math.Round(Math.Max(0, voteEnds - seconds), 1),
            [.. Enum.GetValues<GameKind>().Select((game, i) => new VoteOptionDto(i + 1, game, votes.Values.Count(v => v == game)))]);

    private void CloseVote()
    {
        if (votes is null || seconds < voteEnds)
        {
            return;
        }
        // En caso de empate sigue el juego actual si está entre los más votados.
        var winner = votes.Values
            .GroupBy(v => v)
            .OrderByDescending(g => g.Count())
            .ThenByDescending(g => g.Key == Game)
            .Select(g => (GameKind?)g.Key)
            .FirstOrDefault();
        votes = null;
        if (winner is null || winner == Game)
        {
            luna.Narrate(new Narration("¡El público ha hablado: seguimos con este juego!", [], 2, false, 8));
            return;
        }
        Change(winner.Value);
    }

    /// <summary>La única iniciativa de Luna sobre el juego: pedir suministros. El motor decide qué y dónde caen.</summary>
    private void HelpWhenQuiet()
    {
        if (!LunaEvents || arcade?.Status != RoundStatus.Running || seconds - lastEventAt < QuietSeconds)
        {
            return;
        }
        lastEventAt = seconds;
        arcade.Trigger(SpecialEvent.Supplies);
    }

    private void NoteRound()
    {
        if (arcade is null || noted == (arcade.RoundId, arcade.Status))
        {
            return;
        }
        noted = (arcade.RoundId, arcade.Status);
        lastEventAt = seconds;
        var now = clock.GetUtcNow();
        if (arcade.Status == RoundStatus.Running)
        {
            roundStartedAt = now;
        }
        else if (arcade.Result is { Standings.Count: > 0 } result)
        {
            journal.Write(new RoundPlayed(Id, now, arcade.RoundId, Game, arcade.Number, roundStartedAt, result));
        }
    }

    private int? RecentViewers() =>
        viewers is { } last && clock.GetUtcNow() - last.At < TimeSpan.FromMinutes(2) ? last.Count : null;
}

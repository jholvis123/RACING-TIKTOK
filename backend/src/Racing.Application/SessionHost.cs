using Racing.Domain;
using Racing.Domain.Arcade;

namespace Racing.Application;

/// <summary>
/// Aloja una sesión y serializa el acceso: los sucesos y el reloj llegan de hilos distintos.
/// Anota en el diario lo que debe guardarse.
/// </summary>
public sealed class SessionHost
{
    /// <summary>Tras un bloqueo mayor se descarta el exceso en vez de avanzar de golpe.</summary>
    private const double MaxCatchUpSeconds = 10;

    /// <summary>Un dato más viejo es de una conexión perdida: mejor no mostrarlo.</summary>
    private static readonly TimeSpan ViewersValidity = TimeSpan.FromMinutes(2);

    private readonly Lock gate = new();
    private readonly RaceRules rules;
    private readonly IReadOnlyList<Circuit> circuits;
    private readonly RaceJournal journal;
    private readonly TimeProvider clock;
    private readonly long startMs;
    private readonly NoticeBoard notices = new();
    private LiveSession session;
    private double pendingSeconds;
    private (int Count, DateTimeOffset At)? viewers;

    /// <summary>Última carrera anotada y su estado en ese momento.</summary>
    private (Race Race, RaceStatus Status)? recorded;
    private DateTimeOffset? startedAt;
    private DateTimeOffset? finishedAt;

    internal SessionHost(string id, RaceRules rules, IReadOnlyList<Circuit> circuits, RaceJournal journal, TimeProvider clock)
    {
        this.rules = rules;
        this.circuits = circuits;
        this.journal = journal;
        this.clock = clock;
        session = new LiveSession(id, rules, circuits);
        startMs = clock.GetUtcNow().ToUnixTimeMilliseconds();
    }

    public string Id => session.Id;

    /// <summary>Retoma el pasado guardado. Solo al arrancar, antes de recibir sucesos.</summary>
    public void Restore(SessionPast past)
    {
        lock (gate)
        {
            session = new LiveSession(Id, rules, circuits, past);
        }
    }

    public EventOutcome Handle(LiveEvent liveEvent)
    {
        lock (gate)
        {
            var hadCar = session.Race.Find(liveEvent.PlayerId) is not null;
            var outcome = session.Handle(liveEvent);
            RecordRace(session.Race);
            NotifyPlayer(liveEvent, outcome, hadCar);
            // Ni los likes, que son demasiados, ni los avisos de que alguien con coche sigue ahí.
            var isRoutine = liveEvent.Type == LiveEventType.Like || (liveEvent.Type == LiveEventType.Join && hadCar);
            if (!isRoutine
                && (outcome is EventOutcome.Accepted or EventOutcome.RaceFull))
            {
                var raceId = recorded?.Race == session.Race ? session.Race.Id : (Guid?)null;
                journal.Write(new EventProcessed(Id, clock.GetUtcNow(), raceId, liveEvent));
            }
            return outcome;
        }
    }

    /// <exception cref="InvalidOperationException">El estado de la carrera no permite la orden.</exception>
    public void Command(Action<LiveSession> command)
    {
        lock (gate)
        {
            var before = session.Race;
            command(session);
            RecordRace(before);
            RecordRace(session.Race);
        }
    }

    public void Configure(GameSettings settings)
    {
        lock (gate)
        {
            session.Configure(settings);
        }
    }

    public string? FixedCircuit
    {
        get
        {
            lock (gate)
            {
                return session.FixedCircuit;
            }
        }

        set
        {
            lock (gate)
            {
                session.FixedCircuit = value;
            }
        }
    }

    public IReadOnlyList<Moment> TakeMoments()
    {
        lock (gate)
        {
            return session.TakeMoments();
        }
    }

    /// <returns>Segundos descartados por acumular demasiado retraso; normalmente 0.</returns>
    public double Advance(TimeSpan elapsed)
    {
        lock (gate)
        {
            pendingSeconds += elapsed.TotalSeconds;
            var dropped = Math.Max(0, pendingSeconds - MaxCatchUpSeconds);
            pendingSeconds -= dropped;
            while (pendingSeconds >= Race.StepSeconds)
            {
                pendingSeconds -= Race.StepSeconds;
                var before = session.Race;
                session.Step();
                RecordRace(before);
                RecordRace(session.Race);
            }
            return dropped;
        }
    }

    /// <summary>Espectadores que hay ahora en el LIVE, tengan coche o no.</summary>
    public void SetViewers(int count)
    {
        lock (gate)
        {
            viewers = (count, clock.GetUtcNow());
            session.ReportViewers(count);
        }
    }

    public RaceSnapshot Snapshot()
    {
        lock (gate)
        {
            return session.ToSnapshot(startMs, rules) with { Viewers = RecentViewers() };
        }
    }

    /// <summary>Avisos desde la última consulta, en orden.</summary>
    public IReadOnlyList<RaceNotice> TakeNotices()
    {
        lock (gate)
        {
            return notices.Take(session.Race);
        }
    }

    public bool IsCurrent(Guid raceId)
    {
        lock (gate)
        {
            return session.Race.Id == raceId;
        }
    }

    public RaceSummary Describe()
    {
        lock (gate)
        {
            var race = session.Race;
            var isRecorded = recorded?.Race == race;
            return new RaceSummary(
                race.Id,
                Id,
                race.Number,
                race.Name,
                race.Status,
                isRecorded ? startedAt : null,
                isRecorded ? finishedAt : null,
                race.Ranking.Count,
                race.Result?.Standings.FirstOrDefault()?.Username);
        }
    }

    public IReadOnlyList<LeaderboardRow> Leaderboard()
    {
        lock (gate)
        {
            // Tras la meta los coches siguen rodando hasta detenerse: manda el resultado oficial.
            return session.Race.Result is { } result
                ? [.. result.Standings.Select(s => new LeaderboardRow(s.Position, s.Username, s.Distance))]
                : [.. session.Race.Ranking.Select(r =>
                    new LeaderboardRow(r.Position, r.Player.Username, r.Distance))];
        }
    }

    private int? RecentViewers() =>
        viewers is { } last && clock.GetUtcNow() - last.At < ViewersValidity ? last.Count : null;

    private void NotifyPlayer(LiveEvent liveEvent, EventOutcome outcome, bool hadCar)
    {
        var race = session.Race;
        if (race.Find(liveEvent.PlayerId) is not { } racer)
        {
            return;
        }
        if (!hadCar)
        {
            notices.Add(new PlayerJoined(race.Id, racer.Player.Id.ToString(), racer.Player.Username));
        }
        if (outcome == EventOutcome.Accepted && liveEvent.Gift is { } gift && race.AcceptsRacers)
        {
            notices.Add(new PlayerBoosted(
                race.Id,
                racer.Player.Id.ToString(),
                racer.Player.Username,
                gift.Name,
                gift.Count,
                Math.Round(racer.BoostSeconds, 2)));
        }
    }

    /// <summary>Anota los cambios de estado. Una carrera sin participantes no se guarda.</summary>
    private void RecordRace(Race race)
    {
        var isNew = recorded?.Race != race;
        if (isNew ? race.Ranking.Count == 0 : recorded?.Status == race.Status)
        {
            return;
        }
        var now = clock.GetUtcNow();
        if (isNew)
        {
            startedAt = finishedAt = null;
        }
        if (race.Status == RaceStatus.Running)
        {
            startedAt = now;
        }
        else if (race.Status is RaceStatus.Finished or RaceStatus.Cancelled)
        {
            finishedAt = now;
        }
        recorded = (race, race.Status);
        if (race.Status == RaceStatus.Running)
        {
            notices.Add(new RaceStarted(race.Id, race.Name, rules.RaceSeconds, race.Ranking.Count));
        }
        else if (race.Result is { } result)
        {
            notices.Add(new RaceFinished(race.Id, race.Name, LeaderboardEntry.From(result)));
        }
        journal.Write(new RaceChanged(Id, now, race.Id, race.Number, race.Name, race.Status, race.Result));
    }
}

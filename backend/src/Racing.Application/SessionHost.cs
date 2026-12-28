using Racing.Domain;

namespace Racing.Application;

/// <summary>Aloja una sesión y serializa el acceso: los sucesos y el reloj llegan de hilos distintos.</summary>
public sealed class SessionHost
{
    /// <summary>Tras un bloqueo mayor se descarta el exceso en vez de avanzar de golpe.</summary>
    private const double MaxCatchUpSeconds = 10;

    private readonly Lock gate = new();
    private readonly LiveSession session;
    private readonly RaceRules rules;
    private readonly long startMs;
    private double pendingSeconds;

    internal SessionHost(string id, RaceRules rules, SpeedProfile track, DateTimeOffset now)
    {
        this.rules = rules;
        session = new LiveSession(id, rules, track);
        startMs = now.ToUnixTimeMilliseconds();
    }

    public string Id => session.Id;

    public EventOutcome Handle(LiveEvent liveEvent)
    {
        lock (gate)
        {
            return session.Handle(liveEvent);
        }
    }

    /// <exception cref="InvalidOperationException">El estado de la carrera no permite la orden.</exception>
    public void Command(Action<LiveSession> command)
    {
        lock (gate)
        {
            command(session);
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
                session.Step();
            }
            return dropped;
        }
    }

    public RaceSnapshot Snapshot()
    {
        lock (gate)
        {
            return session.ToSnapshot(startMs, rules.RaceSeconds);
        }
    }
}

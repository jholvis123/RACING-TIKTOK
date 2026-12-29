using System.Collections.Concurrent;
using Racing.Application;
using Racing.Application.Arcade;
using Racing.Domain;

namespace Racing.WebApi.Simulator;

public enum SimulatorAction
{
    Join,
    JoinAgain,
    Follow,
    Comment,

    /// <summary>Tantas órdenes al azar del juego actual como indique la cantidad.</summary>
    Orders,
    Like,
    Gift,
    Streak,
    Leave,
    Reconnect,
    RepeatLast,
    StartRace,
    FinishRace,
    ResetSession,
    AutoOn,
    AutoOff,
}

public sealed record SimulatorRequest(SimulatorAction Action, int Count = 1, string? GiftId = null, string? Text = null);

/// <param name="Outcomes">Cuántos sucesos tuvo cada resultado, según el motor.</param>
public sealed record SimulatorReport(int Sent, IReadOnlyDictionary<EventOutcome, int> Outcomes, bool Auto);

/// <summary>Solo en desarrollo o con Racing:Simulator. Envía sucesos ficticios por la misma entrada que usará TikTok.</summary>
public sealed class SimulatorService(GameRegistry sessions, LiveEventIngestor ingestor, TimeProvider clock)
    : BackgroundService
{
    public const int MaxCount = 200;

    private readonly ConcurrentDictionary<string, SimulatedSession> simulated = new();

    /// <summary>Sesiones cuyo público participa solo.</summary>
    public IEnumerable<string> Automatic => simulated.Where(s => s.Value.Auto).Select(s => s.Key).Order();

    /// <exception cref="InvalidOperationException">El estado de la carrera no permite la orden.</exception>
    public SimulatorReport Execute(GameHost session, SimulatorRequest request)
    {
        var target = simulated.GetOrAdd(session.Id, _ => new SimulatedSession(clock));
        lock (target)
        {
            return Send(session, target, EventsFor(session, target, request));
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1), clock);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                foreach (var session in sessions.All)
                {
                    Improvise(session);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            return; // Parada normal de la aplicación.
        }
    }

    private void Improvise(GameHost session)
    {
        if (!simulated.TryGetValue(session.Id, out var target))
        {
            return;
        }
        lock (target)
        {
            if (target.Auto)
            {
                Send(session, target, target.Audience.Improvise(session.Game));
            }
        }
    }

    private static IEnumerable<LiveEvent> EventsFor(
        GameHost session,
        SimulatedSession target,
        SimulatorRequest request)
    {
        var audience = target.Audience;
        var gift = GiftSample.Catalog.FirstOrDefault(g => g.Id == request.GiftId) ?? GiftSample.Catalog[0];
        switch (request.Action)
        {
            case SimulatorAction.StartRace:
                session.Start();
                return [];
            case SimulatorAction.FinishRace:
                session.Finish();
                return [];
            case SimulatorAction.ResetSession:
                session.Clear();
                target.Restart();
                return [];
            case SimulatorAction.AutoOn or SimulatorAction.AutoOff:
                target.Auto = request.Action == SimulatorAction.AutoOn;
                return [];
            default:
                return request.Action switch
                {
                    SimulatorAction.Join => audience.Join(request.Count),
                    SimulatorAction.JoinAgain => audience.JoinAgain(),
                    SimulatorAction.Follow => audience.Follow(),
                    SimulatorAction.Comment => audience.Comment(request.Text),
                    SimulatorAction.Orders => audience.Orders(session.Game, request.Count),
                    SimulatorAction.Like => audience.Like(request.Count),
                    SimulatorAction.Gift => audience.SendGift(gift, request.Count),
                    SimulatorAction.Streak => audience.SendStreak(gift, request.Count),
                    SimulatorAction.Leave => audience.Leave(),
                    SimulatorAction.Reconnect => audience.Reconnect(),
                    SimulatorAction.RepeatLast => audience.RepeatLast(),
                    _ => throw new ArgumentOutOfRangeException(nameof(request)),
                };
        }
    }

    private SimulatorReport Send(GameHost session, SimulatedSession target, IEnumerable<LiveEvent> events)
    {
        var results = events.Select(e => ingestor.Ingest(session.Id, e)).ToList();
        if (results.FirstOrDefault(r => r.Error is not null) is { } invalid)
        {
            throw new InvalidOperationException($"El simulador generó un suceso no válido: {invalid.Error}");
        }
        var outcomes = results.GroupBy(r => r.Outcome!.Value).ToDictionary(g => g.Key, g => g.Count());
        return new SimulatorReport(results.Count, outcomes, target.Auto);
    }

    private sealed class SimulatedSession(TimeProvider clock)
    {
        public SimulatedAudience Audience { get; private set; } = new(new Random(), clock);
        public bool Auto { get; set; }

        public void Restart()
        {
            Audience = new SimulatedAudience(new Random(), clock);
            Auto = false;
        }
    }
}

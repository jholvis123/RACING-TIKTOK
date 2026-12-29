using System.Collections.Concurrent;
using Racing.Domain;

namespace Racing.Application.Arcade;

/// <param name="BridgeSeconds">Segundos desde la última señal del Bridge; nulo si aún no ha dado ninguna.</param>
/// <param name="EventsPerSecond">Media de los últimos segundos.</param>
/// <param name="StepMs">Lo que tarda el motor en cada paso, de media.</param>
/// <param name="WorstStepMs">El paso más lento del último minuto.</param>
public sealed record MonitorReport(
    double? BridgeSeconds,
    long Received,
    long Duplicates,
    long Rejected,
    double EventsPerSecond,
    double StepMs,
    double WorstStepMs);

/// <summary>Cuentas de lo que entra y de lo que tarda el motor. Solo informa: nada depende de ellas.</summary>
public sealed class LiveMonitor(TimeProvider clock)
{
    private const int RateWindow = 5;
    private const int WorstWindow = 60;
    private const double Smoothing = 0.02;

    private readonly ConcurrentDictionary<long, int> perSecond = new();
    private readonly Lock gate = new();
    private (long Second, double Ms) worst;
    private long received;
    private long duplicates;
    private long rejected;
    private long bridgeAt;
    private double stepMs;

    public void BridgeSeen() => Volatile.Write(ref bridgeAt, clock.GetTimestamp());

    /// <param name="outcome">Nulo si el suceso no era válido.</param>
    public void Count(EventOutcome? outcome)
    {
        Interlocked.Increment(ref received);
        if (outcome is null)
        {
            Interlocked.Increment(ref rejected);
        }
        else if (outcome == EventOutcome.Duplicate)
        {
            Interlocked.Increment(ref duplicates);
        }
        var second = Second();
        if (perSecond.AddOrUpdate(second, 1, (_, count) => count + 1) == 1)
        {
            foreach (var old in perSecond.Keys.Where(s => s < second - RateWindow))
            {
                perSecond.TryRemove(old, out _);
            }
        }
    }

    public void Stepped(TimeSpan duration)
    {
        var ms = duration.TotalMilliseconds;
        var second = Second();
        lock (gate)
        {
            stepMs = stepMs == 0 ? ms : stepMs + (ms - stepMs) * Smoothing;
            if (ms >= worst.Ms || worst.Second < second - WorstWindow)
            {
                worst = (second, ms);
            }
        }
    }

    public MonitorReport Report()
    {
        var second = Second();
        var recent = perSecond.Where(p => p.Key >= second - RateWindow && p.Key < second).Sum(p => p.Value);
        var seen = Volatile.Read(ref bridgeAt);
        lock (gate)
        {
            return new MonitorReport(
                seen == 0 ? null : Math.Round(clock.GetElapsedTime(seen).TotalSeconds),
                Interlocked.Read(ref received),
                Interlocked.Read(ref duplicates),
                Interlocked.Read(ref rejected),
                Math.Round(recent / (double)RateWindow, 1),
                Math.Round(stepMs, 2),
                Math.Round(worst.Ms, 2));
        }
    }

    private long Second() => clock.GetUtcNow().ToUnixTimeSeconds();
}

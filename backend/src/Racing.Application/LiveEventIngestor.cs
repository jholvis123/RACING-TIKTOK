using Racing.Application.Arcade;
using Racing.Domain;

namespace Racing.Application;

/// <param name="Error">Motivo del rechazo; nulo si el suceso era válido.</param>
public sealed record IngestResult(EventOutcome? Outcome, string? Error);

/// <summary>Única entrada de sucesos al motor, sea cual sea su proveedor.</summary>
public sealed class LiveEventIngestor(GameRegistry games, LiveMonitor monitor)
{
    public IngestResult Ingest(string sessionId, LiveEvent candidate)
    {
        if (games.Find(sessionId) is not { } session)
        {
            return new IngestResult(null, "La sesión no existe.");
        }
        var (liveEvent, error) = LiveEventValidator.Validate(candidate);
        var result = liveEvent is null
            ? new IngestResult(null, error)
            : new IngestResult(session.Handle(liveEvent), null);
        monitor.Count(result.Outcome);
        return result;
    }
}

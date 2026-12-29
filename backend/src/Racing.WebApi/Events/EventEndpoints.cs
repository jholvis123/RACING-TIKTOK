using Racing.Application;
using Racing.Application.Arcade;
using Racing.Domain;
using Racing.WebApi.Access;

namespace Racing.WebApi.Events;

/// <summary>Suceso tal como lo envía el Bridge.</summary>
public sealed record LiveEventRequest(
    string EventId,
    string Provider,
    LiveEventType Type,
    string UserId,
    string Username,
    DateTimeOffset Timestamp,
    Gift? Gift = null,
    int Likes = 0,
    string? Comment = null);

public sealed record AudienceRequest(int Viewers);

public sealed record RejectedEvent(string EventId, string Error);

/// <param name="Outcomes">Cuántos sucesos tuvo cada resultado, según el motor.</param>
public sealed record EventsReport(
    IReadOnlyDictionary<EventOutcome, int> Outcomes,
    IReadOnlyList<RejectedEvent> Rejected);

/// <summary>Entrada de sucesos reales. Reenviar un lote es seguro: el motor ignora los ya procesados.</summary>
public static class EventEndpoints
{
    private const int MaxBatch = 200;

    public static void MapEvents(this IEndpointRouteBuilder app)
    {
        var bridge = app.MapGroup("/api/sessions/{sessionId}").RequireAuthorization(KeyAccess.Bridge);
        bridge.AddEndpointFilter((context, next) =>
        {
            context.HttpContext.RequestServices.GetRequiredService<LiveMonitor>().BridgeSeen();
            return next(context);
        });
        bridge.MapPost("/events", Receive);
        bridge.MapPut("/audience", SetAudience);
    }

    private static IResult SetAudience(string sessionId, AudienceRequest audience, GameRegistry sessions)
    {
        if (sessions.Find(sessionId) is not { } session)
        {
            return Results.Problem("La sesión no existe.", statusCode: StatusCodes.Status404NotFound);
        }
        if (audience.Viewers < 0)
        {
            return Results.Problem("Número de espectadores no válido.", statusCode: StatusCodes.Status400BadRequest);
        }
        session.SetViewers(audience.Viewers);
        return Results.NoContent();
    }

    private static IResult Receive(
        string sessionId,
        LiveEventRequest?[] events,
        GameRegistry sessions,
        LiveEventIngestor ingestor,
        TimeProvider clock)
    {
        if (sessions.Find(sessionId) is null)
        {
            return Results.Problem("La sesión no existe.", statusCode: StatusCodes.Status404NotFound);
        }
        if (events.Length is 0 or > MaxBatch || events.Contains(null))
        {
            return Results.Problem(
                $"El lote debe tener entre 1 y {MaxBatch} sucesos.",
                statusCode: StatusCodes.Status400BadRequest);
        }
        var now = clock.GetUtcNow();
        var outcomes = new Dictionary<EventOutcome, int>();
        var rejected = new List<RejectedEvent>();
        foreach (var request in events)
        {
            var result = ingestor.Ingest(sessionId, ToEvent(request!, now));
            if (result.Outcome is { } outcome)
            {
                outcomes[outcome] = outcomes.GetValueOrDefault(outcome) + 1;
            }
            else
            {
                rejected.Add(new RejectedEvent(request!.EventId, result.Error ?? ""));
            }
        }
        return Results.Ok(new EventsReport(outcomes, rejected));
    }

    private static LiveEvent ToEvent(LiveEventRequest request, DateTimeOffset now) => new()
    {
        EventId = request.EventId,
        Provider = request.Provider,
        Type = request.Type,
        UserId = request.UserId,
        Username = request.Username,
        // Una hora futura haría parecer atrasados los sucesos posteriores de esa persona.
        Timestamp = request.Timestamp < now ? request.Timestamp : now,
        Gift = request.Gift,
        Likes = request.Likes,
        Comment = request.Comment,
    };
}

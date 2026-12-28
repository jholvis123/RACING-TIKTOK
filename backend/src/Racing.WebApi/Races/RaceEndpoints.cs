using Racing.Application;
using Racing.Domain;
using Racing.WebApi.Access;

namespace Racing.WebApi.Races;

public static class RaceEndpoints
{
    private const int MaxPage = 100;

    public static void MapRaces(this IEndpointRouteBuilder app)
    {
        var races = app.MapGroup("/api/races").RequireAuthorization(KeyAccess.Screen);
        races.MapGet("/active", (RaceQueries queries) => queries.Active());
        races.MapGet("/", History);
        races.MapGet("/{id:guid}", async (Guid id, RaceQueries queries, CancellationToken cancellation) =>
            await queries.FindAsync(id, cancellation) is { } race ? Results.Ok(race) : NotFound());
        races.MapGet("/{id:guid}/leaderboard", async (Guid id, RaceQueries queries, CancellationToken cancellation) =>
            await queries.LeaderboardAsync(id, cancellation) is { } rows ? Results.Ok(rows) : NotFound());

        var admin = races.MapGroup("/{id:guid}").RequireAuthorization(KeyAccess.Admin);
        admin.MapPost("/start", (Guid id, SessionRegistry sessions) => Command(id, sessions, s => s.StartRace()));
        admin.MapPost("/finish", (Guid id, SessionRegistry sessions) => Command(id, sessions, s => s.FinishRace()));
    }

    private static async Task<IResult> History(
        string sessionId,
        RaceQueries queries,
        CancellationToken cancellation,
        int? beforeNumber = null,
        int take = 20)
    {
        if (take is < 1 or > MaxPage)
        {
            return Results.Problem($"take debe estar entre 1 y {MaxPage}.", statusCode: 400);
        }
        return queries.HasHistory
            ? Results.Ok(await queries.HistoryAsync(sessionId, beforeNumber, take, cancellation))
            : Results.Problem("El servidor funciona sin base de datos.", statusCode: 503);
    }

    private static IResult Command(Guid id, SessionRegistry sessions, Action<LiveSession> command)
    {
        if (sessions.FindByRace(id) is not { } session)
        {
            return NotFound();
        }
        try
        {
            session.Command(current =>
            {
                // Entre la búsqueda y la orden pudo empezar otra carrera.
                if (current.Race.Id != id)
                {
                    throw new InvalidOperationException("La carrera ya no es la actual.");
                }
                command(current);
            });
            return Results.Ok(session.Describe());
        }
        catch (InvalidOperationException error)
        {
            return Results.Problem(error.Message, statusCode: 409);
        }
    }

    private static IResult NotFound() => Results.Problem("La carrera no existe.", statusCode: 404);
}

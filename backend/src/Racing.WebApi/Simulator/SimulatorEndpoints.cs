using Racing.Application.Arcade;
using Racing.WebApi.Access;

namespace Racing.WebApi.Simulator;

/// <summary>Program.cs solo registra esto en desarrollo, o si se pide con Racing:Simulator para ensayar.</summary>
public static class SimulatorEndpoints
{
    public static IServiceCollection AddSimulator(this IServiceCollection services) =>
        services
            .AddSingleton<SimulatorService>()
            .AddHostedService(provider => provider.GetRequiredService<SimulatorService>());

    /// <param name="isProtected">Fuera de desarrollo exige la clave de administración.</param>
    public static void MapSimulator(this IEndpointRouteBuilder app, bool isProtected)
    {
        var group = app.MapGroup("/api/dev");
        if (isProtected)
        {
            group.RequireAuthorization(KeyAccess.Admin);
        }
        group.MapGet("/simulator", (GameRegistry sessions, SimulatorService simulator) => new
        {
            Sessions = sessions.All.Select(s => s.Id).Order(),
            Gifts = GiftSample.Catalog,
            simulator.Automatic,
        });
        group.MapPost("/sessions/{sessionId}/actions", Execute);
    }

    private static IResult Execute(
        string sessionId,
        SimulatorRequest request,
        GameRegistry sessions,
        SimulatorService simulator)
    {
        if (sessions.Find(sessionId) is not { } session)
        {
            return Results.Problem("La sesión no existe.", statusCode: StatusCodes.Status404NotFound);
        }
        if (request.Count is < 1 or > SimulatorService.MaxCount)
        {
            return Results.Problem(
                $"La cantidad debe estar entre 1 y {SimulatorService.MaxCount}.",
                statusCode: StatusCodes.Status400BadRequest);
        }
        try
        {
            return Results.Ok(simulator.Execute(session, request));
        }
        catch (InvalidOperationException error)
        {
            return Results.Problem(error.Message, statusCode: StatusCodes.Status409Conflict);
        }
    }
}

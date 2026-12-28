using Racing.Application;

namespace Racing.WebApi.Simulator;

/// <summary>SOLO DESARROLLO. Program.cs no registra nada de esto en otros entornos.</summary>
public static class SimulatorEndpoints
{
    public static IServiceCollection AddSimulator(this IServiceCollection services) =>
        services
            .AddSingleton<SimulatorService>()
            .AddHostedService(provider => provider.GetRequiredService<SimulatorService>());

    public static void MapSimulator(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/dev");
        group.MapGet("/simulator", (SessionRegistry sessions) => new
        {
            Sessions = sessions.All.Select(s => s.Id).Order(),
            Gifts = GiftSample.Catalog,
        });
        group.MapPost("/sessions/{sessionId}/actions", Execute);
    }

    private static IResult Execute(
        string sessionId,
        SimulatorRequest request,
        SessionRegistry sessions,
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

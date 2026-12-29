using Racing.Application;
using Racing.Application.Arcade;
using Racing.Domain.Arcade;
using Racing.WebApi.Access;
using Racing.WebApi.Hosting;

namespace Racing.WebApi.Games;

public sealed record SelectRequest(GameKind Game);

public sealed record TriggerRequest(SpecialEvent Event);

public sealed record ShowOptions(bool LunaEvents, string? Circuit);

/// <summary>Todo lo que el panel puede hacer. Exige la clave de administración.</summary>
public static partial class GameEndpoints
{
    private const int MaxHistory = 100;
    private const string Kinds = "^(RACING|ZOMBIES|ARENA)$";

    public static void MapGames(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAuthorization(KeyAccess.Admin);
        admin.MapGet("/sessions", (GameRegistry games, IServiceProvider services) => new
        {
            Sessions = games.All.Select(g => g.Id).Order(),
            HasHistory = services.GetService<IRaceStore>() is not null,
            CanSimulate = services.GetService<Simulator.SimulatorService>() is not null,
        });
        admin.MapGet("/server", (LiveMonitor monitor, TimeProvider clock) =>
        {
            using var process = System.Diagnostics.Process.GetCurrentProcess();
            return new
            {
                Live = monitor.Report(),
                MemoryMb = process.WorkingSet64 / (1024 * 1024),
                CpuSeconds = Math.Round(process.TotalProcessorTime.TotalSeconds, 1),
                UptimeSeconds = Math.Round((clock.GetUtcNow() - process.StartTime.ToUniversalTime()).TotalSeconds),
            };
        });
        admin.MapGet("/logs", (RecentLog log) => log.Lines());

        var game = admin.MapGroup("/sessions/{sessionId}");
        // Queda anotado qué se ordenó desde el panel, y si el juego lo aceptó.
        game.AddEndpointFilter(async (context, next) =>
        {
            var result = await next(context);
            var request = context.HttpContext.Request;
            if (!HttpMethods.IsGet(request.Method))
            {
                var log = context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("Racing.Panel");
                LogOrder(log, request.Path.Value!.Split('/', 6)[^1], (result as IStatusCodeHttpResult)?.StatusCode is 204 ? "hecho" : "no se pudo");
            }
            return result;
        });
        game.MapGet("/", (string sessionId, GameRegistry games, SessionRegistry races) => With(games, sessionId, host =>
        {
            var (status, participants, remaining, viewers) = host.Describe();
            return Results.Ok(new
            {
                Stage = host.Stage(),
                Status = status.ToUpperInvariant(),
                Participants = participants,
                RemainingSeconds = Math.Round(remaining),
                Viewers = viewers,
                host.LunaEvents,
                Circuit = host.Racing.FixedCircuit,
                Circuits = races.Circuits.Select(c => new { c.Id, c.Name }),
            });
        }));
        game.MapGet("/players", (string sessionId, GameRegistry games) => With(games, sessionId, host =>
            Results.Ok(host.Snapshot() is { } arcade
                ? arcade.Fighters.Select(f => new { f.Position, f.Username, f.Bot, f.Score, Status = $"{f.Status}".ToUpperInvariant() })
                : host.Racing.Snapshot().Racers.Select(r =>
                    new { r.Position, r.Username, Bot = false, r.Score, Status = $"{r.Status}".ToUpperInvariant() }))));
        game.MapPost("/select", (string sessionId, SelectRequest request, GameRegistry games) =>
            Order(games, sessionId, host => host.Select(request.Game)));
        game.MapPost("/start", (string sessionId, GameRegistry games) => Order(games, sessionId, host => host.Start()));
        game.MapPost("/pause", (string sessionId, GameRegistry games) => Order(games, sessionId, host => host.SetPaused(true)));
        game.MapPost("/resume", (string sessionId, GameRegistry games) => Order(games, sessionId, host => host.SetPaused(false)));
        game.MapPost("/finish", (string sessionId, GameRegistry games) => Order(games, sessionId, host => host.Finish()));
        game.MapPost("/restart", (string sessionId, GameRegistry games) => Order(games, sessionId, host => host.Restart()));
        game.MapPost("/luna", (string sessionId, GameRegistry games) => Order(games, sessionId, host => host.ShowLunaRoom()));
        game.MapPost("/vote", (string sessionId, GameRegistry games) => Order(games, sessionId, host => host.OpenVote()));
        game.MapPost("/event", (string sessionId, TriggerRequest request, GameRegistry games) => Order(games, sessionId, host =>
        {
            if (!host.Trigger(request.Event))
            {
                throw new InvalidOperationException("Solo se puede con una partida de zombis o de la isla en marcha.");
            }
        }));
        game.MapPut("/options", (string sessionId, ShowOptions options, GameRegistry games, SessionRegistry races) =>
            Order(games, sessionId, host =>
            {
                if (options.Circuit is not null && races.Circuits.All(c => c.Id != options.Circuit))
                {
                    throw new InvalidOperationException("Ese circuito no existe.");
                }
                host.LunaEvents = options.LunaEvents;
                host.Racing.FixedCircuit = options.Circuit;
            }));

        game.MapGet($"/settings/{{kind:regex({Kinds})}}", (string sessionId, string kind, GameRegistry games) =>
            With(games, sessionId, host => Results.Ok(new { Settings = host.SettingsOf(KindOf(kind)), Commands = CommandParser.CommandsOf(KindOf(kind)) })));
        game.MapPut($"/settings/{{kind:regex({Kinds})}}", (string sessionId, string kind, GameSettings settings, GameRegistry games) =>
            Order(games, sessionId, host => host.Configure(KindOf(kind), settings)));

        game.MapGet("/rounds", async (string sessionId, IServiceProvider services, CancellationToken cancellation, string? kind = null, int take = 30) =>
            services.GetService<IRaceStore>() is { } store
                ? Results.Ok(await store.ListRoundsAsync(sessionId, kind is null ? null : KindOf(kind), Math.Clamp(take, 1, MaxHistory), cancellation))
                : NoHistory());
        game.MapGet("/stats", async (string sessionId, IServiceProvider services, CancellationToken cancellation) =>
            services.GetService<IRaceStore>() is { } store
                ? Results.Ok(new
                {
                    Games = await store.StatsAsync(sessionId, cancellation),
                    Top = await store.TopPlayersAsync(sessionId, 10, cancellation),
                })
                : NoHistory());
        admin.MapGet("/rounds/{id:guid}", async (Guid id, IServiceProvider services, CancellationToken cancellation) =>
            services.GetService<IRaceStore>() is { } store
                ? Results.Ok(await store.GetRoundResultsAsync(id, cancellation))
                : NoHistory());
    }

    /// <summary>En la ruta llega en mayúsculas, como en el resto de la API.</summary>
    private static GameKind KindOf(string kind) =>
        Enum.TryParse<GameKind>(kind, ignoreCase: true, out var game) ? game : GameKind.Racing;

    private static IResult With(GameRegistry games, string sessionId, Func<GameHost, IResult> action) =>
        games.Find(sessionId) is { } host ? action(host) : Results.Problem("La sesión no existe.", statusCode: 404);

    private static IResult Order(GameRegistry games, string sessionId, Action<GameHost> order) =>
        With(games, sessionId, host =>
        {
            try
            {
                order(host);
                return Results.NoContent();
            }
            catch (InvalidOperationException error)
            {
                return Results.Problem(error.Message, statusCode: 409);
            }
        });

    [LoggerMessage(LogLevel.Information, "Orden del panel: {Order} ({Outcome})")]
    private static partial void LogOrder(ILogger logger, string order, string outcome);

    private static IResult NoHistory() => Results.Problem("El servidor funciona sin base de datos.", statusCode: 503);
}

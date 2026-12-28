using Microsoft.AspNetCore.SignalR;
using Racing.Application;
using Racing.WebApi.Hubs;

namespace Racing.WebApi.Hosting;

/// <summary>Reloj autoritativo: hace avanzar todas las sesiones y difunde su estado.</summary>
public sealed partial class RaceEngineService(
    SessionRegistry sessions,
    RacingOptions options,
    TimeProvider clock,
    IHubContext<RacingHub, IRacingClient> hub,
    ILogger<RaceEngineService> logger) : BackgroundService
{
    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        // Cada sesión tiene su bucle: un fallo o retraso en una no afecta a las demás.
        Task.WhenAll(sessions.All.Select(session => RunAsync(session, stoppingToken)));

    private async Task RunAsync(SessionHost session, CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1.0 / options.SnapshotsPerSecond), clock);
        var last = clock.GetTimestamp();
        var broadcast = Task.CompletedTask;
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                var now = clock.GetTimestamp();
                var dropped = session.Advance(clock.GetElapsedTime(last, now));
                last = now;
                if (dropped > 0)
                {
                    LogClockGap(session.Id, dropped);
                }
                // Si un cliente lento retiene el envío anterior, se omite este: el próximo lo incluye todo.
                if (broadcast.IsCompleted)
                {
                    broadcast = BroadcastAsync(session, stoppingToken);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            LogStopped(session.Id);
        }
    }

    private async Task BroadcastAsync(SessionHost session, CancellationToken stoppingToken)
    {
        try
        {
            var events = hub.Clients.Group(RacingHub.EventsGroupOf(session.Id));
            foreach (var notice in session.TakeNotices())
            {
                await SendAsync(events, notice).WaitAsync(stoppingToken);
            }
            var group = hub.Clients.Group(RacingHub.GroupOf(session.Id));
            await group.RaceUpdated(session.Snapshot()).WaitAsync(stoppingToken);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            LogBroadcastFailed(error, session.Id);
        }
    }

    private static Task SendAsync(IRacingClient client, RaceNotice notice) => notice switch
    {
        PlayerJoined joined => client.PlayerJoined(joined),
        PlayerBoosted boosted => client.PlayerBoosted(boosted),
        RaceStarted started => client.RaceStarted(started),
        RaceFinished finished => client.RaceFinished(finished),
        LeaderboardUpdated leaderboard => client.LeaderboardUpdated(leaderboard),
        _ => throw new ArgumentOutOfRangeException(nameof(notice)),
    };

    [LoggerMessage(LogLevel.Warning, "La sesión {Session} acumuló retraso y descartó {Seconds:F1} s")]
    private partial void LogClockGap(string session, double seconds);

    [LoggerMessage(LogLevel.Information, "Sesión {Session} detenida")]
    private partial void LogStopped(string session);

    [LoggerMessage(LogLevel.Error, "No se pudo difundir el estado de la sesión {Session}")]
    private partial void LogBroadcastFailed(Exception error, string session);
}

using Microsoft.AspNetCore.SignalR;
using Racing.Application;

namespace Racing.WebApi.Hubs;

public interface IRacingClient
{
    /// <summary>Estado completo de la carrera, varias veces por segundo.</summary>
    Task RaceUpdated(RaceSnapshot snapshot);

    // Avisos puntuales, solo tras llamar a WatchEvents. Pueden perderse en una reconexión.
    Task PlayerJoined(PlayerJoined notice);
    Task PlayerBoosted(PlayerBoosted notice);
    Task RaceStarted(RaceStarted notice);
    Task RaceFinished(RaceFinished notice);
    Task LeaderboardUpdated(LeaderboardUpdated notice);
}

/// <summary>Canal de solo lectura para la pantalla: ningún mensaje del cliente altera la carrera.</summary>
public sealed class RacingHub(SessionRegistry sessions) : Hub<IRacingClient>
{
    public static string GroupOf(string sessionId) => $"session:{sessionId}";

    public static string EventsGroupOf(string sessionId) => $"events:{sessionId}";

    /// <summary>Suscribe a una sesión y devuelve su estado actual, sin esperar a la próxima difusión.</summary>
    public async Task<RaceSnapshot> Watch(string sessionId)
    {
        var session = Find(sessionId);
        await Groups.AddToGroupAsync(Context.ConnectionId, GroupOf(session.Id));
        return session.Snapshot();
    }

    /// <summary>Suscribe a los avisos puntuales de una sesión, independientes del estado completo.</summary>
    public Task WatchEvents(string sessionId) =>
        Groups.AddToGroupAsync(Context.ConnectionId, EventsGroupOf(Find(sessionId).Id));

    private SessionHost Find(string sessionId) =>
        sessions.Find(sessionId) ?? throw new HubException("La sesión no existe.");
}

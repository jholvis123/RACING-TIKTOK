using Microsoft.AspNetCore.SignalR;
using Racing.Application;

namespace Racing.WebApi.Hubs;

public interface IRacingClient
{
    /// <summary>Estado completo de la carrera, varias veces por segundo.</summary>
    Task RaceUpdated(RaceSnapshot snapshot);
}

/// <summary>Canal de solo lectura para la pantalla: ningún mensaje del cliente altera la carrera.</summary>
public sealed class RacingHub(SessionRegistry sessions) : Hub<IRacingClient>
{
    public static string GroupOf(string sessionId) => $"session:{sessionId}";

    /// <summary>Suscribe a una sesión y devuelve su estado actual, sin esperar a la próxima difusión.</summary>
    public async Task<RaceSnapshot> Watch(string sessionId)
    {
        var session = sessions.Find(sessionId) ?? throw new HubException("La sesión no existe.");
        await Groups.AddToGroupAsync(Context.ConnectionId, GroupOf(session.Id));
        return session.Snapshot();
    }
}

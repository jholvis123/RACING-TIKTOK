using Racing.Domain;

namespace Racing.Application;

/// <summary>Almacén permanente de carreras, resultados y sucesos.</summary>
public interface IRaceStore
{
    /// <summary>
    /// Registra la sesión y devuelve su pasado. Las carreras que un cierre dejó a medias pasan a canceladas.
    /// </summary>
    Task<SessionPast> OpenSessionAsync(string sessionId, DateTimeOffset now, CancellationToken cancellation);

    /// <summary>Guarda todo o nada. Repetir la llamada con las mismas anotaciones no duplica datos.</summary>
    Task SaveAsync(IReadOnlyList<JournalEntry> entries, CancellationToken cancellation);

    Task<RaceSummary?> FindRaceAsync(Guid raceId, CancellationToken cancellation);

    /// <summary>Carreras terminadas de una sesión, de la más reciente a la más antigua.</summary>
    Task<IReadOnlyList<RaceSummary>> ListFinishedAsync(
        string sessionId,
        int? beforeNumber,
        int take,
        CancellationToken cancellation);

    Task<IReadOnlyList<LeaderboardRow>> GetResultsAsync(Guid raceId, CancellationToken cancellation);
}

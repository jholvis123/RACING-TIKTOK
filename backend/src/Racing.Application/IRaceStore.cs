using Racing.Domain;

namespace Racing.Application;

/// <summary>Almacén permanente de carreras, resultados y sucesos.</summary>
/// <summary>Cuántos espectadores dejaron de ser identificables y cuántos sucesos se borraron.</summary>
public sealed record PurgeReport(int Players, int Events);

public interface IRaceStore
{
    /// <summary>
    /// Registra la sesión y devuelve su pasado. Las carreras que un cierre dejó a medias pasan a canceladas.
    /// </summary>
    Task<SessionPast> OpenSessionAsync(string sessionId, DateTimeOffset now, CancellationToken cancellation);

    /// <summary>Guarda todo o nada. Repetir la llamada con las mismas anotaciones no duplica datos.</summary>
    Task SaveAsync(IReadOnlyList<JournalEntry> entries, CancellationToken cancellation);

    /// <summary>
    /// Borra los sucesos anteriores a la fecha y los datos de quien no aparece desde entonces. Las carreras
    /// y sus puestos se conservan, sin su nombre. No debe coincidir con <see cref="SaveAsync"/>.
    /// </summary>
    Task<PurgeReport> PurgeAsync(DateTimeOffset before, CancellationToken cancellation);

    Task<RaceSummary?> FindRaceAsync(Guid raceId, CancellationToken cancellation);

    /// <summary>Carreras terminadas de una sesión, de la más reciente a la más antigua.</summary>
    Task<IReadOnlyList<RaceSummary>> ListFinishedAsync(
        string sessionId,
        int? beforeNumber,
        int take,
        CancellationToken cancellation);

    Task<IReadOnlyList<LeaderboardRow>> GetResultsAsync(Guid raceId, CancellationToken cancellation);
}

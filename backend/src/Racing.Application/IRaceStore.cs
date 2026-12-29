using Racing.Application.Arcade;
using Racing.Domain;
using Racing.Domain.Arcade;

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

    /// <summary>Ajustes guardados y última partida de cada juego.</summary>
    Task<GamesPast> OpenGamesAsync(string sessionId, CancellationToken cancellation);

    /// <summary>Partidas de zombis y de la isla, de la más reciente a la más antigua.</summary>
    Task<IReadOnlyList<RoundSummary>> ListRoundsAsync(
        string sessionId, GameKind? game, int take, CancellationToken cancellation);

    Task<IReadOnlyList<RoundStandingRow>> GetRoundResultsAsync(Guid roundId, CancellationToken cancellation);

    Task<IReadOnlyList<GameStats>> StatsAsync(string sessionId, CancellationToken cancellation);

    /// <summary>Quienes más veces han quedado primeros en la isla o en las carreras.</summary>
    Task<IReadOnlyList<TopPlayer>> TopPlayersAsync(string sessionId, int take, CancellationToken cancellation);
}

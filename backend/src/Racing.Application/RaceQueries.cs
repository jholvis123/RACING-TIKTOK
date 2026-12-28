using Racing.Domain;

namespace Racing.Application;

public sealed record RaceSummary(
    Guid Id,
    string SessionId,
    int Number,
    string Name,
    RaceStatus Status,
    DateTimeOffset? StartedAt,
    DateTimeOffset? FinishedAt,
    int Participants,
    string? Winner);

public sealed record LeaderboardRow(int Position, string Username, double Distance);

/// <summary>Consultas sobre carreras: las actuales están en memoria y las anteriores, en el almacén.</summary>
/// <param name="store">Nulo si se ejecuta sin base de datos.</param>
public sealed class RaceQueries(SessionRegistry sessions, IRaceStore? store = null)
{
    public bool HasHistory => store is not null;

    public IReadOnlyList<RaceSummary> Active() =>
        [.. sessions.All.Select(s => s.Describe()).OrderBy(r => r.SessionId, StringComparer.Ordinal)];

    public async Task<RaceSummary?> FindAsync(Guid raceId, CancellationToken cancellation) =>
        sessions.FindByRace(raceId)?.Describe()
        ?? (store is null ? null : await store.FindRaceAsync(raceId, cancellation));

    public async Task<IReadOnlyList<LeaderboardRow>?> LeaderboardAsync(Guid raceId, CancellationToken cancellation)
    {
        if (sessions.FindByRace(raceId) is { } live)
        {
            return live.Leaderboard();
        }
        return store is null || await store.FindRaceAsync(raceId, cancellation) is null
            ? null
            : await store.GetResultsAsync(raceId, cancellation);
    }

    public Task<IReadOnlyList<RaceSummary>> HistoryAsync(
        string sessionId,
        int? beforeNumber,
        int take,
        CancellationToken cancellation) =>
        store?.ListFinishedAsync(sessionId, beforeNumber, take, cancellation)
        ?? throw new InvalidOperationException("No hay base de datos configurada.");
}

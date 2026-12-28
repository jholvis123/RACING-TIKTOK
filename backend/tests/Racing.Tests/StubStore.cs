using Racing.Application;
using Racing.Domain;

namespace Racing.Tests;

/// <summary>Almacén en memoria que puede fallar a voluntad.</summary>
internal sealed class StubStore : IRaceStore
{
    public List<JournalEntry> Saved { get; } = [];
    public List<DateTimeOffset> Purges { get; } = [];
    public int FailuresLeft { get; set; }

    public Task<SessionPast> OpenSessionAsync(string id, DateTimeOffset now, CancellationToken cancellation) =>
        Task.FromResult(new SessionPast(0, []));

    public Task SaveAsync(IReadOnlyList<JournalEntry> entries, CancellationToken cancellation)
    {
        if (FailuresLeft-- > 0)
        {
            throw new IOException("Base de datos caída");
        }
        Saved.AddRange(entries);
        return Task.CompletedTask;
    }

    public Task<PurgeReport> PurgeAsync(DateTimeOffset before, CancellationToken cancellation)
    {
        Purges.Add(before);
        return Task.FromResult(new PurgeReport(0, 0));
    }

    public Task<RaceSummary?> FindRaceAsync(Guid raceId, CancellationToken cancellation) =>
        Task.FromResult<RaceSummary?>(null);

    public Task<IReadOnlyList<RaceSummary>> ListFinishedAsync(
        string sessionId, int? beforeNumber, int take, CancellationToken cancellation) =>
        Task.FromResult<IReadOnlyList<RaceSummary>>([]);

    public Task<IReadOnlyList<LeaderboardRow>> GetResultsAsync(Guid raceId, CancellationToken cancellation) =>
        Task.FromResult<IReadOnlyList<LeaderboardRow>>([]);
}

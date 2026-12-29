using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Racing.Application;
using Racing.Application.Arcade;
using Racing.Domain;
using Racing.Infrastructure.Entities;

namespace Racing.Infrastructure;

internal sealed partial class SqlRaceStore(IDbContextFactory<RacingDbContext> contexts) : IRaceStore
{
    private const string RemovedProvider = "eliminado";
    private const string RemovedName = "Espectador";

    /// <summary>Por debajo de 5000 filas, SQL Server no bloquea la tabla entera.</summary>
    private const int PurgeBatch = 2000;

    private static readonly Expression<Func<RaceEntity, RaceSummary>> ToSummary = race => new RaceSummary(
        race.Id,
        race.SessionId,
        race.Number,
        race.Name,
        race.Status,
        race.StartedAt,
        race.FinishedAt,
        race.Results.Count,
        race.Results.Where(r => r.Position == 1).Select(r => r.Username).FirstOrDefault());

    public async Task<SessionPast> OpenSessionAsync(
        string sessionId,
        DateTimeOffset now,
        CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        if (!await db.Sessions.AnyAsync(s => s.Id == sessionId, cancellation))
        {
            db.Sessions.Add(new SessionEntity { Id = sessionId, CreatedAt = now });
            await db.SaveChangesAsync(cancellation);
        }
        await db.Races
            .Where(r => r.SessionId == sessionId
                && r.Status != RaceStatus.Finished
                && r.Status != RaceStatus.Cancelled)
            .ExecuteUpdateAsync(
                race => race.SetProperty(r => r.Status, RaceStatus.Cancelled).SetProperty(r => r.FinishedAt, now),
                cancellation);

        var lastNumber = await db.Races
            .Where(r => r.SessionId == sessionId)
            .MaxAsync(r => (int?)r.Number, cancellation);
        var events = await db.Events
            .Where(e => e.SessionId == sessionId)
            .OrderByDescending(e => e.Id)
            .Take(LiveSession.RememberedEvents)
            .Select(e => new { Event = e, e.Player.ExternalId, e.Player.Username })
            .AsNoTracking()
            .ToListAsync(cancellation);
        events.Reverse();
        return new SessionPast(lastNumber ?? 0, [.. events.Select(e => ToDomain(e.Event, e.ExternalId, e.Username))]);
    }

    public async Task SaveAsync(IReadOnlyList<JournalEntry> entries, CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        var races = entries.OfType<RaceChanged>().ToList();
        var events = entries.OfType<EventProcessed>().ToList();
        var rounds = entries.OfType<RoundPlayed>().ToList();
        var players = await SavePlayersAsync(db, races, events, rounds, cancellation);
        await SaveRacesAsync(db, races, players, cancellation);
        await SaveEventsAsync(db, events, players, cancellation);
        await SaveRoundsAsync(db, rounds, players, cancellation);
        await SaveSettingsAsync(db, [.. entries.OfType<SettingsChanged>()], cancellation);
        await db.SaveChangesAsync(cancellation); // Una sola transacción.
    }

    public async Task<PurgeReport> PurgeAsync(DateTimeOffset before, CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        int events = 0, deleted;
        do
        {
            deleted = await db.Events
                .Where(e => e.ReceivedAt < before)
                .OrderBy(e => e.Id)
                .Take(PurgeBatch)
                .ExecuteDeleteAsync(cancellation);
            events += deleted;
        }
        while (deleted == PurgeBatch);

        var gone = db.Players.Where(p => p.LastSeenAt < before && p.Provider != RemovedProvider);
        var players = await gone
            .Where(p => !db.Results.Any(r => r.PlayerId == p.Id) && !db.RoundResults.Any(r => r.PlayerId == p.Id) && !db.Events.Any(e => e.PlayerId == p.Id))
            .ExecuteDeleteAsync(cancellation);
        await db.Results
            .Where(r => gone.Any(p => p.Id == r.PlayerId))
            .ExecuteUpdateAsync(result => result.SetProperty(r => r.Username, RemovedName), cancellation);
        await db.RoundResults
            .Where(r => gone.Any(p => p.Id == r.PlayerId))
            .ExecuteUpdateAsync(result => result.SetProperty(r => r.Username, RemovedName), cancellation);
        players += await gone.ExecuteUpdateAsync(
            player => player
                .SetProperty(p => p.Provider, RemovedProvider)
                .SetProperty(p => p.ExternalId, p => p.Id.ToString())
                .SetProperty(p => p.Username, RemovedName),
            cancellation);
        return new PurgeReport(players, events);
    }

    public async Task<RaceSummary?> FindRaceAsync(Guid raceId, CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        return await db.Races.Where(r => r.Id == raceId).Select(ToSummary).FirstOrDefaultAsync(cancellation);
    }

    public async Task<IReadOnlyList<RaceSummary>> ListFinishedAsync(
        string sessionId,
        int? beforeNumber,
        int take,
        CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        return await db.Races
            .Where(r => r.SessionId == sessionId && r.Status == RaceStatus.Finished)
            .Where(r => beforeNumber == null || r.Number < beforeNumber)
            .OrderByDescending(r => r.Number)
            .Take(take)
            .Select(ToSummary)
            .ToListAsync(cancellation);
    }

    public async Task<IReadOnlyList<LeaderboardRow>> GetResultsAsync(Guid raceId, CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        return await db.Results
            .Where(r => r.RaceId == raceId)
            .OrderBy(r => r.Position)
            .Select(r => new LeaderboardRow(r.Position, r.Username, r.Distance))
            .ToListAsync(cancellation);
    }

    private static async Task<Dictionary<PlayerId, PlayerEntity>> SavePlayersAsync(
        RacingDbContext db,
        List<RaceChanged> races,
        List<EventProcessed> events,
        List<RoundPlayed> rounds,
        CancellationToken cancellation)
    {
        var seen = events
            .Select(e => (Id: e.Event.PlayerId, e.Event.Username, e.At))
            .Concat(races.SelectMany(r => (r.Result?.Standings ?? []).Select(s => (Id: s.PlayerId, s.Username, r.At))))
            .Concat(rounds.SelectMany(r => r.Result.Standings.Select(s => (Id: s.PlayerId, s.Username, r.At))))
            .OrderBy(p => p.At)
            .ToList();
        var ids = seen.Select(p => p.Id.ExternalId).Distinct().ToList();
        var players = await db.Players
            .Where(p => ids.Contains(p.ExternalId))
            .ToDictionaryAsync(p => new PlayerId(p.Provider, p.ExternalId), cancellation);
        foreach (var (id, username, at) in seen)
        {
            if (!players.TryGetValue(id, out var player))
            {
                player = new PlayerEntity
                {
                    Provider = id.Provider,
                    ExternalId = id.ExternalId,
                    Username = username,
                    FirstSeenAt = at,
                };
                players.Add(id, player);
                db.Players.Add(player);
            }
            if (at >= player.LastSeenAt)
            {
                player.Username = username;
                player.LastSeenAt = at;
            }
        }
        return players;
    }

    private static async Task SaveRacesAsync(
        RacingDbContext db,
        List<RaceChanged> changes,
        Dictionary<PlayerId, PlayerEntity> players,
        CancellationToken cancellation)
    {
        var ids = changes.Select(c => c.RaceId).Distinct().ToList();
        var races = await db.Races.Include(r => r.Results)
            .Where(r => ids.Contains(r.Id))
            .ToDictionaryAsync(r => r.Id, cancellation);
        foreach (var change in changes)
        {
            if (!races.TryGetValue(change.RaceId, out var race))
            {
                race = new RaceEntity
                {
                    Id = change.RaceId,
                    SessionId = change.SessionId,
                    Number = change.Number,
                    Name = change.Name,
                    CreatedAt = change.At,
                };
                races.Add(race.Id, race);
                db.Races.Add(race);
            }
            race.Status = change.Status;
            if (change.Status == RaceStatus.Running)
            {
                race.StartedAt = change.At;
            }
            if (change.Status is RaceStatus.Finished or RaceStatus.Cancelled)
            {
                race.FinishedAt = change.At;
            }
            if (change.Result is { } result && race.Results.Count == 0)
            {
                race.Results.AddRange(result.Standings.Select(standing => new ResultEntity
                {
                    Player = players[standing.PlayerId],
                    Position = standing.Position,
                    Username = standing.Username,
                    Distance = standing.Distance,
                }));
            }
        }
    }

    private static async Task SaveEventsAsync(
        RacingDbContext db,
        List<EventProcessed> events,
        Dictionary<PlayerId, PlayerEntity> players,
        CancellationToken cancellation)
    {
        // Si un intento anterior llegó a guardarse sin confirmarlo, sus sucesos ya están.
        var ids = events.Select(e => e.Event.EventId).Distinct().ToList();
        var stored = await db.Events
            .Where(e => ids.Contains(e.EventId))
            .Select(e => new { e.SessionId, e.Provider, e.EventId })
            .ToListAsync(cancellation);
        var known = stored.Select(e => (e.SessionId, e.Provider, e.EventId)).ToHashSet();
        db.Events.AddRange(events
            .Where(e => known.Add((e.SessionId, e.Event.Provider, e.Event.EventId)))
            .Select(e => ToEntity(e, players[e.Event.PlayerId])));
    }

    private static EventEntity ToEntity(EventProcessed entry, PlayerEntity player)
    {
        var gift = entry.Event.Gift;
        return new EventEntity
        {
            SessionId = entry.SessionId,
            Provider = entry.Event.Provider,
            EventId = entry.Event.EventId,
            Type = entry.Event.Type,
            Player = player,
            RaceId = entry.RaceId,
            Timestamp = entry.Event.Timestamp,
            ReceivedAt = entry.At,
            GiftId = gift?.Id,
            GiftName = gift?.Name,
            GiftDiamonds = gift?.Diamonds,
            GiftCount = gift?.Count,
            StreakId = gift?.StreakId,
        };
    }

    private static LiveEvent ToDomain(EventEntity entity, string userId, string username) => new()
    {
        EventId = entity.EventId,
        Provider = entity.Provider,
        Type = entity.Type,
        UserId = userId,
        Username = username,
        Timestamp = entity.Timestamp,
        Gift = entity.GiftId is null
            ? null
            : new Gift(
                entity.GiftId,
                entity.GiftName ?? "",
                entity.GiftDiamonds ?? 0,
                entity.GiftCount ?? 0,
                entity.StreakId),
    };
}

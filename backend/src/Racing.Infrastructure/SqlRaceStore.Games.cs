using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Racing.Application.Arcade;
using Racing.Domain;
using Racing.Domain.Arcade;
using Racing.Infrastructure.Entities;

namespace Racing.Infrastructure;

/// <summary>Partidas de zombis y de la isla, y ajustes de los tres juegos.</summary>
internal sealed partial class SqlRaceStore
{
    private static readonly JsonSerializerOptions SettingsJson = new() { Converters = { new JsonStringEnumConverter() } };

    public async Task<GamesPast> OpenGamesAsync(string sessionId, CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        var saved = await db.GameSettings.AsNoTracking().Where(s => s.SessionId == sessionId).ToListAsync(cancellation);
        var numbers = await db.Rounds
            .Where(r => r.SessionId == sessionId)
            .GroupBy(r => r.Game)
            .Select(g => new { Game = g.Key, Last = g.Max(r => r.Number) })
            .ToDictionaryAsync(g => g.Game, g => g.Last, cancellation);
        return new GamesPast(
            saved.ToDictionary(
                s => s.Game, s => JsonSerializer.Deserialize<GameSettings>(s.Json, SettingsJson) ?? new GameSettings()),
            numbers);
    }

    public async Task<IReadOnlyList<RoundSummary>> ListRoundsAsync(
        string sessionId, GameKind? game, int take, CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        return await db.Rounds
            .Where(r => r.SessionId == sessionId && (game == null || r.Game == game))
            .OrderByDescending(r => r.FinishedAt)
            .Take(take)
            .Select(r => new RoundSummary(
                r.Id, r.Game, r.Number, r.StartedAt, r.FinishedAt, r.Results.Count, r.Won,
                r.Results.OrderBy(x => x.Position).Select(x => x.Username).FirstOrDefault()))
            .ToListAsync(cancellation);
    }

    public async Task<IReadOnlyList<RoundStandingRow>> GetRoundResultsAsync(Guid roundId, CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        return await db.RoundResults
            .Where(r => r.RoundId == roundId)
            .OrderBy(r => r.Position)
            .Select(r => new RoundStandingRow(r.Position, r.Username, r.Score, r.Survived))
            .ToListAsync(cancellation);
    }

    public async Task<IReadOnlyList<GameStats>> StatsAsync(string sessionId, CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        var races = await db.Races.CountAsync(r => r.SessionId == sessionId && r.Status == RaceStatus.Finished, cancellation);
        var racers = await db.Results.CountAsync(
            r => db.Races.Any(x => x.Id == r.RaceId && x.SessionId == sessionId), cancellation);
        var rounds = await db.Rounds
            .Where(r => r.SessionId == sessionId)
            .Select(r => new { r.Game, r.Won, Participants = r.Results.Count })
            .ToListAsync(cancellation);
        return
        [
            new GameStats(GameKind.Racing, races, racers, 0),
            .. new[] { GameKind.Zombies, GameKind.Arena }.Select(game =>
            {
                var own = rounds.Where(r => r.Game == game).ToList();
                return new GameStats(game, own.Count, own.Sum(r => r.Participants), own.Count(r => r.Won == true));
            }),
        ];
    }

    public async Task<IReadOnlyList<TopPlayer>> TopPlayersAsync(string sessionId, int take, CancellationToken cancellation)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        var raced = db.Results
            .Where(r => db.Races.Any(x => x.Id == r.RaceId && x.SessionId == sessionId && x.Status == RaceStatus.Finished))
            .Select(r => new { r.PlayerId, r.Position });
        var played = db.RoundResults.Where(r => r.Round.SessionId == sessionId).Select(r => new { r.PlayerId, r.Position });
        var top = await raced.Concat(played)
            .GroupBy(r => r.PlayerId)
            .Select(g => new { Id = g.Key, Rounds = g.Count(), Wins = g.Count(r => r.Position == 1) })
            .OrderByDescending(g => g.Wins)
            .ThenByDescending(g => g.Rounds)
            .Take(take)
            .ToListAsync(cancellation);
        var ids = top.Select(t => t.Id).ToList();
        var names = await db.Players.Where(p => ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Username, cancellation);
        return [.. top.Select(t => new TopPlayer(names.GetValueOrDefault(t.Id, RemovedName), t.Rounds, t.Wins))];
    }

    private static async Task SaveRoundsAsync(
        RacingDbContext db, List<RoundPlayed> rounds, Dictionary<PlayerId, PlayerEntity> players, CancellationToken cancellation)
    {
        var ids = rounds.Select(r => r.RoundId).ToList();
        var known = await db.Rounds.Where(r => ids.Contains(r.Id)).Select(r => r.Id).ToListAsync(cancellation);
        foreach (var played in rounds.Where(r => !known.Contains(r.RoundId)))
        {
            var round = new RoundEntity
            {
                Id = played.RoundId,
                SessionId = played.SessionId,
                Game = played.Game,
                Number = played.Number,
                StartedAt = played.StartedAt,
                FinishedAt = played.At,
                Won = played.Result.Won,
            };
            round.Results.AddRange(played.Result.Standings.Select(s => new RoundResultEntity
            {
                Player = players[s.PlayerId],
                Username = s.Username,
                Position = s.Position,
                Score = s.Score,
                Survived = s.Survived,
            }));
            db.Rounds.Add(round);
        }
    }

    private static async Task SaveSettingsAsync(
        RacingDbContext db, List<SettingsChanged> changes, CancellationToken cancellation)
    {
        // Solo cuenta el último cambio de cada juego.
        foreach (var change in changes.GroupBy(c => (c.SessionId, c.Game)).Select(g => g.Last()))
        {
            var json = JsonSerializer.Serialize(change.Settings, SettingsJson);
            var row = await db.GameSettings.FindAsync([change.SessionId, change.Game], cancellation);
            if (row is null)
            {
                db.GameSettings.Add(new GameSettingsEntity
                {
                    SessionId = change.SessionId,
                    Game = change.Game,
                    Json = json,
                    UpdatedAt = change.At,
                });
                continue;
            }
            row.Json = json;
            row.UpdatedAt = change.At;
        }
    }
}

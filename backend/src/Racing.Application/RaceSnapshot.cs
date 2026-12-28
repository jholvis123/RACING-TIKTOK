using Racing.Domain;

namespace Racing.Application;

public enum RacerStatus
{
    Ready,
    Racing,
    Finished,
    Disconnected,
}

/// <summary>Estado completo de una carrera en un instante. Con uno solo, un cliente se pone al día.</summary>
public sealed record RaceSnapshot(
    Guid RaceId,
    string RaceName,
    RaceStatus Status,
    long ServerTimeMs,
    double RemainingSeconds,
    IReadOnlyList<RacerDto> Racers,
    IReadOnlyList<FeedEntryDto> RecentEvents);

public sealed record RacerDto(
    string Id,
    string Username,
    string Color,
    double Distance,
    double Speed,
    int Score,
    int Position,
    RacerStatus Status,
    bool Boosting,
    double? FinishTime);

public sealed record FeedEntryDto(string Id, LiveEventType Type, string Username, GiftSummary? Gift);

public sealed record GiftSummary(string Name, int Count);

internal static class SnapshotMapper
{
    /// <param name="startMs">Arranque del servidor: evita repetir identificadores tras reiniciarlo.</param>
    public static RaceSnapshot ToSnapshot(this LiveSession session, long startMs, double raceSeconds)
    {
        var race = session.Race;
        return new RaceSnapshot(
            race.Id,
            race.Name,
            race.Status,
            startMs + (long)Math.Round(session.ElapsedSeconds * 1000),
            Math.Round(race.RemainingSeconds, 2),
            [.. race.Ranking.Select(r => ToDto(r, race.Status, raceSeconds))],
            [.. session.Feed.Select(e => ToDto(e, startMs))]);
    }

    private static RacerDto ToDto(RacePlayer racer, RaceStatus race, double raceSeconds)
    {
        var finished = race == RaceStatus.Finished;
        return new RacerDto(
            racer.Player.Id.ToString(),
            racer.Player.Username,
            racer.Player.Color,
            Math.Round(racer.Distance, 2),
            Math.Round(racer.Speed, 2),
            (int)racer.Distance,
            racer.Position,
            StatusOf(racer, race),
            race == RaceStatus.Running && racer.BoostSeconds > 0,
            finished ? raceSeconds : null);
    }

    private static RacerStatus StatusOf(RacePlayer racer, RaceStatus race) => race switch
    {
        RaceStatus.Finished => RacerStatus.Finished,
        _ when !racer.Player.IsConnected => RacerStatus.Disconnected,
        RaceStatus.Running => RacerStatus.Racing,
        _ => RacerStatus.Ready,
    };

    private static FeedEntryDto ToDto(FeedEntry entry, long startMs) => new(
        $"{startMs}-{entry.Id}",
        entry.Type,
        entry.Username,
        entry.GiftName is null ? null : new GiftSummary(entry.GiftName, entry.GiftCount));
}

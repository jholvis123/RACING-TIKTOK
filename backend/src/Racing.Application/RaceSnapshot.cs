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
/// <param name="Viewers">Espectadores del LIVE según el proveedor; nulo si no hay un dato reciente.</param>
public sealed record RaceSnapshot(
    Guid RaceId,
    string RaceName,
    RaceStatus Status,
    long ServerTimeMs,
    double RemainingSeconds,
    IReadOnlyList<RacerDto> Racers,
    IReadOnlyList<FeedEntryDto> RecentEvents,
    InteractionDto Interaction,
    int? Viewers = null);

/// <summary>Lo que el público puede lograr ahora mismo.</summary>
/// <param name="CrowdBoost">Todos tienen impulso porque el público alcanzó la meta de likes.</param>
/// <param name="Supporters">Quienes más monedas han regalado en esta carrera.</param>
public sealed record InteractionDto(
    int Likes,
    int LikeGoal,
    bool CrowdBoost,
    bool FinalSprint,
    SpotlightDto? Spotlight,
    IReadOnlyList<SupporterDto> Supporters,
    GuideDto Guide);

public sealed record SpotlightDto(string PlayerId, GiftTier Tier);

public sealed record SupporterDto(string Username, long Diamonds);

/// <summary>Reglas que la pantalla explica al público.</summary>
public sealed record GuideDto(
    int LikesPerBoost,
    int BigGiftDiamonds,
    int LegendaryGiftDiamonds,
    double FinalSprintFactor);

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
    bool Gold,
    double? FinishTime);

public sealed record FeedEntryDto(string Id, LiveEventType Type, string Username, GiftSummary? Gift);

public sealed record GiftSummary(string Name, int Count, GiftTier Tier);

internal static class SnapshotMapper
{
    private const int SupporterCount = 3;

    /// <param name="startMs">Arranque del servidor: evita repetir identificadores tras reiniciarlo.</param>
    public static RaceSnapshot ToSnapshot(this LiveSession session, long startMs, RaceRules rules)
    {
        var race = session.Race;
        return new RaceSnapshot(
            race.Id,
            race.Name,
            race.Status,
            startMs + (long)Math.Round(session.ElapsedSeconds * 1000),
            Math.Round(race.RemainingSeconds, 2),
            [.. race.Ranking.Select(r => ToDto(r, race.Status, rules.RaceSeconds))],
            [.. session.Feed.Select(e => ToDto(e, startMs))],
            ToInteraction(session, rules));
    }

    private static InteractionDto ToInteraction(LiveSession session, RaceRules rules) => new(
        Math.Min(session.CrowdLikes, session.CrowdLikeGoal),
        session.CrowdLikeGoal,
        session.IsCrowdBoosting,
        session.Race.IsFinalSprint,
        session.Spotlight is { } spotlight ? new SpotlightDto(spotlight.PlayerId.ToString(), spotlight.Tier) : null,
        [.. session.Race.TopSupporters(SupporterCount).Select(r => new SupporterDto(r.Player.Username, r.Diamonds))],
        new GuideDto(
            rules.LikesPerBoost,
            rules.BigGiftDiamonds,
            rules.LegendaryGiftDiamonds,
            rules.FinalSprintFactor));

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
            racer.IsBoosting,
            racer.IsGold,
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
        entry.GiftName is null ? null : new GiftSummary(entry.GiftName, entry.GiftCount, entry.Tier));
}

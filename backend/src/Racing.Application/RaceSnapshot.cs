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
    int? Viewers = null,
    string? Circuit = null,
    string? CircuitName = null,
    IReadOnlyList<TrackItemDto>? Items = null);

/// <param name="Fall">Segundos que tarda en caer, si es un meteorito.</param>
public sealed record TrackItemDto(int Id, TrackItemKind Kind, double Distance, int Lane, double Fall);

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
    double? FinishTime,
    int Lane = 2,
    int Energy = 0,
    int Damage = 0,
    bool Shield = false,
    bool Airborne = false,
    bool Spinning = false);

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
            ToInteraction(session, rules),
            Circuit: race.CircuitId,
            CircuitName: race.CircuitName,
            Items: [.. race.Items.All.Select(i =>
                new TrackItemDto(i.Id, i.Kind, Math.Round(i.Distance, 1), i.Lane, Math.Round(Math.Max(0, i.FallSeconds), 2)))]);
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
            finished ? raceSeconds : null,
            racer.Lane,
            (int)racer.Energy,
            (int)racer.Damage,
            racer.ShieldSeconds > 0,
            racer.AirSeconds > 0,
            racer.SpinSeconds > 0);
    }

    private static RacerStatus StatusOf(RacePlayer racer, RaceStatus race) => race switch
    {
        RaceStatus.Finished => RacerStatus.Finished,
        _ when !racer.Player.IsConnected => RacerStatus.Disconnected,
        RaceStatus.Running => RacerStatus.Racing,
        _ => RacerStatus.Ready,
    };

    public static FeedEntryDto ToDto(this FeedEntry entry, long startMs) => new(
        $"{startMs}-{entry.Id}",
        entry.Type,
        entry.Username,
        entry.GiftName is null ? null : new GiftSummary(entry.GiftName, entry.GiftCount, entry.Tier));
}

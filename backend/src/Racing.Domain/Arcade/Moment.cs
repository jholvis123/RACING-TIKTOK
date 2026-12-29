namespace Racing.Domain.Arcade;

/// <summary>Prioridad con la que Luna lo cuenta. El número menor va antes.</summary>
public enum MomentPriority
{
    Emergency = 1,
    RoundEnd = 2,
    BigGift = 3,
    Elimination = 4,
    Highlight = 5,
    Chatter = 6,
}

public enum MomentKind
{
    Welcome,
    RoundSoon,
    RoundStarted,
    BigGift,
    Winner,
    CollectiveWin,
    CollectiveLoss,
    LeaderChanged,
    Overtake,
    Crash,
    Ability,
    FinalSprint,
    WaveStarted,
    WaveCleared,
    BossArrived,
    BossDefeated,
    TeamInDanger,
    BarricadeBroken,
    PlayerDown,
    PlayerRescued,
    PlayerRose,
    SupplyDrop,
    HordeEvent,
    ZoneMoves,
    PlayerInDanger,
    Eliminated,
    HazardSoon,
    LastThree,
}

/// <summary>Algo que ha ocurrido de verdad en el motor y que Luna puede contar.</summary>
public sealed record Moment(
    MomentKind Kind, MomentPriority Priority, string? Name = null, string? Other = null, int Amount = 0, string? Detail = null);

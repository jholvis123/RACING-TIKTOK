using Racing.Domain;

namespace Racing.Infrastructure.Entities;

internal sealed class SessionEntity
{
    public required string Id { get; init; }
    public DateTimeOffset CreatedAt { get; init; }
}

/// <summary>Espectador, común a todas las sesiones.</summary>
internal sealed class PlayerEntity
{
    public long Id { get; init; }
    public required string Provider { get; init; }
    public required string ExternalId { get; init; }
    public required string Username { get; set; }
    public DateTimeOffset FirstSeenAt { get; init; }
    public DateTimeOffset LastSeenAt { get; set; }
}

internal sealed class RaceEntity
{
    public Guid Id { get; init; }
    public required string SessionId { get; init; }
    public int Number { get; init; }
    public required string Name { get; init; }
    public RaceStatus Status { get; set; }
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? FinishedAt { get; set; }
    public List<ResultEntity> Results { get; } = [];
}

/// <summary>Puesto final de un espectador en una carrera.</summary>
internal sealed class ResultEntity
{
    public Guid RaceId { get; init; }
    public long PlayerId { get; init; }
    public PlayerEntity Player { get; init; } = null!;
    public int Position { get; init; }

    /// <summary>Nombre que tenía al terminar la carrera.</summary>
    public required string Username { get; init; }
    public double Distance { get; init; }
}

/// <summary>Suceso procesado. No guarda el texto de los comentarios.</summary>
internal sealed class EventEntity
{
    public long Id { get; init; }
    public required string SessionId { get; init; }
    public required string Provider { get; init; }
    public required string EventId { get; init; }
    public LiveEventType Type { get; init; }
    public long PlayerId { get; init; }
    public PlayerEntity Player { get; init; } = null!;
    public Guid? RaceId { get; init; }
    public DateTimeOffset Timestamp { get; init; }
    public DateTimeOffset ReceivedAt { get; init; }
    public string? GiftId { get; init; }
    public string? GiftName { get; init; }
    public int? GiftDiamonds { get; init; }

    /// <summary>En una racha, total acumulado hasta este aviso.</summary>
    public int? GiftCount { get; init; }
    public string? StreakId { get; init; }
}

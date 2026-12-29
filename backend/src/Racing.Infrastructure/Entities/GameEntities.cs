using Racing.Domain.Arcade;

namespace Racing.Infrastructure.Entities;

/// <summary>Partida terminada de zombis o de la isla. Las carreras tienen sus propias tablas.</summary>
internal sealed class RoundEntity
{
    public Guid Id { get; init; }
    public required string SessionId { get; init; }
    public GameKind Game { get; init; }
    public int Number { get; init; }
    public DateTimeOffset StartedAt { get; init; }
    public DateTimeOffset FinishedAt { get; init; }

    /// <summary>En un juego cooperativo, si el equipo ganó.</summary>
    public bool? Won { get; init; }
    public List<RoundResultEntity> Results { get; } = [];
}

internal sealed class RoundResultEntity
{
    public Guid RoundId { get; init; }
    public RoundEntity Round { get; init; } = null!;
    public long PlayerId { get; init; }
    public required PlayerEntity Player { get; init; }
    public required string Username { get; init; }
    public int Position { get; init; }
    public int Score { get; init; }
    public bool Survived { get; init; }
}

/// <summary>Ajustes de un juego. JSON: siempre se leen y guardan enteros.</summary>
internal sealed class GameSettingsEntity
{
    public required string SessionId { get; init; }
    public GameKind Game { get; init; }
    public required string Json { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

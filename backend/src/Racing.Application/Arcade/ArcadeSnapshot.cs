using Racing.Domain;
using Racing.Domain.Arcade;
using Racing.Domain.Arcade.Arena;
using Racing.Domain.Arcade.Zombies;

namespace Racing.Application.Arcade;

/// <summary>Estado completo de una partida en un instante. Con uno solo, la pantalla se pone al día.</summary>
public sealed record ArcadeSnapshot(
    GameKind Game,
    Guid RoundId,
    int Number,
    RoundStatus Status,
    long ServerTimeMs,
    double RemainingSeconds,
    IReadOnlyList<FighterDto> Fighters,
    IReadOnlyList<FeedEntryDto> RecentEvents,
    int? Viewers,
    bool? Won,
    ZombieWorldDto? Zombies,
    ArenaWorldDto? Arena);

/// <param name="Look">Aspecto, de 0 a 999.</param>
/// <param name="Class">Clase, solo en los zombis.</param>
/// <param name="Target">Zombi al que dispara.</param>
public sealed record FighterDto(
    string Id,
    string Username,
    string Color,
    int Look,
    bool Bot,
    double X,
    double Z,
    double Heading,
    double Health,
    double Energy,
    double Shield,
    FighterStatus Status,
    GameCommand? Action,
    int Score,
    int Position,
    bool Power,
    bool Hidden,
    bool Airborne,
    double Speed,
    SurvivorClass? Class = null,
    int? Level = null,
    int? Ammo = null,
    int? Target = null,
    int Kills = 0);

public sealed record ZombieWorldDto(
    int Wave,
    int Waves,
    int Remaining,
    double BreakSeconds,
    double BaseHealth,
    bool Foggy,
    IReadOnlyList<ZombieDto> Zombies,
    IReadOnlyList<BarricadeDto> Barricades,
    IReadOnlyList<PointDto> Supplies,
    IReadOnlyList<PointDto> Turrets);

public sealed record ZombieDto(int Id, ZombieKind Kind, double X, double Z, double Health, bool Attacking);

public sealed record BarricadeDto(double X, double Health);

public sealed record PointDto(int Id, double X, double Z);

public sealed record ZoneDto(double X, double Z, double Radius);

public sealed record HazardDto(int Id, HazardKind Kind, double X, double Z, double Radius, double Warning);

public sealed record ArenaWorldDto(
    int Alive, ZoneDto Zone, ZoneDto NextZone, IReadOnlyList<HazardDto> Hazards, IReadOnlyList<PointDto> Crates);

internal static class ArcadeSnapshotMapper
{
    public static ArcadeSnapshot ToSnapshot(this IArcadeSession session, long startMs, int? viewers) => new(
        session.Game,
        session.RoundId,
        session.Number,
        session.Status,
        startMs + (long)Math.Round(session.ElapsedSeconds * 1000),
        Math.Round(session.RemainingSeconds, 1),
        [.. session.Ranking.Select(ToDto)],
        [.. session.Feed.Select(e => e.ToDto(startMs))],
        viewers,
        session.Result?.Won,
        (session as ZombieSession)?.ToWorld(),
        (session as ArenaSession)?.ToWorld());

    private static FighterDto ToDto(Fighter f)
    {
        var survivor = f as Survivor;
        var islander = f as Islander;
        return new FighterDto(
            f.Id.ToString(),
            f.Username,
            f.Color,
            f.Look,
            f.IsBot,
            Round(f.X),
            Round(f.Z),
            Round(f.Heading),
            Math.Round(100 * f.Health / f.MaxHealth),
            Math.Round(f.Energy),
            Math.Round(f.Shield),
            f.Status,
            f.Action,
            f.Score,
            f.Position,
            f.PowerSeconds > 0,
            (survivor?.HiddenSeconds ?? islander?.HiddenSeconds) > 0,
            islander?.AirSeconds > 0,
            Round(islander?.Speed ?? 0),
            survivor?.Class,
            survivor?.Level,
            survivor?.Ammo,
            survivor?.TargetId is > 0 and var target ? target : null,
            survivor?.Kills ?? islander?.Eliminations ?? 0);
    }

    private static ZombieWorldDto ToWorld(this ZombieSession s) => new(
        s.Wave,
        s.Waves,
        s.Remaining,
        Math.Round(s.BreakRemaining, 1),
        Math.Round(100 * s.BaseHealth / ZombieSession.MaxBaseHealth),
        s.IsFoggy,
        [.. s.Zombies.Select(z => new ZombieDto(
            z.Id, z.Kind, Round(z.X), Round(z.Z), Math.Round(100 * z.Health / z.MaxHealth), z.IsAttacking))],
        [.. s.Barricades.Select(b => new BarricadeDto(b.X, Math.Round(100 * b.Health / b.MaxHealth)))],
        [.. s.Supplies.Select(p => new PointDto(p.Id, Round(p.X), Round(p.Z)))],
        [.. s.Turrets.Select(t => new PointDto(t.Id, t.X, 1.2))]);

    private static ArenaWorldDto ToWorld(this ArenaSession s) => new(
        s.AliveCount,
        new ZoneDto(Round(s.ZoneX), Round(s.ZoneZ), Round(s.ZoneRadius)),
        new ZoneDto(Round(s.NextX), Round(s.NextZ), Round(s.NextRadius)),
        [.. s.Hazards.Select(h => new HazardDto(h.Id, h.Kind, Round(h.X), Round(h.Z), h.Radius, Round(Math.Max(0, h.Warning))))],
        [.. s.Crates.Select(c => new PointDto(c.Id, Round(c.X), Round(c.Z)))]);

    private static double Round(double value) => Math.Round(value, 2);
}

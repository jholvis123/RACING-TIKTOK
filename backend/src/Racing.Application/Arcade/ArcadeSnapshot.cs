using System.Text.Json.Serialization;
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
    double CrowdHelp,
    bool Gifts,
    ZombieWorldDto? Zombies,
    ArenaWorldDto? Arena);

/// <summary>Los campos con valor por defecto no viajan: con cientos de personas, el estado ocupa la mitad.</summary>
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
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] SurvivorClass? Class = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int? Level = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int? Ammo = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int? Target = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int Kills = 0,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Active = false,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Weapon? Weapon = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int Fury = 0,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int Swing = 0,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Blow? Blow = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int Hurt = 0,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Blow? HurtBlow = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] string? HurtBy = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Floored = false);

public sealed record ZombieWorldDto(
    int Wave,
    int Waves,
    int Remaining,
    double BreakSeconds,
    double TeamHealth,
    bool Foggy,
    IReadOnlyList<ZombieDto> Zombies,
    IReadOnlyList<BarricadeDto> Barricades,
    IReadOnlyList<PointDto> Supplies,
    IReadOnlyList<PointDto> Turrets,
    IReadOnlyList<BlastDto> Blasts,
    PointDto Rally);

public sealed record ZombieDto(int Id, ZombieKind Kind, double X, double Z, double Health, bool Attacking, bool Rising);

public sealed record BarricadeDto(int Id, double X, double Z, double Angle, double Health);

public sealed record BlastDto(int Id, double X, double Z, double Radius);

public sealed record PointDto(int Id, double X, double Z);

public sealed record ZoneDto(double X, double Z, double Radius);

public sealed record HazardDto(int Id, HazardKind Kind, double X, double Z, double Radius, double Warning);

public sealed record ArenaWorldDto(
    int Alive,
    ZoneDto Zone,
    ZoneDto NextZone,
    IReadOnlyList<HazardDto> Hazards,
    IReadOnlyList<PointDto> Crates,
    IReadOnlyList<Knockout> Knockouts);

internal static class ArcadeSnapshotMapper
{
    /// <summary>De quienes están fuera solo hacen falta los primeros, para el podio. Con cientos ahorra media trama.</summary>
    private const int OutsShown = 5;

    public static ArcadeSnapshot ToSnapshot(this IArcadeSession session, long startMs, int? viewers) => new(
        session.Game,
        session.RoundId,
        session.Number,
        session.Status,
        startMs + (long)Math.Round(session.ElapsedSeconds * 1000),
        Math.Round(session.RemainingSeconds, 1),
        [.. session.Ranking.Where(f => f.Status != FighterStatus.Out || f.Position <= OutsShown).Select(ToDto)],
        [.. session.Feed.Select(e => e.ToDto(startMs))],
        viewers,
        session.Result?.Won,
        Math.Round(session.CrowdHelp, 2),
        session.Settings.GiftsEnabled,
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
            // Caído, la barra enseña cuánto falta para levantarse.
            Math.Round(100 * (survivor is { Status: FighterStatus.Down } ? survivor.Recovery : f.Health / f.MaxHealth)),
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
            survivor?.Kills ?? islander?.Eliminations ?? 0,
            f.ActiveSeconds > 0,
            survivor?.Weapon,
            (int)(survivor?.Fury ?? 0),
            islander?.Swings ?? 0,
            islander is { Swings: > 0 } ? islander.Blow : null,
            islander?.Hurts ?? 0,
            islander is { Hurts: > 0 } ? islander.HurtBlow : null,
            islander?.HurtById?.ToString(),
            islander?.FloorSeconds > 0);
    }

    private static ZombieWorldDto ToWorld(this ZombieSession s) => new(
        s.Wave,
        s.Waves,
        s.Remaining,
        Math.Round(s.BreakRemaining, 1),
        Math.Round(100 * s.TeamHealth),
        s.IsFoggy,
        [.. s.Zombies.Select(z => new ZombieDto(
            z.Id, z.Kind, Round(z.X), Round(z.Z), Math.Ceiling(100 * z.Health / z.MaxHealth), z.IsAttacking, z.RiseSeconds > 0))],
        [.. s.Barricades.Select(b => new BarricadeDto(
            b.Id, Round(b.X), Round(b.Z), Round(b.Angle), Math.Round(100 * b.Health / b.MaxHealth)))],
        [.. s.Supplies.Select(p => new PointDto(p.Id, Round(p.X), Round(p.Z)))],
        [.. s.Turrets.Select(t => new PointDto(t.Id, Round(t.X), Round(t.Z)))],
        [.. s.Blasts.Select(b => new BlastDto(b.Id, Round(b.X), Round(b.Z), b.Radius))],
        new PointDto(0, Round(s.RallyX), Round(s.RallyZ)));

    private static ArenaWorldDto ToWorld(this ArenaSession s) => new(
        s.AliveCount,
        new ZoneDto(Round(s.ZoneX), Round(s.ZoneZ), Round(s.ZoneRadius)),
        new ZoneDto(Round(s.NextX), Round(s.NextZ), Round(s.NextRadius)),
        [.. s.Hazards.Select(h => new HazardDto(h.Id, h.Kind, Round(h.X), Round(h.Z), h.Radius, Round(Math.Max(0, h.Warning))))],
        [.. s.Crates.Select(c => new PointDto(c.Id, Round(c.X), Round(c.Z)))],
        [.. s.Knockouts]);

    private static double Round(double value) => Math.Round(value, 2);
}

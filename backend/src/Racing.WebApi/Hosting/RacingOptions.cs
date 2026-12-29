using Racing.Application;
using Racing.Domain;
using Racing.Domain.Arcade;
using Racing.WebApi.Luna;

namespace Racing.WebApi.Hosting;

/// <summary>Sección «Racing» de la configuración.</summary>
public sealed class RacingOptions
{
    private const int MinKeyLength = 32;

    public string[] Sessions { get; init; } = [];
    public int SnapshotsPerSecond { get; init; } = 10;

    /// <summary>Permite iniciar y finalizar carreras. Sin ella se rechazan todas las órdenes.</summary>
    public string? AdminKey { get; init; }

    /// <summary>Permite ver las carreras. Solo puede faltar en desarrollo, donde el acceso queda abierto.</summary>
    public string? ScreenKey { get; init; }

    /// <summary>Permite al Bridge enviar sucesos, y nada más. Sin ella no se acepta ninguno.</summary>
    public string? BridgeKey { get; init; }

    /// <summary>Días sin aparecer tras los que se borran los datos de un espectador. Cero los conserva siempre.</summary>
    public int RetentionDays { get; init; } = 3;

    public RaceRules Rules { get; init; } = new();

    /// <summary>Juego con el que arranca el servidor.</summary>
    public GameKind FirstGame { get; init; } = GameKind.Racing;

    /// <summary>Ajustes de fábrica de zombis y de la isla. Los cambios del panel se guardan aparte.</summary>
    public Dictionary<GameKind, GameSettings> Games { get; init; } = [];
    public LunaOptions Luna { get; init; } = new();

    /// <summary>Permite el simulador fuera de desarrollo, para ensayar antes de emitir. Exige la clave de administración.</summary>
    public bool Simulator { get; init; }

    /// <summary>Los ajustes de las carreras salen de sus reglas: hay una sola fuente.</summary>
    public IReadOnlyDictionary<GameKind, GameSettings> GameDefaults() => new Dictionary<GameKind, GameSettings>
    {
        [GameKind.Racing] = new()
        {
            CountdownSeconds = Rules.CountdownSeconds,
            RoundSeconds = Rules.RaceSeconds,
            ResultsSeconds = Rules.ResultsSeconds,
            AutoStart = Rules.AutoStart,
            MaxPlayers = Rules.MaxRacers,
            MinFighters = 0,
            InactiveSeconds = Rules.InactiveSeconds,
            BigGiftDiamonds = Rules.BigGiftDiamonds,
            LegendaryGiftDiamonds = Rules.LegendaryGiftDiamonds,
        },
        [GameKind.Zombies] = Games.GetValueOrDefault(GameKind.Zombies) ?? new() { RoundSeconds = 420, MinFighters = 6 },
        [GameKind.Arena] = Games.GetValueOrDefault(GameKind.Arena) ?? new() { MinFighters = 12 },
    };

    public void EnsureValid(bool isDevelopment)
    {
        if (Sessions.Length == 0 || Sessions.Any(id => !IsSessionId(id)))
        {
            throw new InvalidOperationException("Racing:Sessions debe contener sesiones con nombres válidos.");
        }
        var keys = new[] { AdminKey, ScreenKey, BridgeKey }.Where(key => !string.IsNullOrEmpty(key)).ToArray();
        if (keys.Any(key => key!.Length < MinKeyLength))
        {
            throw new InvalidOperationException(
                $"Racing:AdminKey, Racing:ScreenKey y Racing:BridgeKey deben tener al menos {MinKeyLength} caracteres.");
        }
        if (keys.Distinct().Count() != keys.Length)
        {
            throw new InvalidOperationException("Las claves de Racing deben ser distintas: cada una da un permiso diferente.");
        }
        if (string.IsNullOrEmpty(ScreenKey) && !isDevelopment)
        {
            throw new InvalidOperationException("Falta Racing:ScreenKey: sin ella cualquiera vería las carreras.");
        }
        Luna.EnsureValid();
        foreach (var (game, settings) in Games)
        {
            if (settings.Problem() is { } problem)
            {
                throw new InvalidOperationException($"Racing:Games:{game}: {problem}");
            }
        }
        if (RetentionDays is < 0 or > 3650)
        {
            throw new InvalidOperationException("Racing:RetentionDays debe estar entre 0 y 3650.");
        }
        if (SnapshotsPerSecond is < 1 or > 20)
        {
            throw new InvalidOperationException("Racing:SnapshotsPerSecond debe estar entre 1 y 20.");
        }
    }

    private static bool IsSessionId(string id) =>
        !string.IsNullOrWhiteSpace(id) && id.Trim() == id && id.Length <= SessionRegistry.MaxSessionIdLength;
}

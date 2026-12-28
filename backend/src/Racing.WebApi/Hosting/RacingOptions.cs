using Racing.Application;
using Racing.Domain;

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
    public int RetentionDays { get; init; } = 90;

    public RaceRules Rules { get; init; } = new();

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

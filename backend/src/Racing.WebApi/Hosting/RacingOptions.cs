using Racing.Application;
using Racing.Domain;

namespace Racing.WebApi.Hosting;

/// <summary>Sección «Racing» de la configuración.</summary>
public sealed class RacingOptions
{
    private const int MinAdminKeyLength = 32;

    public string[] Sessions { get; init; } = [];
    public int SnapshotsPerSecond { get; init; } = 10;

    /// <summary>
    /// Clave de las operaciones administrativas. Se define fuera del repositorio; sin ella se rechazan todas.
    /// </summary>
    public string? AdminKey { get; init; }
    public RaceRules Rules { get; init; } = new();

    public void EnsureValid()
    {
        if (Sessions.Length == 0 || Sessions.Any(id => !IsSessionId(id)))
        {
            throw new InvalidOperationException("Racing:Sessions debe contener sesiones con nombres válidos.");
        }
        if (AdminKey is { Length: > 0 and < MinAdminKeyLength })
        {
            throw new InvalidOperationException($"Racing:AdminKey debe tener al menos {MinAdminKeyLength} caracteres.");
        }
        if (SnapshotsPerSecond is < 1 or > 20)
        {
            throw new InvalidOperationException("Racing:SnapshotsPerSecond debe estar entre 1 y 20.");
        }
    }

    private static bool IsSessionId(string id) =>
        !string.IsNullOrWhiteSpace(id) && id.Trim() == id && id.Length <= SessionRegistry.MaxSessionIdLength;
}

using Racing.Domain;

namespace Racing.WebApi.Hosting;

/// <summary>Sección «Racing» de la configuración.</summary>
public sealed class RacingOptions
{
    public string[] Sessions { get; init; } = [];
    public int SnapshotsPerSecond { get; init; } = 10;
    public RaceRules Rules { get; init; } = new();

    public void EnsureValid()
    {
        if (Sessions.Length == 0 || Sessions.Any(string.IsNullOrWhiteSpace))
        {
            throw new InvalidOperationException("Racing:Sessions debe contener al menos una sesión.");
        }
        if (SnapshotsPerSecond is < 1 or > 20)
        {
            throw new InvalidOperationException("Racing:SnapshotsPerSecond debe estar entre 1 y 20.");
        }
    }
}

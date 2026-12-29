namespace Racing.Domain;

/// <param name="Length">Metros por vuelta.</param>
/// <param name="Curvature">Curvatura (1/m) en puntos equidistantes, empezando en la salida.</param>
public sealed record TrackData(double Length, IReadOnlyList<double> Curvature, string Id = "clasico", string Name = "Circuito clásico");

/// <summary>Velocidad máxima en cada punto para poder tomar las curvas que vienen.</summary>
public sealed class SpeedProfile
{
    private readonly double[] limits;
    private readonly double spacing;

    public SpeedProfile(TrackData track, RaceRules rules)
    {
        if (track.Length <= 0 || track.Curvature.Count == 0)
        {
            throw new ArgumentException("El circuito no tiene datos.", nameof(track));
        }
        Length = track.Length;
        spacing = track.Length / track.Curvature.Count;
        limits = [.. track.Curvature.Select(c => Math.Sqrt(rules.Grip / Math.Max(Math.Abs(c), 1e-6)))];

        // Dos vueltas hacia atrás: la frenada de la primera curva también afecta al final de la vuelta.
        for (var i = 2 * limits.Length - 1; i >= 0; i--)
        {
            var next = limits[(i + 1) % limits.Length];
            ref var current = ref limits[i % limits.Length];
            current = Math.Min(current, Math.Sqrt(next * next + 2 * rules.Braking * spacing));
        }
    }

    /// <summary>Metros por vuelta.</summary>
    public double Length { get; }

    public double LimitAt(double distance) => limits[(int)(distance / spacing) % limits.Length];
}

using System.Text.Json;

namespace Racing.Domain.Arcade.Zombies;

/// <summary>Pueblo por el que se mueven todos. Los obstáculos son círculos: rodearlos no exige buscar rutas.</summary>
public sealed class TownMap
{
    private readonly (double X, double Z, double Radius)[] obstacles;

    private TownMap(Layout layout)
    {
        Radius = layout.Radius;
        obstacles =
        [
            .. layout.Houses.Select(h => (h[0], h[1], layout.HouseRadius)),
            .. layout.Cars.Select(c => (c[0], c[1], layout.CarRadius)),
        ];
    }

    private sealed record Layout(double Radius, double HouseRadius, double CarRadius, double[][] Houses, double[][] Cars);

    public static TownMap Default { get; } = Load();

    /// <summary>Metros del centro al límite.</summary>
    public double Radius { get; }

    /// <summary>Saca un punto de las casas, de los coches y de fuera del pueblo.</summary>
    /// <param name="body">Radio de quien se mueve.</param>
    public (double X, double Z) Clear(double x, double z, double body)
    {
        foreach (var o in obstacles)
        {
            var (dx, dz) = (x - o.X, z - o.Z);
            var reach = o.Radius + body;
            var squared = dx * dx + dz * dz;
            if (squared >= reach * reach)
            {
                continue;
            }
            var distance = Math.Sqrt(squared);
            // Justo en el centro cualquier salida vale.
            (dx, dz) = distance < 1e-6 ? (1, 0) : (dx / distance, dz / distance);
            (x, z) = (o.X + dx * reach, o.Z + dz * reach);
        }
        var fromCenter = Math.Sqrt(x * x + z * z);
        return fromCenter > Radius ? (x * Radius / fromCenter, z * Radius / fromCenter) : (x, z);
    }

    /// <summary>
    /// Desvía un rumbo que chocaría de frente con un obstáculo: sin esto, quien camina hacia el centro de una
    /// casa se quedaría empujando la pared.
    /// </summary>
    public (double X, double Z) Around(double x, double z, double dirX, double dirZ, double body)
    {
        foreach (var o in obstacles)
        {
            var (dx, dz) = (o.X - x, o.Z - z);
            var reach = o.Radius + body + 0.7;
            var ahead = dx * dirX + dz * dirZ;
            if (ahead <= 0 || dx * dx + dz * dz > (reach + 0.6) * (reach + 0.6))
            {
                continue;
            }
            var side = dx * dirZ - dz * dirX;
            if (Math.Abs(side) >= reach)
            {
                continue;
            }
            // Por la tangente, hacia el lado que menos rodea.
            var distance = Math.Max(1e-6, Math.Sqrt(dx * dx + dz * dz));
            var (nx, nz) = (dx / distance, dz / distance);
            return side >= 0 ? (-nz, nx) : (nz, -nx);
        }
        return (dirX, dirZ);
    }

    private static TownMap Load()
    {
        using var stream = typeof(TownMap).Assembly.GetManifestResourceStream("town-map.json")
            ?? throw new InvalidOperationException("Falta town-map.json.");
        var layout = JsonSerializer.Deserialize<Layout>(stream, JsonSerializerOptions.Web);
        return new TownMap(layout ?? throw new InvalidOperationException("town-map.json está vacío."));
    }
}

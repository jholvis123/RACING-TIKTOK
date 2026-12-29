namespace Racing.Domain;

public enum TrackItemKind
{
    /// <summary>Zona de aceleración.</summary>
    Boost,
    Oil,
    Rock,
    Ramp,

    /// <summary>Cae del cielo y luego queda como roca.</summary>
    Meteor,
}

/// <summary>Algo sobre la pista, en un carril y a una distancia de la salida.</summary>
public sealed class TrackItem(int id, TrackItemKind kind, double distance, int lane)
{
    public int Id { get; } = id;
    public TrackItemKind Kind { get; internal set; } = kind;

    /// <summary>Metros desde la salida, dentro de la vuelta.</summary>
    public double Distance { get; } = distance;
    public int Lane { get; } = lane;

    /// <summary>Meteorito: segundos que tarda en caer.</summary>
    public double FallSeconds { get; internal set; }

    /// <summary>Segundos que sigue en la pista; nulo si es fijo.</summary>
    internal double? LifeSeconds { get; set; }
}

/// <summary>Obstáculos y ayudas de una carrera. La misma carrera los coloca siempre igual.</summary>
public sealed class TrackItems
{
    public const int Lanes = 5;
    private const double Spacing = 42;
    private const double ClearStart = 90;
    private const double MeteorFall = 2.6;
    private const double RockLife = 14;
    private readonly double length;
    private readonly List<TrackItem> items = [];
    private readonly Random dice;
    private int ids;
    private double meteorIn = 26;

    internal TrackItems(double length, int raceNumber, bool enabled)
    {
        this.length = length;
        dice = new Random(raceNumber);
        for (var at = ClearStart; enabled && at < length - 25; at += Spacing * (0.8 + 0.5 * dice.NextDouble()))
        {
            var first = dice.Next(Lanes);
            Add(Pick(), at, first);
            // A veces dos carriles a la vez; siempre queda sitio para pasar.
            if (dice.NextDouble() < 0.45)
            {
                Add(Pick(), at, (first + 1 + dice.Next(Lanes - 1)) % Lanes);
            }
        }
    }

    public IReadOnlyList<TrackItem> All => items;

    /// <summary>Lo que un coche pisa al avanzar de un punto a otro por su carril.</summary>
    internal TrackItem? Crossed(double from, double to, int lane)
    {
        if (to <= from)
        {
            return null;
        }
        var start = from % length;
        foreach (var item in items)
        {
            if (item.Lane != lane || item.Kind == TrackItemKind.Meteor)
            {
                continue;
            }
            var ahead = item.Distance - start;
            if (ahead < 0)
            {
                ahead += length;
            }
            if (ahead > 0 && ahead <= to - from)
            {
                return item;
            }
        }
        return null;
    }

    /// <returns>Meteoritos que acaban de caer.</returns>
    internal IReadOnlyList<TrackItem> Step(double dt, double leaderDistance)
    {
        if (items.Count > 0 && (meteorIn -= dt) <= 0)
        {
            meteorIn = 24 + 10 * dice.NextDouble();
            for (var i = 0; i < 4; i++)
            {
                var item = Add(TrackItemKind.Meteor, (leaderDistance + 45 + 130 * dice.NextDouble()) % length, dice.Next(Lanes));
                item.FallSeconds = MeteorFall + i * 0.35;
            }
        }
        List<TrackItem> landed = [];
        foreach (var item in items)
        {
            if (item.Kind == TrackItemKind.Meteor && (item.FallSeconds -= dt) <= 0)
            {
                item.FallSeconds = 0;
                item.Kind = TrackItemKind.Rock;
                item.LifeSeconds = RockLife;
                landed.Add(item);
            }
            else if (item.LifeSeconds is { } life)
            {
                item.LifeSeconds = life - dt;
            }
        }
        items.RemoveAll(i => i.LifeSeconds <= 0);
        return landed;
    }

    internal double Gap(double a, double b)
    {
        var gap = Math.Abs(a % length - b % length);
        return Math.Min(gap, length - gap);
    }

    private TrackItemKind Pick() => dice.NextDouble() switch
    {
        < 0.34 => TrackItemKind.Boost,
        < 0.62 => TrackItemKind.Oil,
        < 0.8 => TrackItemKind.Rock,
        _ => TrackItemKind.Ramp,
    };

    private TrackItem Add(TrackItemKind kind, double at, int lane)
    {
        var item = new TrackItem(++ids, kind, at, lane);
        items.Add(item);
        return item;
    }
}

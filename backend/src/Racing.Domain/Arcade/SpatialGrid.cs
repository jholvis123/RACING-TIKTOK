namespace Racing.Domain.Arcade;

/// <summary>Cuadrícula para encontrar vecinos sin comparar a todos con todos.</summary>
internal sealed class SpatialGrid<T>(double cell, Func<T, (double X, double Z)> at)
{
    private const int Side = 72;
    private readonly List<T>?[] cells = new List<T>?[Side * Side];
    private readonly List<int> used = [];

    public void Fill(IEnumerable<T> items)
    {
        foreach (var index in used)
        {
            cells[index]!.Clear();
        }
        used.Clear();
        foreach (var item in items)
        {
            var (x, z) = at(item);
            var index = Column(x) * Side + Column(z);
            var bucket = cells[index] ??= [];
            if (bucket.Count == 0)
            {
                used.Add(index);
            }
            bucket.Add(item);
        }
    }

    /// <summary>Quienes están en la casilla de un punto o en las que la rodean.</summary>
    public IEnumerable<T> Near(double x, double z)
    {
        var (column, row) = (Column(x), Column(z));
        for (var i = Math.Max(0, column - 1); i <= Math.Min(Side - 1, column + 1); i++)
        {
            for (var j = Math.Max(0, row - 1); j <= Math.Min(Side - 1, row + 1); j++)
            {
                if (cells[i * Side + j] is { } bucket)
                {
                    foreach (var item in bucket)
                    {
                        yield return item;
                    }
                }
            }
        }
    }

    private int Column(double value) => Math.Clamp((int)Math.Floor(value / cell) + Side / 2, 0, Side - 1);
}

namespace Racing.Domain;

/// <summary>A quién sigue la cámara por un regalo grande.</summary>
public sealed record Spotlight(PlayerId PlayerId, GiftTier Tier);

/// <summary>Turnos de cámara. Un regalo mayor pasa delante de los que esperan, pero no corta al actual.</summary>
internal sealed class SpotlightQueue
{
    private const int Capacity = 10;
    private readonly List<(Spotlight Spotlight, double Seconds)> turns = [];

    public Spotlight? Current => turns.Count > 0 ? turns[0].Spotlight : null;

    public void Add(Spotlight spotlight, double seconds)
    {
        var next = turns.FindIndex(Math.Min(1, turns.Count), t => t.Spotlight.Tier < spotlight.Tier);
        turns.Insert(next < 0 ? turns.Count : next, (spotlight, seconds));
        if (turns.Count > Capacity)
        {
            turns.RemoveAt(turns.Count - 1);
        }
    }

    public void Step(double dt, Func<PlayerId, bool> isRacing)
    {
        turns.RemoveAll(t => !isRacing(t.Spotlight.PlayerId));
        if (turns.Count == 0)
        {
            return;
        }
        turns[0] = (turns[0].Spotlight, turns[0].Seconds - dt);
        if (turns[0].Seconds <= 0)
        {
            turns.RemoveAt(0);
        }
    }

    public void Clear() => turns.Clear();
}

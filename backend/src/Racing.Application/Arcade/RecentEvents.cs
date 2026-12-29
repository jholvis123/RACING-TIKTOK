using Racing.Domain;

namespace Racing.Application.Arcade;

/// <summary>
/// Memoria acotada de lo recibido, común a los tres juegos: descarta repetidos y calcula las unidades nuevas
/// de una racha.
/// </summary>
internal sealed class RecentEvents
{
    private const int Capacity = 20_000;
    private const int MaxAudience = 1000;
    private readonly Dictionary<string, int> seen = [];
    private readonly Queue<string> order = new();
    private readonly Dictionary<PlayerId, LiveEvent> audience = [];

    /// <returns>Cero si ya se conocía o no aporta nada.</returns>
    public int NewUnits(LiveEvent e)
    {
        // Los likes llegan a cientos: harían olvidar los regalos, y su repetición apenas importa.
        if (e.Type != LiveEventType.Like && !Raise($"{e.Provider}|{e.EventId}", 1, out _))
        {
            return 0;
        }
        Remember(e);
        if (e.Gift is not { } gift)
        {
            return 1;
        }
        if (gift.StreakId is null)
        {
            return gift.Count;
        }
        return Raise($"{e.PlayerId}|{gift.Id}|{gift.StreakId}", gift.Count, out var before) ? gift.Count - before : 0;
    }

    /// <summary>Quien ha dado señales desde entonces, como si acabara de entrar.</summary>
    public IReadOnlyList<LiveEvent> Audience(DateTimeOffset since) =>
        [.. audience.Values
            .Where(e => e.Type != LiveEventType.Leave && e.Timestamp >= since)
            .OrderBy(e => e.Timestamp)
            .Select(e => e with { Type = LiveEventType.Join, Gift = null, Likes = 0, Comment = null })];

    public void ForgetAudience() => audience.Clear();

    private void Remember(LiveEvent e)
    {
        audience[e.PlayerId] = e;
        if (audience.Count > MaxAudience)
        {
            audience.Remove(audience.MinBy(a => a.Value.Timestamp).Key);
        }
    }

    private bool Raise(string key, int value, out int before)
    {
        if (!seen.TryGetValue(key, out before))
        {
            order.Enqueue(key);
            if (order.Count > Capacity)
            {
                seen.Remove(order.Dequeue());
            }
        }
        if (value <= before)
        {
            return false;
        }
        seen[key] = value;
        return true;
    }
}

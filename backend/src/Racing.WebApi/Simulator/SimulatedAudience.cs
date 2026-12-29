using Racing.Domain;
using Racing.Domain.Arcade;

namespace Racing.WebApi.Simulator;

/// <summary>Público ficticio de una sesión. Solo fabrica sucesos: las reglas las aplica el motor.</summary>
public sealed class SimulatedAudience(Random random, TimeProvider clock)
{
    private const string Provider = "simulador";
    private readonly List<string> connected = [];
    private readonly List<string> disconnected = [];
    private readonly string run = Guid.NewGuid().ToString("N")[..8];
    private int viewers;
    private int events;
    private LiveEvent? last;

    public IEnumerable<LiveEvent> Join(int count) =>
        Enumerable.Range(0, count).Select(_ =>
        {
            var id = $"{++viewers:D3}";
            connected.Add(id);
            return Create(LiveEventType.Join, id);
        });

    /// <summary>Un espectador presente vuelve a anunciar su entrada: no debe recibir otro coche.</summary>
    public IEnumerable<LiveEvent> JoinAgain() => FromAnyone(LiveEventType.Join);

    public IEnumerable<LiveEvent> Follow() => FromAnyone(LiveEventType.Follow);

    public IEnumerable<LiveEvent> Comment(string? text = null) =>
        FromAnyone(LiveEventType.Comment).Select(e => last = e with { Comment = text ?? "¡Qué buen LIVE!" });

    public IEnumerable<LiveEvent> Orders(GameKind game, int count) =>
        [.. Enumerable.Range(0, count).SelectMany(_ => Comment(random.GetItems(WordsOf(game), 1)[0]))];

    public IEnumerable<LiveEvent> Like(int count) =>
        FromAnyone(LiveEventType.Like).Select(e => last = e with { Likes = count });

    public IEnumerable<LiveEvent> SendGift(GiftSample gift, int count) =>
        FromAnyone(LiveEventType.Gift, gift.ToGift(count));

    /// <summary>Racha como la avisa TikTok: el mismo identificador y el total acumulado en cada aviso.</summary>
    public IEnumerable<LiveEvent> SendStreak(GiftSample gift, int count)
    {
        if (Pick(connected) is not { } id)
        {
            return [];
        }
        var streak = Guid.NewGuid().ToString("N");
        return Enumerable.Range(1, count)
            .Select(total => Create(LiveEventType.Gift, id, gift.ToGift(total) with { StreakId = streak }));
    }

    public IEnumerable<LiveEvent> Leave() => Transfer(LiveEventType.Leave, connected, disconnected);

    public IEnumerable<LiveEvent> Reconnect() => Transfer(LiveEventType.Join, disconnected, connected);

    /// <summary>Reenvía el último suceso tal cual: el motor debe ignorarlo.</summary>
    public IEnumerable<LiveEvent> RepeatLast() => last is null ? [] : [last];

    /// <summary>Actividad espontánea de un segundo de LIVE.</summary>
    public IEnumerable<LiveEvent> Improvise(GameKind game) =>
        Tap().Concat(ImproviseOne()).Concat(Orders(game, (connected.Count + random.Next(8)) / 8));

    private static string[] WordsOf(GameKind game) => game switch
    {
        GameKind.Racing => ["TURBO", "ESCUDO", "IZQUIERDA", "DERECHA", "SALTO", "REPARAR"],
        GameKind.Zombies => ["ATACAR", "ATACAR", "ATACAR", "DEFENDER", "CURAR", "RECARGAR", "RESCATAR", "RECOGER", "RECOGER", "REPARAR", "CORRER", "IZQUIERDA", "DERECHA"],
        _ => ["CORRER", "SALTAR", "IZQUIERDA", "DERECHA", "ESCONDERSE", "ATACAR", "ATACAR", "DEFENDER", "CURAR"],
    };

    /// <summary>Unos tocan mucho, otros poco y uno de cada cuatro nada.</summary>
    private IEnumerable<LiveEvent> Tap() =>
        [.. connected
            .Select((id, i) => (Id: id, Likes: i % 4 == 0 ? 0 : random.Next(i % 9 + 1)))
            .Where(tap => tap.Likes > 0)
            .Select(tap => Create(LiveEventType.Like, tap.Id) with { Likes = tap.Likes })];

    private IEnumerable<LiveEvent> ImproviseOne() => random.NextDouble() switch
    {
        < 0.25 => SendGift(GiftSample.Catalog[random.Next(2)], 1),
        < 0.32 => SendGift(GiftSample.Catalog[2 + random.Next(2)], 1),
        < 0.33 => SendGift(GiftSample.Catalog[^1], 1),
        < 0.45 => SendStreak(GiftSample.Catalog[0], random.Next(2, 6)),
        < 0.55 => Follow(),
        < 0.70 => Comment(),
        _ => [],
    };

    private IEnumerable<LiveEvent> FromAnyone(LiveEventType type, Gift? gift = null) =>
        Pick(connected) is { } id ? [Create(type, id, gift)] : [];

    private IEnumerable<LiveEvent> Transfer(LiveEventType type, List<string> from, List<string> to)
    {
        if (Pick(from) is not { } id)
        {
            return [];
        }
        from.Remove(id);
        to.Add(id);
        return [Create(type, id)];
    }

    private string? Pick(List<string> ids) => ids.Count == 0 ? null : ids[random.Next(ids.Count)];

    private LiveEvent Create(LiveEventType type, string id, Gift? gift = null) =>
        last = new LiveEvent
        {
            EventId = $"{run}-{++events}",
            Provider = Provider,
            Type = type,
            UserId = id,
            Username = $"demo_{id}",
            Timestamp = clock.GetUtcNow(),
            Gift = gift,
        };
}

using Racing.Domain;

namespace Racing.Tests;

internal static class TestData
{
    private static int events;

    public static readonly TrackData Straight = new(1000, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    public static RaceRules Rules => new() { GiftPoints = new Dictionary<string, double> { ["rosa"] = 10 } };

    public static LiveSession Session(RaceRules? rules = null, string id = "s1")
    {
        rules ??= Rules;
        return new LiveSession(id, rules, new SpeedProfile(Straight, rules));
    }

    public static LiveEvent Event(LiveEventType type, string user, Gift? gift = null, string? id = null) => new()
    {
        EventId = id ?? $"e{Interlocked.Increment(ref events)}",
        Provider = "test",
        Type = type,
        UserId = user,
        Username = $"@{user}",
        Timestamp = DateTimeOffset.UnixEpoch,
        Gift = gift,
    };

    public static PlayerId Id(string user) => new("test", user);

    public static EventOutcome Join(this LiveSession session, string user) =>
        session.Handle(Event(LiveEventType.Join, user));

    public static EventOutcome Give(this LiveSession session, string user, Gift gift, string? id = null) =>
        session.Handle(Event(LiveEventType.Gift, user, gift, id));

    public static Gift Rose(int count = 1, string? streak = null) => new("rosa", "Rosa", 1, count, streak);

    public static void Run(this LiveSession session, double seconds)
    {
        for (var i = 0; i < Math.Round(seconds / Race.StepSeconds); i++)
        {
            session.Step();
        }
    }

    public static RacePlayer Car(this LiveSession session, string user) =>
        session.Race.Find(Id(user)) ?? throw new InvalidOperationException($"{user} no tiene coche.");
}

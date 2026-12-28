using Racing.Domain;

namespace Racing.WebApi.Simulator;

/// <summary>Regalos de ejemplo. Los nombres y valores son de demostración, no los oficiales de TikTok.</summary>
public sealed record GiftSample(string Id, string Name, int Diamonds)
{
    public static readonly GiftSample[] Catalog =
    [
        new("5655", "Rosa", 1),
        new("demo-5", "Corazón", 5),
        new("demo-30", "Donut", 30),
        new("demo-100", "Corona", 100),
        new("demo-1000", "Galaxia", 1000),
    ];

    public Gift ToGift(int count) => new(Id, Name, Diamonds, count);
}

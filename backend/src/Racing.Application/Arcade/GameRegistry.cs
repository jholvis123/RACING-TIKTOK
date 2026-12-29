using System.Collections.Frozen;
using Racing.Domain.Arcade;

namespace Racing.Application.Arcade;

/// <summary>Los juegos de cada sesión. Se fijan al arrancar: un cliente no puede crear otros.</summary>
public sealed class GameRegistry(
    SessionRegistry sessions,
    IReadOnlyDictionary<GameKind, GameSettings> defaults,
    RaceJournal journal,
    ILunaLink luna,
    string? lunaScreen,
    TimeProvider clock)
{
    private readonly FrozenDictionary<string, GameHost> hosts = sessions.All.ToFrozenDictionary(
        s => s.Id, s => new GameHost(s, defaults, journal, luna, lunaScreen, clock));

    public IEnumerable<GameHost> All => hosts.Values;

    public GameHost? Find(string id) => hosts.GetValueOrDefault(id);
}

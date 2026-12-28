using System.Collections.Frozen;
using Racing.Domain;

namespace Racing.Application;

/// <summary>Sesiones disponibles. Se fijan al arrancar: un cliente no puede crear otras.</summary>
public sealed class SessionRegistry
{
    private readonly FrozenDictionary<string, SessionHost> sessions;

    public SessionRegistry(IEnumerable<string> ids, RaceRules rules, TrackData track, TimeProvider clock)
    {
        rules.EnsureValid();
        var profile = new SpeedProfile(track, rules);
        sessions = ids.ToFrozenDictionary(id => id, id => new SessionHost(id, rules, profile, clock.GetUtcNow()));
    }

    public IEnumerable<SessionHost> All => sessions.Values;

    public SessionHost? Find(string id) => sessions.GetValueOrDefault(id);
}

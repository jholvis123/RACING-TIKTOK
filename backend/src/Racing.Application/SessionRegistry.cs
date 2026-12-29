using System.Collections.Frozen;
using Racing.Domain;

namespace Racing.Application;

/// <summary>Sesiones disponibles. Se fijan al arrancar: un cliente no puede crear otras.</summary>
public sealed class SessionRegistry
{
    public const int MaxSessionIdLength = 64;

    private readonly FrozenDictionary<string, SessionHost> sessions;

    public SessionRegistry(
        IEnumerable<string> ids,
        RaceRules rules,
        TrackData track,
        RaceJournal journal,
        TimeProvider clock)
        : this(ids, rules, [track], journal, clock)
    {
    }

    /// <param name="tracks">Circuitos, en el orden en que se corren.</param>
    public SessionRegistry(
        IEnumerable<string> ids,
        RaceRules rules,
        IReadOnlyList<TrackData> tracks,
        RaceJournal journal,
        TimeProvider clock)
    {
        rules.EnsureValid();
        Circuits = [.. tracks.Select(t => new Circuit(t.Id, t.Name, t.Length, new SpeedProfile(t, rules)))];
        sessions = ids.ToFrozenDictionary(id => id, id => new SessionHost(id, rules, Circuits, journal, clock));
    }

    public IReadOnlyList<Circuit> Circuits { get; }

    public IEnumerable<SessionHost> All => sessions.Values;

    public SessionHost? Find(string id) => sessions.GetValueOrDefault(id);

    /// <summary>Sesión cuya carrera actual es la indicada.</summary>
    public SessionHost? FindByRace(Guid raceId) => All.FirstOrDefault(s => s.IsCurrent(raceId));
}

using Racing.Domain;

namespace Racing.Application;

/// <summary>Aviso puntual. Informa de un cambio; el estado completo está siempre en <see cref="RaceSnapshot"/>.</summary>
public abstract record RaceNotice(Guid RaceId);

public sealed record PlayerJoined(Guid RaceId, string PlayerId, string Username) : RaceNotice(RaceId);

/// <param name="Count">Unidades; en una racha, el total acumulado.</param>
/// <param name="BoostSeconds">Impulso que le queda por gastar, incluido este regalo.</param>
public sealed record PlayerBoosted(
    Guid RaceId,
    string PlayerId,
    string Username,
    string GiftName,
    int Count,
    double BoostSeconds) : RaceNotice(RaceId);

public sealed record RaceStarted(Guid RaceId, string RaceName, double DurationSeconds, int Participants)
    : RaceNotice(RaceId);

/// <param name="Results">Clasificación oficial completa: todos terminan a la vez, al agotarse el tiempo.</param>
public sealed record RaceFinished(Guid RaceId, string RaceName, IReadOnlyList<LeaderboardEntry> Results)
    : RaceNotice(RaceId);

/// <summary>Cambió alguno de los primeros puestos.</summary>
public sealed record LeaderboardUpdated(Guid RaceId, IReadOnlyList<LeaderboardEntry> Leaders) : RaceNotice(RaceId);

public sealed record LeaderboardEntry(int Position, string PlayerId, string Username, double Distance)
{
    internal static IReadOnlyList<LeaderboardEntry> From(RaceResult result) =>
        [.. result.Standings.Select(s => new LeaderboardEntry(
            s.Position,
            s.PlayerId.ToString(),
            s.Username,
            Math.Round(s.Distance, 2)))];
}

/// <summary>Avisos pendientes de una sesión. No es segura entre hilos.</summary>
internal sealed class NoticeBoard
{
    private const int LeaderCount = 10;

    /// <summary>Si nadie los recoge a tiempo se descartan los más antiguos: el estado completo los suple.</summary>
    private const int MaxPending = 1000;

    private readonly Queue<RaceNotice> pending = new();
    private (Guid RaceId, string Order) lastLeaders;

    public void Add(RaceNotice notice)
    {
        pending.Enqueue(notice);
        if (pending.Count > MaxPending)
        {
            pending.Dequeue();
        }
    }

    public IReadOnlyList<RaceNotice> Take(Race race)
    {
        if (race.Status == RaceStatus.Running)
        {
            AddLeaders(race);
        }
        RaceNotice[] taken = [.. pending];
        pending.Clear();
        return taken;
    }

    private void AddLeaders(Race race)
    {
        var leaders = race.Ranking.Take(LeaderCount).ToList();
        var current = (race.Id, string.Join('\n', leaders.Select(r => r.Player.Id)));
        if (current == lastLeaders)
        {
            return;
        }
        lastLeaders = current;
        Add(new LeaderboardUpdated(race.Id, [.. leaders.Select(r => new LeaderboardEntry(
            r.Position,
            r.Player.Id.ToString(),
            r.Player.Username,
            Math.Round(r.Distance, 2)))]));
    }
}

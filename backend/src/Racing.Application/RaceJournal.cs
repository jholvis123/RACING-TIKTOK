using System.Threading.Channels;
using Racing.Domain;

namespace Racing.Application;

/// <summary>Algo ocurrido en una sesión que debe guardarse.</summary>
public abstract record JournalEntry(string SessionId, DateTimeOffset At);

/// <param name="Result">Presente solo si la carrera terminó.</param>
public sealed record RaceChanged(
    string SessionId,
    DateTimeOffset At,
    Guid RaceId,
    int Number,
    string Name,
    RaceStatus Status,
    RaceResult? Result) : JournalEntry(SessionId, At);

/// <param name="RaceId">Nulo si aún no había carrera con participantes.</param>
public sealed record EventProcessed(string SessionId, DateTimeOffset At, Guid? RaceId, LiveEvent Event)
    : JournalEntry(SessionId, At);

/// <summary>
/// Cola entre el motor y la base de datos: la carrera nunca espera a que se guarde nada.
/// </summary>
public sealed class RaceJournal(bool enabled)
{
    /// <summary>Con la base de datos caída mucho tiempo se descartan sucesos, nunca carreras.</summary>
    private const int MaxPendingEvents = 100_000;

    private readonly Channel<JournalEntry> channel = Channel.CreateUnbounded<JournalEntry>();
    private long droppedEvents;

    public ChannelReader<JournalEntry> Reader => channel.Reader;

    public void Write(JournalEntry entry)
    {
        if (!enabled)
        {
            return;
        }
        var isLost = entry is EventProcessed && channel.Reader.Count >= MaxPendingEvents;
        if (isLost || !channel.Writer.TryWrite(entry))
        {
            Interlocked.Increment(ref droppedEvents);
        }
    }

    /// <summary>Anotaciones perdidas desde la última consulta.</summary>
    public long TakeDropped() => Interlocked.Exchange(ref droppedEvents, 0);

    public void Complete() => channel.Writer.TryComplete();
}

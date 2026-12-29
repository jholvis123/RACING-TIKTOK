using System.Collections.Concurrent;

namespace Racing.WebApi.Hosting;

public sealed record LogLine(DateTimeOffset At, LogLevel Level, string Source, string Message);

/// <summary>Últimos avisos del servidor, para verlos desde el panel.</summary>
public sealed class RecentLog(TimeProvider clock) : ILoggerProvider
{
    private const int Capacity = 200;
    private readonly ConcurrentQueue<LogLine> lines = new();

    public IReadOnlyList<LogLine> Lines() => [.. lines.Reverse()];

    public ILogger CreateLogger(string categoryName) =>
        new Writer(this, categoryName[(categoryName.LastIndexOf('.') + 1)..], categoryName.StartsWith("Racing", StringComparison.Ordinal));

    public void Dispose()
    {
    }

    private void Add(LogLevel level, string source, string message)
    {
        lines.Enqueue(new LogLine(clock.GetUtcNow(), level, source, message));
        while (lines.Count > Capacity && lines.TryDequeue(out _))
        {
        }
    }

    private sealed class Writer(RecentLog log, string source, bool isOwn) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => logLevel >= (isOwn ? LogLevel.Information : LogLevel.Warning);

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (IsEnabled(logLevel))
            {
                log.Add(logLevel, source, formatter(state, exception));
            }
        }
    }
}

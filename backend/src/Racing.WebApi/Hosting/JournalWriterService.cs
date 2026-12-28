using Racing.Application;

namespace Racing.WebApi.Hosting;

/// <summary>Guarda el diario por lotes y en orden. Si la base de datos cae, reintenta sin perder el lote.</summary>
public sealed partial class JournalWriterService(
    RaceJournal journal,
    IRaceStore store,
    RacingOptions options,
    TimeProvider clock,
    ILogger<JournalWriterService> logger) : BackgroundService
{
    private const int MaxBatch = 500;
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan PurgeInterval = TimeSpan.FromHours(1);

    private readonly CancellationTokenSource abort = new();
    private DateTimeOffset nextPurge;

    /// <summary>Cierra el diario y espera a que se vacíe, hasta el límite de apagado del servidor.</summary>
    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        journal.Complete();
        await using (cancellationToken.Register(abort.Cancel))
        {
            await (ExecuteTask ?? Task.CompletedTask);
        }
        await base.StopAsync(cancellationToken);
    }

    public override void Dispose()
    {
        abort.Dispose();
        base.Dispose();
    }

    // No usa stoppingToken: apagar no debe interrumpir la escritura, solo cerrar el diario.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var batch = new List<JournalEntry>(MaxBatch);
        try
        {
            await PurgeIfDueAsync();
            while (await WaitForEntriesAsync())
            {
                while (batch.Count < MaxBatch && journal.Reader.TryRead(out var entry))
                {
                    batch.Add(entry);
                }
                await SaveAsync(batch);
                batch.Clear();
                if (journal.TakeDropped() is > 0 and var dropped)
                {
                    LogDropped(dropped);
                }
                await PurgeIfDueAsync();
            }
        }
        catch (OperationCanceledException) when (abort.IsCancellationRequested)
        {
            LogUnsaved(batch.Count + journal.Reader.Count);
        }
    }

    /// <summary>Mientras no hay nada que guardar, sigue borrando lo que vence.</summary>
    /// <returns><c>false</c> cuando el diario se cierra y queda vacío.</returns>
    private async Task<bool> WaitForEntriesAsync()
    {
        while (true)
        {
            using var idle = new CancellationTokenSource(PurgeInterval, clock);
            using var wait = CancellationTokenSource.CreateLinkedTokenSource(abort.Token, idle.Token);
            try
            {
                return await journal.Reader.WaitToReadAsync(wait.Token);
            }
            catch (OperationCanceledException) when (!abort.IsCancellationRequested)
            {
                await PurgeIfDueAsync();
            }
        }
    }

    private async Task SaveAsync(List<JournalEntry> batch)
    {
        for (var failed = false; ; failed = true)
        {
            try
            {
                await store.SaveAsync(batch, abort.Token);
                if (failed)
                {
                    LogRecovered();
                }
                return;
            }
            catch (Exception error) when (error is not OperationCanceledException)
            {
                LogSaveFailed(error, batch.Count + journal.Reader.Count);
                await Task.Delay(RetryDelay, clock, abort.Token);
            }
        }
    }

    /// <summary>Va entre lotes y no en paralelo: así nadie vuelve mientras se borran sus datos.</summary>
    private async Task PurgeIfDueAsync()
    {
        var now = clock.GetUtcNow();
        if (options.RetentionDays == 0 || now < nextPurge)
        {
            return;
        }
        nextPurge = now + PurgeInterval;
        try
        {
            var purged = await store.PurgeAsync(now.AddDays(-options.RetentionDays), abort.Token);
            if (purged != new PurgeReport(0, 0))
            {
                LogPurged(purged.Players, purged.Events, options.RetentionDays);
            }
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            LogPurgeFailed(error);
        }
    }

    [LoggerMessage(LogLevel.Information, "Borrados los datos de {Players} espectadores y {Events} sucesos con más de {Days} días")]
    private partial void LogPurged(int players, int events, int days);

    [LoggerMessage(LogLevel.Error, "No se pudieron borrar los datos antiguos; se reintentará en una hora")]
    private partial void LogPurgeFailed(Exception error);

    [LoggerMessage(LogLevel.Error, "No se pudo guardar; se reintentará. Anotaciones pendientes: {Pending}")]
    private partial void LogSaveFailed(Exception error, int pending);

    [LoggerMessage(LogLevel.Information, "La base de datos vuelve a guardar")]
    private partial void LogRecovered();

    [LoggerMessage(LogLevel.Error, "Se descartaron {Count} sucesos por exceso de anotaciones pendientes")]
    private partial void LogDropped(long count);

    [LoggerMessage(LogLevel.Error, "El servidor se apagó sin guardar {Count} anotaciones")]
    private partial void LogUnsaved(int count);
}

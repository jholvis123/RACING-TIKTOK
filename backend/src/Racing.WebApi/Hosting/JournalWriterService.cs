using Racing.Application;

namespace Racing.WebApi.Hosting;

/// <summary>Guarda el diario por lotes y en orden. Si la base de datos cae, reintenta sin perder el lote.</summary>
public sealed partial class JournalWriterService(
    RaceJournal journal,
    IRaceStore store,
    TimeProvider clock,
    ILogger<JournalWriterService> logger) : BackgroundService
{
    private const int MaxBatch = 500;
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(5);

    private readonly CancellationTokenSource abort = new();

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
            while (await journal.Reader.WaitToReadAsync(abort.Token))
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
            }
        }
        catch (OperationCanceledException) when (abort.IsCancellationRequested)
        {
            LogUnsaved(batch.Count + journal.Reader.Count);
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

    [LoggerMessage(LogLevel.Error, "No se pudo guardar; se reintentará. Anotaciones pendientes: {Pending}")]
    private partial void LogSaveFailed(Exception error, int pending);

    [LoggerMessage(LogLevel.Information, "La base de datos vuelve a guardar")]
    private partial void LogRecovered();

    [LoggerMessage(LogLevel.Error, "Se descartaron {Count} sucesos por exceso de anotaciones pendientes")]
    private partial void LogDropped(long count);

    [LoggerMessage(LogLevel.Error, "El servidor se apagó sin guardar {Count} anotaciones")]
    private partial void LogUnsaved(int count);
}

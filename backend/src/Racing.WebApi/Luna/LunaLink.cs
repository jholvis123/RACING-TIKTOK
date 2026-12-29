using System.Net;
using System.Net.Http.Headers;
using System.Threading.Channels;
using Racing.Application.Arcade;
using Racing.Domain;
using Racing.Domain.Arcade;
using Racing.WebApi.Events;

namespace Racing.WebApi.Luna;

/// <summary>
/// Envía a Luna, en segundo plano, lo que debe narrar y lo que dice el público. Las colas son cortas: si
/// Luna no responde se descarta lo viejo y el juego sigue igual.
/// </summary>
public sealed partial class LunaLink(LunaOptions options, HttpClient http, ILogger<LunaLink> logger) : BackgroundService, ILunaLink
{
    private const int MaxNarrations = 4;
    private const int MaxEvents = 500;
    private const int MaxBatch = 100;
    private static readonly TimeSpan Pause = TimeSpan.FromMilliseconds(150);
    private static readonly TimeSpan Retry = TimeSpan.FromSeconds(5);

    /// <summary>En la respuesta llega lo que piden de viva voz: más despacio, la orden parecería ignorada.</summary>
    private static readonly TimeSpan Heartbeat = TimeSpan.FromSeconds(1);

    private readonly Channel<Narration> narrations = Bounded<Narration>(MaxNarrations);
    private readonly Channel<LiveEvent> events = Bounded<LiveEvent>(MaxEvents);
    private volatile string? game = nameof(GameKind.Racing);
    private int viewers = -1;
    private LunaWish? wish;
    private volatile bool isReachable;

    public LunaState State =>
        !options.IsConfigured ? LunaState.Off : isReachable ? LunaState.Connected : LunaState.Unreachable;

    public void Narrate(Narration narration) => narrations.Writer.TryWrite(narration);

    public void Forward(LiveEvent liveEvent) => events.Writer.TryWrite(liveEvent);

    public void SetViewers(int count) => Interlocked.Exchange(ref viewers, count);

    public void Accompany(GameKind? current) => game = current?.ToString();

    public LunaWish? TakeWish() => Interlocked.Exchange(ref wish, null);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.IsConfigured)
        {
            return;
        }
        http.BaseAddress = new Uri(options.Url!);
        http.Timeout = TimeSpan.FromSeconds(4);
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", options.Key);
        // En paralelo: una conversación lenta no debe retrasar la narración.
        await Task.WhenAll(
            RunAsync(SendNarrationAsync, stoppingToken),
            RunAsync(SendEventsAsync, stoppingToken),
            RunAsync(SendPresenceAsync, stoppingToken));
    }

    private async Task RunAsync(Func<CancellationToken, Task> send, CancellationToken stopping)
    {
        while (!stopping.IsCancellationRequested)
        {
            try
            {
                await send(stopping);
                if (!isReachable)
                {
                    isReachable = true;
                    LogConnected();
                }
            }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested)
            {
                return;
            }
            catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
            {
                if (isReachable)
                {
                    LogLost(error.Message);
                }
                isReachable = false;
                await Task.Delay(Retry, stopping).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
            }
        }
    }

    private async Task SendNarrationAsync(CancellationToken stopping)
    {
        var narration = await narrations.Reader.ReadAsync(stopping);
        await PostAsync("/api/live/narrate", narration, stopping);
    }

    private async Task SendEventsAsync(CancellationToken stopping)
    {
        await events.Reader.WaitToReadAsync(stopping);
        List<LiveEventRequest> batch = [];
        while (batch.Count < MaxBatch && events.Reader.TryRead(out var e))
        {
            batch.Add(new LiveEventRequest(
                e.EventId, e.Provider, e.Type, e.UserId, e.Username, e.Timestamp, e.Gift, e.Likes, e.Comment));
        }
        await PostAsync("/api/live/events", batch, stopping);
        await Task.Delay(Pause, stopping);
    }

    /// <summary>Aviso periódico: si los juegos se cierran, Luna deja de recibirlo y vuelve a su programa.</summary>
    private async Task SendPresenceAsync(CancellationToken stopping)
    {
        var told = game;
        using (var answer = await SendAsync("/api/live/companion", new { game = told }, stopping))
        {
            // Una versión anterior de Luna contesta sin contenido. Si el juego cambió entretanto, la petición es vieja.
            if (answer.StatusCode == HttpStatusCode.OK && told == game
                && await answer.Content.ReadFromJsonAsync<PresenceAnswer>(stopping) is { Wants: { } wants })
            {
                Interlocked.Exchange(ref wish, WishOf(wants));
            }
        }
        if (Interlocked.Exchange(ref viewers, -1) is >= 0 and var count)
        {
            using var response = await http.PutAsJsonAsync("/api/live/audience", new { viewers = count }, stopping);
        }
        await Task.Delay(Heartbeat, stopping);
    }

    private sealed record PresenceAnswer(string? Wants);

    public static LunaWish? WishOf(string wants) =>
        wants == "room" ? new LunaWish(null)
        : Enum.TryParse<GameKind>(wants, ignoreCase: true, out var asked) && Enum.IsDefined(asked) ? new LunaWish(asked)
        : null;

    private async Task PostAsync<T>(string path, T body, CancellationToken stopping)
    {
        using var response = await SendAsync(path, body, stopping);
    }

    private async Task<HttpResponseMessage> SendAsync<T>(string path, T body, CancellationToken stopping)
    {
        var response = await http.PostAsJsonAsync(path, body, ApiJson.Options, stopping);
        if (!response.IsSuccessStatusCode)
        {
            response.Dispose();
            // Una petición rechazada no se repite: lo importante es lo siguiente.
            throw new HttpRequestException($"Luna respondió {(int)response.StatusCode} a {path}");
        }
        return response;
    }

    private static Channel<T> Bounded<T>(int capacity) =>
        Channel.CreateBounded<T>(new BoundedChannelOptions(capacity) { FullMode = BoundedChannelFullMode.DropOldest });

    [LoggerMessage(LogLevel.Information, "Luna conectada: narrará los juegos")]
    private partial void LogConnected();

    [LoggerMessage(LogLevel.Warning, "Luna no responde ({Reason}); el juego sigue sin narración")]
    private partial void LogLost(string reason);
}

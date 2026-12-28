using System.Threading.RateLimiting;
using Racing.WebApi.Access;

namespace Racing.WebApi.Hosting;

/// <summary>Topes de uso. Un cliente averiado o malintencionado no debe frenar la carrera.</summary>
public static class ServerLimits
{
    /// <summary>Un lote completo de sucesos con todos sus textos al máximo cabe de sobra.</summary>
    private const int MaxBodyBytes = 1024 * 1024;
    private const int MaxConnections = 200;
    private const int MaxWebSockets = 50;

    /// <summary>El Bridge envía 10 lotes por segundo como mucho; el doble deja margen para recuperarse.</summary>
    private static readonly TokenBucketRateLimiterOptions BridgeLimit = Bucket(perSecond: 20, burst: 40);
    private static readonly TokenBucketRateLimiterOptions AddressLimit = Bucket(perSecond: 20, burst: 100);

    public static void AddServerLimits(this WebApplicationBuilder builder)
    {
        builder.WebHost.ConfigureKestrel(kestrel =>
        {
            kestrel.AddServerHeader = false;
            kestrel.Limits.MaxRequestBodySize = MaxBodyBytes;
            kestrel.Limits.MaxConcurrentConnections = MaxConnections;
            kestrel.Limits.MaxConcurrentUpgradedConnections = MaxWebSockets;
        });
        builder.Services.AddRateLimiter(limiter =>
        {
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            // El Bridge tiene su propio cupo: nadie sin su clave puede agotárselo.
            limiter.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
                context.User.IsInRole(KeyAccess.Bridge)
                    ? RateLimitPartition.GetTokenBucketLimiter(KeyAccess.Bridge, _ => BridgeLimit)
                    : RateLimitPartition.GetTokenBucketLimiter(
                        $"ip:{context.Connection.RemoteIpAddress}",
                        _ => AddressLimit));
        });
    }

    private static TokenBucketRateLimiterOptions Bucket(int perSecond, int burst) => new()
    {
        TokenLimit = burst,
        TokensPerPeriod = perSecond,
        ReplenishmentPeriod = TimeSpan.FromSeconds(1),
        QueueLimit = 0,
    };
}

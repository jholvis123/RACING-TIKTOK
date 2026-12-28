using System.Text.Json;
using Racing.Application;
using Racing.Domain;

namespace Racing.WebApi.Hosting;

public static class RacingServices
{
    private const string TrackFile = "track.json";

    public static IServiceCollection AddRacing(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton(_ =>
        {
            var options = configuration.GetSection("Racing").Get<RacingOptions>() ?? new RacingOptions();
            options.EnsureValid();
            return options;
        });
        services.AddSingleton(provider =>
        {
            var options = provider.GetRequiredService<RacingOptions>();
            var clock = provider.GetRequiredService<TimeProvider>();
            return new SessionRegistry(options.Sessions.Distinct(), options.Rules, LoadTrack(), clock);
        });
        services.AddSingleton<LiveEventIngestor>();
        services.AddHostedService<RaceEngineService>();
        return services;
    }

    /// <summary>Datos generados a partir del circuito 3D con «npm run track:export».</summary>
    private static TrackData LoadTrack()
    {
        var json = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, TrackFile));
        return JsonSerializer.Deserialize<TrackData>(json, JsonSerializerOptions.Web)
            ?? throw new InvalidOperationException($"{TrackFile} está vacío.");
    }
}

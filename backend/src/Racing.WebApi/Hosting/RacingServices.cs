using System.Text.Json;
using Racing.Application;
using Racing.Application.Arcade;
using Racing.Domain;
using Racing.Infrastructure;
using Racing.WebApi.Access;
using Racing.WebApi.Luna;

namespace Racing.WebApi.Hosting;

public static class RacingServices
{
    private const string TrackFile = "tracks.json";

    public static IServiceCollection AddRacing(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        var connectionString = configuration.GetConnectionString("Racing");
        var hasDatabase = !string.IsNullOrWhiteSpace(connectionString);
        if (!hasDatabase && !environment.IsDevelopment())
        {
            throw new InvalidOperationException("Falta la cadena de conexión ConnectionStrings:Racing.");
        }

        services.AddSingleton(new RaceJournal(enabled: hasDatabase));
        if (hasDatabase)
        {
            services.AddSqlPersistence(connectionString!);
            // Antes que el motor: al apagar se detiene el último y guarda lo pendiente.
            services.AddHostedService<JournalWriterService>();
        }
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton(_ =>
        {
            var options = configuration.GetSection("Racing").Get<RacingOptions>() ?? new RacingOptions();
            options.EnsureValid(environment.IsDevelopment());
            return options;
        });
        services.AddSingleton(provider =>
        {
            var options = provider.GetRequiredService<RacingOptions>();
            var journal = provider.GetRequiredService<RaceJournal>();
            var clock = provider.GetRequiredService<TimeProvider>();
            return new SessionRegistry(options.Sessions.Distinct(), options.Rules, LoadTracks(), journal, clock);
        });
        services.AddSingleton(provider => provider.GetRequiredService<RacingOptions>().Luna);
        services.AddSingleton<RecentLog>();
        services.AddSingleton<ILoggerProvider>(provider => provider.GetRequiredService<RecentLog>());
        services.AddHttpClient(nameof(LunaLink));
        services.AddSingleton(provider => new LunaLink(
            provider.GetRequiredService<LunaOptions>(),
            provider.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(LunaLink)),
            provider.GetRequiredService<ILogger<LunaLink>>()));
        services.AddSingleton<ILunaLink>(provider => provider.GetRequiredService<LunaLink>());
        services.AddHostedService(provider => provider.GetRequiredService<LunaLink>());
        services.AddSingleton(provider =>
        {
            var options = provider.GetRequiredService<RacingOptions>();
            return new GameRegistry(
                provider.GetRequiredService<SessionRegistry>(),
                options.GameDefaults(),
                provider.GetRequiredService<RaceJournal>(),
                provider.GetRequiredService<ILunaLink>(),
                string.IsNullOrWhiteSpace(options.Luna.Screen) ? null : options.Luna.Screen,
                provider.GetRequiredService<TimeProvider>());
        });
        services.AddKeyAccess();
        services.AddSingleton<LiveMonitor>();
        services.AddSingleton<LiveEventIngestor>();
        services.AddSingleton<RaceQueries>();
        services.AddHostedService<RaceEngineService>();
        return services;
    }

    /// <summary>Tras retomar lo guardado, para que la numeración de las partidas continúe.</summary>
    public static void SelectFirstGame(this WebApplication app)
    {
        var first = app.Services.GetRequiredService<RacingOptions>().FirstGame;
        foreach (var game in app.Services.GetRequiredService<GameRegistry>().All.Where(g => g.Game != first))
        {
            game.Select(first);
        }
    }

    /// <summary>Retoma las sesiones guardadas. Si la base de datos falla, el servidor no arranca.</summary>
    public static async Task RestoreRacingAsync(this WebApplication app)
    {
        if (app.Services.GetService<IRaceStore>() is not { } store)
        {
            app.Logger.LogWarning("Sin base de datos: los resultados se perderán al cerrar el servidor.");
            return;
        }
        var cancellation = app.Lifetime.ApplicationStopping;
        if (app.Environment.IsDevelopment() || app.Environment.IsLive())
        {
            await app.Services.MigrateDatabaseAsync(cancellation);
        }
        var clock = app.Services.GetRequiredService<TimeProvider>();
        foreach (var session in app.Services.GetRequiredService<SessionRegistry>().All)
        {
            session.Restore(await store.OpenSessionAsync(session.Id, clock.GetUtcNow(), cancellation));
        }
        foreach (var game in app.Services.GetRequiredService<GameRegistry>().All)
        {
            game.Restore(await store.OpenGamesAsync(game.Id, cancellation));
        }
    }

    /// <summary>Datos generados a partir de los circuitos 3D con «npm run track:export».</summary>
    private static IReadOnlyList<TrackData> LoadTracks()
    {
        var json = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, TrackFile));
        return JsonSerializer.Deserialize<TrackData[]>(json, JsonSerializerOptions.Web)
            ?? throw new InvalidOperationException($"{TrackFile} está vacío.");
    }
}

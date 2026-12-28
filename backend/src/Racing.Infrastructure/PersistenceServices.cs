using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Racing.Application;

namespace Racing.Infrastructure;

public static class PersistenceServices
{
    public static IServiceCollection AddSqlPersistence(this IServiceCollection services, string connectionString) =>
        services
            .AddDbContextFactory<RacingDbContext>(options =>
                options.UseSqlServer(connectionString, sql => sql.EnableRetryOnFailure(3, TimeSpan.FromSeconds(2), null)))
            .AddSingleton<IRaceStore, SqlRaceStore>();

    /// <summary>Crea o actualiza el esquema. En producción se hace al desplegar, no al arrancar.</summary>
    public static async Task MigrateDatabaseAsync(this IServiceProvider services, CancellationToken cancellation)
    {
        var contexts = services.GetRequiredService<IDbContextFactory<RacingDbContext>>();
        await using var db = await contexts.CreateDbContextAsync(cancellation);
        await db.Database.MigrateAsync(cancellation);
    }
}

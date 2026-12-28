using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Racing.Infrastructure;

/// <summary>Solo para <c>dotnet ef</c>. Al aplicar migraciones se indica la conexión con --connection.</summary>
internal sealed class DesignTimeFactory : IDesignTimeDbContextFactory<RacingDbContext>
{
    public RacingDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<RacingDbContext>().UseSqlServer().Options);
}

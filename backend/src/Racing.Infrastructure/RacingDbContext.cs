using Microsoft.EntityFrameworkCore;
using Racing.Application;
using Racing.Infrastructure.Entities;

namespace Racing.Infrastructure;

internal sealed class RacingDbContext(DbContextOptions<RacingDbContext> options) : DbContext(options)
{
    /// <summary>Distingue mayúsculas, como el motor. La comparación habitual fundiría dos identidades.</summary>
    private const string ExactCollation = "Latin1_General_100_BIN2";
    private const int EnumLength = 16;

    /// <summary>Un carácter visible puede ocupar dos posiciones en UTF-16.</summary>
    private const int NameLength = LiveEventValidator.MaxNameLength * 2;

    public DbSet<SessionEntity> Sessions => Set<SessionEntity>();
    public DbSet<PlayerEntity> Players => Set<PlayerEntity>();
    public DbSet<RaceEntity> Races => Set<RaceEntity>();
    public DbSet<ResultEntity> Results => Set<ResultEntity>();
    public DbSet<EventEntity> Events => Set<EventEntity>();
    public DbSet<RoundEntity> Rounds => Set<RoundEntity>();
    public DbSet<RoundResultEntity> RoundResults => Set<RoundResultEntity>();
    public DbSet<GameSettingsEntity> GameSettings => Set<GameSettingsEntity>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        const int idLength = LiveEventValidator.MaxIdLength;

        model.Entity<SessionEntity>(session =>
        {
            session.ToTable("LiveSessions");
            session.Property(s => s.Id).HasMaxLength(SessionRegistry.MaxSessionIdLength).UseCollation(ExactCollation);
        });
        model.Entity<PlayerEntity>(player =>
        {
            player.ToTable("Players");
            player.Property(p => p.Provider).HasMaxLength(idLength).UseCollation(ExactCollation);
            player.Property(p => p.ExternalId).HasMaxLength(idLength).UseCollation(ExactCollation);
            player.Property(p => p.Username).HasMaxLength(NameLength);
            player.HasIndex(p => new { p.ExternalId, p.Provider }).IsUnique();
        });
        model.Entity<RaceEntity>(race =>
        {
            race.ToTable("Races");
            race.Property(r => r.Id).ValueGeneratedNever();
            race.Property(r => r.SessionId)
                .HasMaxLength(SessionRegistry.MaxSessionIdLength)
                .UseCollation(ExactCollation);
            race.Property(r => r.Name).HasMaxLength(NameLength);
            race.Property(r => r.Status).HasConversion<string>().HasMaxLength(EnumLength);
            race.HasIndex(r => new { r.SessionId, r.Number }).IsUnique();
            race.HasOne<SessionEntity>().WithMany().HasForeignKey(r => r.SessionId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<ResultEntity>(result =>
        {
            result.ToTable("RaceResults");
            result.HasKey(r => new { r.RaceId, r.PlayerId });
            result.Property(r => r.Username).HasMaxLength(NameLength);
            result.HasIndex(r => new { r.RaceId, r.Position }).IsUnique();
            result.HasOne<RaceEntity>()
                .WithMany(r => r.Results)
                .HasForeignKey(r => r.RaceId)
                .OnDelete(DeleteBehavior.Restrict);
            result.HasOne(r => r.Player).WithMany().HasForeignKey(r => r.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<RoundEntity>(round =>
        {
            round.ToTable("GameRounds");
            round.Property(r => r.Id).ValueGeneratedNever();
            round.Property(r => r.SessionId)
                .HasMaxLength(SessionRegistry.MaxSessionIdLength)
                .UseCollation(ExactCollation);
            round.Property(r => r.Game).HasConversion<string>().HasMaxLength(EnumLength);
            round.HasIndex(r => new { r.SessionId, r.Game, r.Number }).IsUnique();
            round.HasOne<SessionEntity>().WithMany().HasForeignKey(r => r.SessionId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<RoundResultEntity>(result =>
        {
            result.ToTable("GameRoundResults");
            result.HasKey(r => new { r.RoundId, r.PlayerId });
            result.Property(r => r.Username).HasMaxLength(NameLength);
            result.HasOne(r => r.Round)
                .WithMany(r => r.Results)
                .HasForeignKey(r => r.RoundId)
                .OnDelete(DeleteBehavior.Restrict);
            result.HasOne(r => r.Player).WithMany().HasForeignKey(r => r.PlayerId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<GameSettingsEntity>(settings =>
        {
            settings.ToTable("GameSettings");
            settings.HasKey(s => new { s.SessionId, s.Game });
            settings.Property(s => s.SessionId)
                .HasMaxLength(SessionRegistry.MaxSessionIdLength)
                .UseCollation(ExactCollation);
            settings.Property(s => s.Game).HasConversion<string>().HasMaxLength(EnumLength);
            settings.HasOne<SessionEntity>().WithMany().HasForeignKey(s => s.SessionId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<EventEntity>(liveEvent =>
        {
            liveEvent.ToTable("LiveEvents");
            liveEvent.Property(e => e.SessionId)
                .HasMaxLength(SessionRegistry.MaxSessionIdLength)
                .UseCollation(ExactCollation);
            liveEvent.Property(e => e.Provider).HasMaxLength(idLength).UseCollation(ExactCollation);
            liveEvent.Property(e => e.EventId).HasMaxLength(idLength).UseCollation(ExactCollation);
            liveEvent.Property(e => e.Type).HasConversion<string>().HasMaxLength(EnumLength);
            liveEvent.Property(e => e.GiftId).HasMaxLength(idLength);
            liveEvent.Property(e => e.GiftName).HasMaxLength(NameLength);
            liveEvent.Property(e => e.StreakId).HasMaxLength(idLength);
            // Garantiza en la propia base de datos que un suceso no se registra dos veces.
            liveEvent.HasIndex(e => new { e.SessionId, e.EventId, e.Provider }).IsUnique();
            liveEvent.HasOne<SessionEntity>()
                .WithMany()
                .HasForeignKey(e => e.SessionId)
                .OnDelete(DeleteBehavior.Restrict);
            liveEvent.HasOne(e => e.Player)
                .WithMany()
                .HasForeignKey(e => e.PlayerId)
                .OnDelete(DeleteBehavior.Restrict);
            liveEvent.HasOne<RaceEntity>()
                .WithMany()
                .HasForeignKey(e => e.RaceId)
                .OnDelete(DeleteBehavior.Restrict);
        });
    }
}

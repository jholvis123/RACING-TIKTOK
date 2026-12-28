using Microsoft.Extensions.Logging.Abstractions;
using Racing.Application;
using Racing.Domain;
using Racing.WebApi.Hosting;

namespace Racing.Tests;

public class JournalTests
{
    private readonly RaceJournal journal = new(enabled: true);

    private SessionHost Host() =>
        new SessionRegistry(["s1"], TestData.Rules, TestData.Straight, journal, TimeProvider.System).Find("s1")!;

    private JournalWriterService Writer(StubStore store, int retentionDays = 3, TimeProvider? clock = null) => new(
        journal,
        store,
        new RacingOptions { RetentionDays = retentionDays },
        clock ?? TimeProvider.System,
        NullLogger<JournalWriterService>.Instance);

    private List<JournalEntry> Entries()
    {
        var entries = new List<JournalEntry>();
        while (journal.Reader.TryRead(out var entry)) entries.Add(entry);
        return entries;
    }

    private static void Advance(SessionHost host, int seconds)
    {
        for (var i = 0; i < seconds; i++) host.Advance(TimeSpan.FromSeconds(1));
    }

    [Fact]
    public void Anota_cada_cambio_de_la_carrera_y_su_resultado()
    {
        var host = Host();
        host.Handle(TestData.Event(LiveEventType.Join, "ana"));
        Advance(host, 195);
        var races = Entries().OfType<RaceChanged>().ToList();
        Assert.Equal(
            [RaceStatus.Waiting, RaceStatus.Countdown, RaceStatus.Running, RaceStatus.Finished],
            races.Select(r => r.Status));
        Assert.Equal("ana", Assert.Single(races[^1].Result!.Standings).PlayerId.ExternalId);
    }

    [Fact]
    public void Reiniciar_anota_la_carrera_como_cancelada_y_no_guarda_carreras_vacias()
    {
        var host = Host();
        host.Command(s => s.Reset());
        Assert.Empty(Entries());
        host.Handle(TestData.Event(LiveEventType.Join, "ana"));
        host.Command(s => s.Reset());
        Assert.Equal(RaceStatus.Cancelled, Assert.IsType<RaceChanged>(Entries()[^1]).Status);
    }

    [Fact]
    public void No_anota_los_sucesos_duplicados_y_la_carrera_precede_a_sus_sucesos()
    {
        var host = Host();
        var join = TestData.Event(LiveEventType.Join, "ana");
        host.Handle(join);
        host.Handle(join);
        var entries = Entries();
        Assert.Equal(2, entries.Count);
        var race = Assert.IsType<RaceChanged>(entries[0]);
        Assert.Equal(race.RaceId, Assert.IsType<EventProcessed>(entries[1]).RaceId);
    }

    [Fact]
    public async Task Al_apagar_guarda_lo_pendiente_en_orden()
    {
        var store = new StubStore();
        var host = Host();
        for (var i = 0; i < 1200; i++) host.Handle(TestData.Event(LiveEventType.Comment, $"u{i % 50}"));
        using var writer = Writer(store);
        await writer.StartAsync(default);
        await writer.StopAsync(default);
        Assert.Equal(1201, store.Saved.Count);
        Assert.IsType<RaceChanged>(store.Saved[0]);
    }

    [Fact]
    public async Task Si_la_base_de_datos_falla_reintenta_sin_perder_ni_repetir()
    {
        var store = new StubStore { FailuresLeft = 1 };
        Host().Handle(TestData.Event(LiveEventType.Join, "ana"));
        using var writer = Writer(store);
        await writer.StartAsync(default);
        await writer.StopAsync(default);
        Assert.Equal(2, store.Saved.Count);
    }

    [Fact]
    public async Task El_apagado_no_se_bloquea_si_la_base_de_datos_no_vuelve()
    {
        var store = new StubStore { FailuresLeft = int.MaxValue };
        Host().Handle(TestData.Event(LiveEventType.Join, "ana"));
        using var writer = Writer(store);
        await writer.StartAsync(default);
        using var limit = new CancellationTokenSource(TimeSpan.FromMilliseconds(300));
        await writer.StopAsync(limit.Token).WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Empty(store.Saved);
    }

    [Theory]
    [InlineData(3, 1)]
    [InlineData(0, 0)] // Cero: conservar siempre.
    public async Task Borra_lo_antiguo_al_arrancar_segun_el_plazo_y_no_en_cada_lote(int days, int expected)
    {
        var store = new StubStore();
        var host = Host();
        for (var i = 0; i < 1200; i++) host.Handle(TestData.Event(LiveEventType.Comment, "ana"));
        using var writer = Writer(store, days);
        await writer.StartAsync(default);
        await writer.StopAsync(default);
        Assert.Equal(expected, store.Purges.Count);
        Assert.All(store.Purges, before => Assert.Equal(days, (DateTimeOffset.UtcNow - before).TotalDays, 1));
    }

    [Fact]
    public async Task Sigue_borrando_cada_hora_aunque_no_haya_actividad()
    {
        var store = new StubStore();
        using var writer = Writer(store, clock: new FastClock());
        await writer.StartAsync(default);
        for (var i = 0; i < 200 && store.Purges.Count < 3; i++) await Task.Delay(50);
        await writer.StopAsync(default);
        Assert.InRange(store.Purges.Count, 3, int.MaxValue);
        Assert.True(store.Purges[1] - store.Purges[0] >= TimeSpan.FromHours(1));
    }

    /// <summary>Una hora pasa en una décima de segundo.</summary>
    private sealed class FastClock : TimeProvider
    {
        private const int Speed = 36_000;
        private readonly DateTimeOffset start = System.GetUtcNow();

        public override DateTimeOffset GetUtcNow() => start + ((System.GetUtcNow() - start) * Speed);

        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan due, TimeSpan period) =>
            base.CreateTimer(callback, state, due < TimeSpan.Zero ? due : due / Speed, period);
    }
}

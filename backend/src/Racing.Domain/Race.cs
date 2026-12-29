namespace Racing.Domain;

public enum RaceStatus
{
    Waiting,
    Countdown,
    Running,
    Finished,
    Cancelled,
}

public sealed record RaceStanding(PlayerId PlayerId, string Username, int Position, double Distance);

/// <summary>Clasificación final, del primero al último.</summary>
public sealed record RaceResult(IReadOnlyList<RaceStanding> Standings);

/// <summary>
/// Una carrera. Gana quien recorre más distancia en el tiempo fijado. Avanza en pasos de
/// duración fija, así que los mismos sucesos en los mismos pasos dan siempre el mismo resultado.
/// </summary>
public sealed class Race
{
    public const double StepSeconds = 0.05;

    /// <summary>Lo que queda de cuenta atrás al ordenar que empiece ya.</summary>
    public const double LastCallSeconds = 3;

    private readonly RaceRules rules;
    private readonly Circuit circuit;
    private readonly Dictionary<PlayerId, RacePlayer> byId = [];
    private readonly Dictionary<PlayerId, RacePlayer> retired = [];
    private List<RacePlayer> ranking = [];
    private int joined;
    private long phaseSteps;

    public Race(Guid id, int number, RaceRules rules, Circuit circuit)
    {
        Id = id;
        Number = number;
        this.rules = rules;
        this.circuit = circuit;
        Items = new TrackItems(circuit.Length, number, rules.TrackItems);
    }

    public Guid Id { get; }
    public string CircuitId => circuit.Id;
    public string CircuitName => circuit.Name;
    public TrackItems Items { get; }

    /// <summary>Golpes del último paso.</summary>
    internal List<RacePlayer> Crashes { get; } = [];
    internal bool MeteorsComing { get; private set; }
    public int Number { get; }
    public string Name => $"Gran Premio {Number}";
    public RaceStatus Status { get; private set; } = RaceStatus.Waiting;

    /// <summary>Existe solo cuando la carrera ha terminado.</summary>
    public RaceResult? Result { get; private set; }

    /// <summary>Participantes del primero al último.</summary>
    public IReadOnlyList<RacePlayer> Ranking => ranking;

    public bool IsFull => ranking.Count >= rules.MaxRacers;
    public bool AcceptsRacers => Status is RaceStatus.Waiting or RaceStatus.Countdown or RaceStatus.Running;

    public double RemainingSeconds => Math.Max(0, PhaseDuration - phaseSteps * StepSeconds);
    public bool IsFinalSprint => Status == RaceStatus.Running && RemainingSeconds <= rules.FinalSprintSeconds;
    public bool PhaseIsOver => Status != RaceStatus.Waiting && phaseSteps >= Math.Round(PhaseDuration / StepSeconds);

    private double PhaseDuration => Status switch
    {
        RaceStatus.Countdown => rules.CountdownSeconds,
        RaceStatus.Running => rules.RaceSeconds,
        RaceStatus.Finished => rules.ResultsSeconds,
        _ => 0,
    };

    /// <summary>Quienes más monedas han regalado en esta carrera.</summary>
    public IEnumerable<RacePlayer> TopSupporters(int count) =>
        ranking.Where(r => r.Diamonds > 0).OrderByDescending(r => r.Diamonds).ThenBy(r => r.JoinOrder).Take(count);

    public RacePlayer? Find(PlayerId playerId) => byId.GetValueOrDefault(playerId);

    /// <summary>
    /// Da un coche al espectador, también con la carrera en marcha: sale de la línea de salida con
    /// distancia 0. Si ya tenía uno, lo conserva, aunque se hubiera retirado.
    /// </summary>
    public RacePlayer Join(Player player)
    {
        if (byId.TryGetValue(player.Id, out var existing))
        {
            return existing;
        }
        if (!AcceptsRacers || IsFull)
        {
            throw new InvalidOperationException("La carrera no admite más participantes.");
        }
        var racer = retired.Remove(player.Id, out var returning)
            ? returning
            : new RacePlayer(player, joined++, Number);
        racer.AddBoost(player.SavedBoostSeconds, rules);
        racer.Diamonds += player.SavedDiamonds;
        racer.IsGold |= player.SavedGold;
        player.SavedBoostSeconds = 0;
        player.SavedDiamonds = 0;
        player.SavedGold = false;
        byId.Add(player.Id, racer);
        ranking.Add(racer);
        Rank();
        return racer;
    }

    /// <summary>Retira el coche de quien ya no está. Si vuelve, lo recupera como lo dejó.</summary>
    internal void Retire(PlayerId playerId)
    {
        if (AcceptsRacers && byId.Remove(playerId, out var racer))
        {
            retired.Add(playerId, racer);
            ranking.Remove(racer);
            Rank();
        }
    }

    /// <summary>Abre la cuenta atrás; si ya corre, la deja en los últimos segundos.</summary>
    public void Start()
    {
        if (Status == RaceStatus.Countdown)
        {
            phaseSteps = Math.Max(phaseSteps, (int)Math.Round((PhaseDuration - LastCallSeconds) / StepSeconds));
            return;
        }
        if (Status != RaceStatus.Waiting)
        {
            throw new InvalidOperationException("La carrera ya ha comenzado.");
        }
        Enter(RaceStatus.Countdown);
    }

    /// <summary>Cierra la carrera y fija el resultado, a su hora o antes por orden del administrador.</summary>
    public void Finish()
    {
        if (Status != RaceStatus.Running)
        {
            throw new InvalidOperationException("Solo se puede finalizar una carrera en marcha.");
        }
        Rank();
        Result = new RaceResult(
            [.. ranking.Select(r => new RaceStanding(r.Player.Id, r.Player.Username, r.Position, r.Distance))]);
        Enter(RaceStatus.Finished);
    }

    public void Cancel()
    {
        if (Status != RaceStatus.Finished)
        {
            Enter(RaceStatus.Cancelled);
        }
    }

    /// <summary>Avanza un paso de <see cref="StepSeconds"/>.</summary>
    public void Step()
    {
        if (Status is RaceStatus.Waiting or RaceStatus.Cancelled)
        {
            return;
        }
        phaseSteps++;
        if (Status == RaceStatus.Running)
        {
            var seconds = phaseSteps * StepSeconds;
            Drive(seconds);
            Rank();
        }
        else if (Status == RaceStatus.Finished)
        {
            ranking.ForEach(r => r.CoastToStop(StepSeconds, rules));
        }

        if (PhaseIsOver && Status == RaceStatus.Countdown)
        {
            Enter(RaceStatus.Running);
        }
        else if (PhaseIsOver && Status == RaceStatus.Running)
        {
            Finish();
        }
    }

    private void Drive(double seconds)
    {
        Crashes.Clear();
        MeteorsComing = false;
        foreach (var racer in ranking)
        {
            var from = racer.Distance;
            racer.Drive(seconds, StepSeconds, rules, circuit.Profile);
            if (Items.Crossed(from, racer.Distance, racer.Lane) is { } item && racer.Touch(item.Kind, rules))
            {
                Crashes.Add(racer);
            }
        }
        if (ranking.Count == 0)
        {
            return;
        }
        foreach (var meteor in Items.Step(StepSeconds, ranking[0].Distance))
        {
            Crashes.AddRange(ranking.Where(r =>
                r.Lane == meteor.Lane && Items.Gap(r.Distance, meteor.Distance) < 4 && r.Touch(TrackItemKind.Rock, rules)));
        }
        MeteorsComing = Items.All.Any(i => i.Kind == TrackItemKind.Meteor);
    }

    private void Enter(RaceStatus status)
    {
        Status = status;
        phaseSteps = 0;
    }

    private void Rank()
    {
        ranking = [.. ranking.OrderByDescending(r => r.Distance).ThenBy(r => r.JoinOrder)];
        for (var i = 0; i < ranking.Count; i++)
        {
            ranking[i].Position = i + 1;
        }
    }
}

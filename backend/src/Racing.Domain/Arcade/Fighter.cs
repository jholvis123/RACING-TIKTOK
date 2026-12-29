namespace Racing.Domain.Arcade;

public enum FighterStatus
{
    Alive,

    /// <summary>Caído: alguien puede rescatarlo.</summary>
    Down,
    Out,
}

/// <summary>Personaje de un espectador en una partida.</summary>
public abstract class Fighter(PlayerId id, string username, string color, int order, bool isBot)
{
    public const double MaxEnergy = 100;
    private readonly Dictionary<GameCommand, double> readyAt = [];
    private double nextOrderAt;

    public PlayerId Id { get; } = id;
    public string Username { get; internal set; } = username;
    public string Color { get; } = color;
    public bool IsBot { get; } = isBot;

    /// <summary>Orden de llegada; desempata.</summary>
    public int Order { get; } = order;

    /// <summary>Aspecto del personaje: el mismo para la misma persona en todas las partidas.</summary>
    public int Look { get; } = (int)(StableHash.Of(id.ToString()) % 1000);
    public double X { get; internal set; }
    public double Z { get; internal set; }

    /// <summary>Hacia dónde mira, en radianes.</summary>
    public double Heading { get; internal set; }
    public double Health { get; internal set; } = 100;
    public double MaxHealth { get; internal set; } = 100;
    public double Energy { get; internal set; } = 60;
    public double Shield { get; internal set; }
    public FighterStatus Status { get; internal set; } = FighterStatus.Alive;

    /// <summary>Lo que hace ahora, para que la pantalla lo anime.</summary>
    public GameCommand? Action { get; internal set; }
    internal double ActionSeconds { get; set; }
    public int Score { get; internal set; }

    /// <summary>Puesto, desde 1.</summary>
    public int Position { get; internal set; }

    /// <summary>Quedan segundos de ventaja por un regalo.</summary>
    public double PowerSeconds { get; internal set; }

    /// <summary>Acaba de participar: la pantalla le da protagonismo.</summary>
    public double ActiveSeconds { get; internal set; }
    internal int GiftPowers { get; set; }
    internal double GiftReadyAt { get; set; }
    public bool IsAlive => Status == FighterStatus.Alive;

    internal bool IsReady(GameCommand command, double now) =>
        now >= nextOrderAt && now >= readyAt.GetValueOrDefault(command);

    internal void Spend(GameCommand command, double now, double interval, double cooldown)
    {
        nextOrderAt = now + interval;
        readyAt[command] = now + cooldown;
    }

    internal bool TakeEnergy(double amount)
    {
        if (Energy < amount)
        {
            return false;
        }
        Energy -= amount;
        return true;
    }

    internal void Act(GameCommand action, double seconds)
    {
        Action = action;
        ActionSeconds = seconds;
    }

    /// <summary>Primero gasta el escudo.</summary>
    /// <returns>Daño que llegó a la vida.</returns>
    internal double Hurt(double damage)
    {
        var absorbed = Math.Min(Shield, damage);
        Shield -= absorbed;
        var taken = Math.Min(Health, damage - absorbed);
        Health -= taken;
        return taken;
    }

    internal void Heal(double amount) => Health = Math.Min(MaxHealth, Health + amount);

    internal virtual void Tick(double dt, double energyPerSecond)
    {
        Energy = Math.Min(MaxEnergy, Energy + energyPerSecond * dt);
        PowerSeconds = Math.Max(0, PowerSeconds - dt);
        ActiveSeconds = Math.Max(0, ActiveSeconds - dt);
        if (Action is not null && (ActionSeconds -= dt) <= 0)
        {
            Action = null;
        }
    }
}

/// <summary>FNV-1a: string.GetHashCode cambia en cada ejecución y rompería el determinismo.</summary>
internal static class StableHash
{
    public static uint Of(string text) =>
        text.Aggregate(2166136261u, (hash, c) => unchecked((hash ^ c) * 16777619u));
}

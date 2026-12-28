namespace Racing.Domain;

/// <summary>Identidad de un espectador: el identificador solo es único dentro de su proveedor.</summary>
public readonly record struct PlayerId(string Provider, string ExternalId)
{
    public override string ToString() => $"{Provider}:{ExternalId}";
}

/// <summary>Espectador dentro de una sesión. Conserva su identidad entre carreras y reconexiones.</summary>
public sealed class Player(PlayerId id, string username, string color)
{
    public PlayerId Id { get; } = id;
    public string Username { get; internal set; } = username;
    public string Color { get; } = color;
    public bool IsConnected { get; internal set; } = true;

    /// <summary>Hora de su suceso más reciente: los avisos pueden llegar desordenados.</summary>
    internal DateTimeOffset LastEventAt { get; set; }

    /// <summary>Orden de su última actividad en la sesión.</summary>
    internal long LastSeen { get; set; }

    /// <summary>Tiempo de juego de su última actividad.</summary>
    internal double LastSeenSeconds { get; set; }

    /// <summary>Tiempo de juego en el que llegó o volvió.</summary>
    internal double ArrivedSeconds { get; set; }

    /// <summary>Impulso recibido sin carrera en la que gastarlo; se aplica en la siguiente.</summary>
    internal double SavedBoostSeconds { get; set; }

    /// <summary>Monedas y coche dorado recibidos sin carrera; pasan a la siguiente.</summary>
    internal long SavedDiamonds { get; set; }
    internal bool SavedGold { get; set; }

    /// <summary>Likes que aún no han dado impulso.</summary>
    internal int PendingLikes { get; set; }
}

namespace Racing.Domain;

/// <summary>Espectador dentro de una sesión. Conserva su identidad entre carreras y reconexiones.</summary>
public sealed class Player(string id, string username, string color)
{
    public string Id { get; } = id;
    public string Username { get; internal set; } = username;
    public string Color { get; } = color;
    public bool IsConnected { get; internal set; } = true;

    /// <summary>Orden de su última actividad en la sesión.</summary>
    internal long LastSeen { get; set; }

    /// <summary>Impulso recibido sin carrera en la que gastarlo; se aplica en la siguiente.</summary>
    internal double SavedBoostSeconds { get; set; }
}

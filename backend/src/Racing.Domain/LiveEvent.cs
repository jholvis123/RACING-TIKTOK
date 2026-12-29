namespace Racing.Domain;

public enum LiveEventType
{
    Join,
    Leave,
    Follow,
    Gift,
    Comment,
    Like,
}

/// <summary>
/// Suceso del LIVE normalizado. Lo producen por igual el simulador y el Bridge de
/// TikTok: el motor no sabe de dónde viene.
/// </summary>
public sealed record LiveEvent
{
    /// <summary>Único por proveedor; impide procesar dos veces el mismo suceso.</summary>
    public required string EventId { get; init; }
    public required string Provider { get; init; }
    public required LiveEventType Type { get; init; }
    public required string UserId { get; init; }
    public required string Username { get; init; }
    public required DateTimeOffset Timestamp { get; init; }

    public PlayerId PlayerId => new(Provider, UserId);

    /// <summary>Obligatorio si es un regalo.</summary>
    public Gift? Gift { get; init; }

    /// <summary>Likes de este aviso, no el total de la persona. Cero si es otro tipo de suceso.</summary>
    public int Likes { get; init; }

    /// <summary>Texto de un comentario. Solo sirve para reconocer órdenes: ni se guarda ni se muestra.</summary>
    public string? Comment { get; init; }
}

/// <param name="Count">
/// Unidades. En una racha es el total acumulado hasta ese aviso, no el incremento.
/// </param>
/// <param name="StreakId">Común a todos los avisos de una misma racha; nulo si es un envío suelto.</param>
public sealed record Gift(string Id, string Name, int Diamonds, int Count, string? StreakId = null);

/// <summary>Categoría de un regalo por su valor en monedas. Decide cómo se celebra.</summary>
public enum GiftTier
{
    Normal,

    /// <summary>La cámara sigue a quien lo envía.</summary>
    Big,

    /// <summary>Además, su coche es dorado hasta el final de la carrera.</summary>
    Legendary,
}

public enum EventOutcome
{
    Accepted,

    /// <summary>Ya se había procesado, o no aporta unidades nuevas a su racha.</summary>
    Duplicate,

    /// <summary>La carrera está llena; el espectador entrará en la siguiente si hay sitio.</summary>
    RaceFull,

    /// <summary>No aplica, por ejemplo la salida de alguien desconocido.</summary>
    Ignored,
}

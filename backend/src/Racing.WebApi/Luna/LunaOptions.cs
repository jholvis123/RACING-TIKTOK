namespace Racing.WebApi.Luna;

/// <summary>Sección «Racing:Luna». Sin dirección ni clave, los juegos funcionan sin narración.</summary>
public sealed class LunaOptions
{
    /// <summary>Servidor de Luna, por ejemplo http://localhost:5090.</summary>
    public string? Url { get; init; }

    /// <summary>La clave de Bridge de Luna: solo permite enviarle sucesos y narraciones.</summary>
    public string? Key { get; init; }

    /// <summary>Su imagen en una esquina del juego; vacío para no mostrarla.</summary>
    public string? Screen { get; init; }
    public bool IsConfigured => !string.IsNullOrWhiteSpace(Url) && !string.IsNullOrWhiteSpace(Key);

    /// <summary>Origen que la pantalla puede incrustar.</summary>
    public string? ScreenOrigin =>
        Uri.TryCreate(Screen, UriKind.Absolute, out var uri) ? uri.GetLeftPart(UriPartial.Authority) : null;

    public void EnsureValid()
    {
        if (!string.IsNullOrWhiteSpace(Url) && !IsSafe(Url))
        {
            throw new InvalidOperationException("Racing:Luna:Url debe usar https si no es este mismo equipo: la clave viajaría sin cifrar.");
        }
        if (!string.IsNullOrWhiteSpace(Screen) && !IsSafe(Screen))
        {
            throw new InvalidOperationException("Racing:Luna:Screen no es una dirección válida.");
        }
    }

    private static bool IsSafe(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri)
        && (uri.Scheme == Uri.UriSchemeHttps || (uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback));
}

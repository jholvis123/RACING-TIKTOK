using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using Racing.WebApi.Hosting;

namespace Racing.WebApi.Access;

/// <summary>Reconoce la clave enviada como «Authorization: Bearer».</summary>
public sealed class KeyAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> schemeOptions,
    ILoggerFactory loggers,
    UrlEncoder encoder,
    RacingOptions racing) : AuthenticationHandler<AuthenticationSchemeOptions>(schemeOptions, loggers, encoder)
{
    private const string BearerPrefix = "Bearer ";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var key = ReadKey();
        if (Matches(key, racing.AdminKey))
        {
            return Task.FromResult(Grant(KeyAccess.Screen, KeyAccess.Admin));
        }
        if (Matches(key, racing.BridgeKey))
        {
            return Task.FromResult(Grant(KeyAccess.Bridge));
        }
        // Sin clave de pantalla configurada, algo que solo se admite en desarrollo, cualquiera puede ver.
        if (string.IsNullOrEmpty(racing.ScreenKey) || Matches(key, racing.ScreenKey))
        {
            return Task.FromResult(Grant(KeyAccess.Screen));
        }
        return Task.FromResult(key.Length == 0
            ? AuthenticateResult.NoResult()
            : AuthenticateResult.Fail("Clave incorrecta."));
    }

    private string ReadKey()
    {
        var header = Request.Headers.Authorization.ToString();
        if (header.StartsWith(BearerPrefix, StringComparison.OrdinalIgnoreCase))
        {
            return header[BearerPrefix.Length..].Trim();
        }
        // El navegador no permite cabeceras en un WebSocket: SignalR envía ahí la clave en la URL.
        return Request.Path.StartsWithSegments(KeyAccess.HubPath)
            ? Request.Query["access_token"].ToString()
            : "";
    }

    /// <summary>Comparación en tiempo constante, para no revelar la clave por la duración.</summary>
    private static bool Matches(string sent, string? expected) =>
        !string.IsNullOrEmpty(expected) && CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(sent)),
            SHA256.HashData(Encoding.UTF8.GetBytes(expected)));

    private AuthenticateResult Grant(params string[] roles)
    {
        var identity = new ClaimsIdentity(roles.Select(role => new Claim(ClaimTypes.Role, role)), Scheme.Name);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }
}

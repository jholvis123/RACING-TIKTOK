using Microsoft.AspNetCore.Authentication;

namespace Racing.WebApi.Access;

/// <summary>Acceso por clave: para ver carreras, para administrarlas (que incluye verlas) o para enviar sucesos.</summary>
public static class KeyAccess
{
    public const string Screen = "Screen";
    public const string Admin = "Admin";
    public const string Bridge = "Bridge";
    public const string HubPath = "/hubs/racing";
    private const string Scheme = "Key";

    public static IServiceCollection AddKeyAccess(this IServiceCollection services)
    {
        services
            .AddAuthentication(Scheme)
            .AddScheme<AuthenticationSchemeOptions, KeyAuthenticationHandler>(Scheme, null);
        services.AddAuthorizationBuilder()
            .AddPolicy(Screen, policy => policy.RequireRole(Screen))
            .AddPolicy(Bridge, policy => policy.RequireRole(Bridge))
            .AddPolicy(Admin, policy => policy.RequireRole(Admin));
        return services;
    }
}

using Microsoft.AspNetCore.Authentication;

namespace Racing.WebApi.Access;

/// <summary>Acceso por clave: una para ver carreras y otra, que también permite ver, para administrarlas.</summary>
public static class KeyAccess
{
    public const string Screen = "Screen";
    public const string Admin = "Admin";
    public const string HubPath = "/hubs/racing";
    private const string Scheme = "Key";

    public static IServiceCollection AddKeyAccess(this IServiceCollection services)
    {
        services
            .AddAuthentication(Scheme)
            .AddScheme<AuthenticationSchemeOptions, KeyAuthenticationHandler>(Scheme, null);
        services.AddAuthorizationBuilder()
            .AddPolicy(Screen, policy => policy.RequireRole(Screen))
            .AddPolicy(Admin, policy => policy.RequireRole(Admin));
        return services;
    }
}

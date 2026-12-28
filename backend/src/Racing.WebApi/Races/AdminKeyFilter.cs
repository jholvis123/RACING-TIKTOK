using System.Security.Cryptography;
using System.Text;
using Racing.WebApi.Hosting;

namespace Racing.WebApi.Races;

/// <summary>Exige la clave de administración en la cabecera X-Admin-Key.</summary>
public sealed class AdminKeyFilter(RacingOptions options) : IEndpointFilter
{
    public const string Header = "X-Admin-Key";

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var sent = context.HttpContext.Request.Headers[Header].ToString();
        return string.IsNullOrEmpty(options.AdminKey) || !Matches(sent, options.AdminKey)
            ? Results.Problem("Clave de administración ausente o incorrecta.", statusCode: 401)
            : await next(context);
    }

    /// <summary>Comparación en tiempo constante, para no revelar la clave por la duración.</summary>
    private static bool Matches(string sent, string expected) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(sent)),
            SHA256.HashData(Encoding.UTF8.GetBytes(expected)));
}

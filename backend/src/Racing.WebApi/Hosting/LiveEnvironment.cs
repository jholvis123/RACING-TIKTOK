namespace Racing.WebApi.Hosting;

/// <summary>
/// Entorno para transmitir desde el propio PC. Aplica las exigencias de producción, sin simulador, pero
/// lee las claves de los secretos de usuario y crea las tablas al arrancar, como en desarrollo.
/// </summary>
public static class LiveEnvironment
{
    public static bool IsLive(this IHostEnvironment environment) => environment.IsEnvironment("Live");
}

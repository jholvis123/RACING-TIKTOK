namespace Racing.WebApi.Hosting;

/// <summary>Limita lo que el navegador puede hacer con la pantalla, aunque algo lograra colarse en ella.</summary>
public static class SecurityHeaders
{
    // Angular inserta los estilos de sus componentes en la página: necesitan 'unsafe-inline'.
    private const string BasePolicy =
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; "
        + "font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";

    public static void UseSecurityHeaders(this WebApplication app)
    {
        // Lo único ajeno que se puede incrustar es la imagen de Luna.
        var luna = app.Services.GetRequiredService<RacingOptions>().Luna.ScreenOrigin;
        var policy = luna is null ? BasePolicy : $"{BasePolicy}; frame-src {luna}";
        app.Use((context, next) =>
        {
            context.Response.OnStarting(() =>
            {
                var headers = context.Response.Headers;
                headers.ContentSecurityPolicy = policy;
                headers.XContentTypeOptions = "nosniff";
                headers["Referrer-Policy"] = "no-referrer";
                return Task.CompletedTask;
            });
            return next(context);
        });
    }
}

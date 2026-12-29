namespace Racing.WebApi.Hosting;

/// <summary>Sirve la pantalla del LIVE, que «npm run build» deja en wwwroot.</summary>
public static class ScreenFiles
{
    private const string Index = "index.html";

    /// <summary>Estilos del panel: se cargan aparte y conservan su nombre entre versiones.</summary>
    private const string PanelStyles = "panel.css";

    public static void UseScreen(this WebApplication app)
    {
        if (!app.Environment.IsDevelopment() && !app.Environment.WebRootFileProvider.GetFileInfo(Index).Exists)
        {
            app.Logger.LogWarning("Falta la pantalla. Ejecuta «npm run build» en frontend/ y reinicia el servidor.");
        }
        app.UseDefaultFiles();
        app.UseStaticFiles(new StaticFileOptions
        {
            OnPrepareResponse = context =>
            {
                // Los demás archivos cambian de nombre en cada versión; el índice debe pedirse siempre.
                if (context.File.Name is Index or PanelStyles)
                {
                    context.Context.Response.Headers.CacheControl = "no-cache";
                }
            },
        });
    }

    /// <summary>El panel es otra dirección de la misma aplicación: así se puede recargar o guardar en favoritos.</summary>
    public static void MapPanel(this WebApplication app) => app.MapFallbackToFile("/panel/{*page}", Index);
}

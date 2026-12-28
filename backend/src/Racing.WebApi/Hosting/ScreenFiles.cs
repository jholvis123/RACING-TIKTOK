namespace Racing.WebApi.Hosting;

/// <summary>Sirve la pantalla del LIVE, que «npm run build» deja en wwwroot.</summary>
public static class ScreenFiles
{
    private const string Index = "index.html";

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
                if (context.File.Name == Index)
                {
                    context.Context.Response.Headers.CacheControl = "no-cache";
                }
            },
        });
    }
}

using Racing.WebApi;
using Racing.WebApi.Access;
using Racing.WebApi.Events;
using Racing.WebApi.Games;
using Racing.WebApi.Hosting;
using Racing.WebApi.Hubs;
using Racing.WebApi.Races;
using Racing.WebApi.Simulator;

var builder = WebApplication.CreateBuilder(args);

if (builder.Environment.IsLive())
{
    // Lo que se indique al arrancar manda sobre los secretos, como en desarrollo.
    builder.Configuration.AddUserSecrets<Program>().AddEnvironmentVariables().AddCommandLine(args);
}
builder.AddServerLimits();
builder.Services.AddRacing(builder.Configuration, builder.Environment);
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(json => json.SerializerOptions.Converters.Add(ApiJson.Enums));
builder.Services
    .AddSignalR(options => options.MaximumReceiveMessageSize = 1024)
    .AddJsonProtocol(json => json.PayloadSerializerOptions.Converters.Add(ApiJson.Enums));
var canSimulate = builder.Environment.IsDevelopment() || builder.Configuration.GetValue<bool>("Racing:Simulator");
if (canSimulate)
{
    builder.Services.AddSimulator();
}

var app = builder.Build();
app.UseSecurityHeaders();
app.UseExceptionHandler(new ExceptionHandlerOptions
{
    StatusCodeSelector = error =>
        (error as BadHttpRequestException)?.StatusCode ?? StatusCodes.Status500InternalServerError,
});
app.UseStatusCodePages();
app.UseScreen();
app.UseAuthentication();
app.UseRateLimiter(); // Después: distingue al Bridge y también cuenta las claves incorrectas.
app.UseAuthorization();
app.MapGet("/health", () => Results.Ok());
app.MapRaces();
app.MapEvents();
app.MapGames();
app.MapPanel();
app.MapHub<RacingHub>(KeyAccess.HubPath).RequireAuthorization(KeyAccess.Screen);
if (canSimulate)
{
    app.MapSimulator(isProtected: !app.Environment.IsDevelopment());
}
await app.RestoreRacingAsync();
app.SelectFirstGame();
await app.RunAsync();

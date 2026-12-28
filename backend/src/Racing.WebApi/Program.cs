using System.Text.Json;
using System.Text.Json.Serialization;
using Racing.WebApi.Access;
using Racing.WebApi.Events;
using Racing.WebApi.Hosting;
using Racing.WebApi.Hubs;
using Racing.WebApi.Races;
using Racing.WebApi.Simulator;

var builder = WebApplication.CreateBuilder(args);
var enums = new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseUpper, allowIntegerValues: false);

if (builder.Environment.IsLive())
{
    builder.Configuration.AddUserSecrets<Program>();
}
builder.AddServerLimits();
builder.Services.AddRacing(builder.Configuration, builder.Environment);
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(json => json.SerializerOptions.Converters.Add(enums));
builder.Services
    .AddSignalR(options => options.MaximumReceiveMessageSize = 1024)
    .AddJsonProtocol(json => json.PayloadSerializerOptions.Converters.Add(enums));
if (builder.Environment.IsDevelopment())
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
app.MapHub<RacingHub>(KeyAccess.HubPath).RequireAuthorization(KeyAccess.Screen);
if (app.Environment.IsDevelopment())
{
    app.MapSimulator();
}
await app.RestoreRacingAsync();
await app.RunAsync();

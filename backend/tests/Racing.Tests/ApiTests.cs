using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Racing.Application;

namespace Racing.Tests;

public class ApiTests
{
    private const string AdminKey = "clave-de-prueba-con-32-caracteres-o-mas";
    private const string Actions = "/api/dev/sessions/principal/actions";

    private static WebApplicationFactory<Program> Server(string environment = "Development", IRaceStore? store = null) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment(environment);
            host.UseSetting("ConnectionStrings:Racing", "");
            host.UseSetting("Racing:Rules:CountdownSeconds", "0.2");
            host.UseSetting("Racing:Rules:RaceSeconds", "2");
            host.UseSetting("Racing:AdminKey", AdminKey);
            if (store is not null)
            {
                host.UseSetting("ConnectionStrings:Racing", "Server=sin-uso");
                host.ConfigureTestServices(services => services.AddSingleton(store));
            }
        });

    private static HubConnection Connect(WebApplicationFactory<Program> server) =>
        new HubConnectionBuilder()
            .WithUrl(new Uri(server.Server.BaseAddress, "hubs/racing"), options =>
            {
                options.HttpMessageHandlerFactory = _ => server.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
            })
            .Build();

    private static async Task<JsonElement> Act(HttpClient client, object request)
    {
        var response = await client.PostAsJsonAsync(Actions, request);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<JsonElement> WaitFor(
        HubConnection connection,
        Func<JsonElement, bool> condition)
    {
        var found = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var subscription = connection.On<JsonElement>("RaceUpdated", snapshot =>
        {
            if (condition(snapshot)) found.TrySetResult(snapshot);
        });
        return await found.Task.WaitAsync(TimeSpan.FromSeconds(15));
    }

    [Fact]
    public async Task El_simulador_no_existe_en_produccion()
    {
        await using var server = Server("Production", new StubStore());
        using var client = server.CreateClient();
        var action = await client.PostAsJsonAsync(Actions, new { action = "JOIN" });
        Assert.Equal(HttpStatusCode.NotFound, action.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/dev/simulator")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health")).StatusCode);
    }

    [Fact]
    public async Task La_pantalla_recibe_la_carrera_completa_hasta_el_resultado()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        await using var connection = Connect(server);
        await connection.StartAsync();
        var initial = await connection.InvokeAsync<JsonElement>("Watch", "principal");
        Assert.Equal("WAITING", initial.GetProperty("status").GetString());

        var boosted = WaitFor(connection, s => s.GetProperty("status").GetString() == "RUNNING"
            && s.GetProperty("racers").EnumerateArray().Any(r => r.GetProperty("boosting").GetBoolean()));
        var finished = WaitFor(connection, s => s.GetProperty("status").GetString() == "FINISHED");
        var report = await Act(client, new { action = "JOIN", count = 10 });
        Assert.Equal(10, report.GetProperty("outcomes").GetProperty("ACCEPTED").GetInt32());
        await Act(client, new { action = "GIFT", giftId = "5655" });

        var racer = (await boosted).GetProperty("racers")[0];
        Assert.StartsWith("demo_", racer.GetProperty("username").GetString());
        var podium = await finished;
        Assert.Equal(10, podium.GetProperty("racers").GetArrayLength());
        Assert.Equal(2, podium.GetProperty("racers")[0].GetProperty("finishTime").GetDouble());
    }

    [Fact]
    public async Task Cada_pantalla_recibe_solo_su_sesion()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        await using var connection = Connect(server);
        await connection.StartAsync();
        await connection.InvokeAsync<JsonElement>("Watch", "secundaria");
        await Act(client, new { action = "JOIN", count = 5 });
        var snapshot = await WaitFor(connection, _ => true);
        Assert.Equal(0, snapshot.GetProperty("racers").GetArrayLength());
    }

    [Fact]
    public async Task Produccion_no_arranca_sin_base_de_datos()
    {
        await using var server = Server("Production");
        Assert.Throws<InvalidOperationException>(() => server.CreateClient());
    }

    [Fact]
    public async Task Iniciar_y_finalizar_exigen_la_clave_de_administracion()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        await Act(client, new { action = "JOIN" });
        var races = await client.GetFromJsonAsync<JsonElement>("/api/races/active");
        var id = races[0].GetProperty("id").GetGuid();
        var finish = $"/api/races/{id}/finish";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync(finish, null)).StatusCode);
        client.DefaultRequestHeaders.Add("X-Admin-Key", "incorrecta");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync(finish, null)).StatusCode);

        client.DefaultRequestHeaders.Remove("X-Admin-Key");
        client.DefaultRequestHeaders.Add("X-Admin-Key", AdminKey);
        await Task.Delay(800);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync(finish, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync(finish, null)).StatusCode);
        var unknown = await client.PostAsync($"/api/races/{Guid.NewGuid()}/finish", null);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);

        var board = await client.GetFromJsonAsync<JsonElement>($"/api/races/{id}/leaderboard");
        Assert.Equal("demo_001", board[0].GetProperty("username").GetString());
        var history = await client.GetAsync("/api/races?sessionId=principal");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, history.StatusCode);
    }

    [Fact]
    public async Task El_hub_rechaza_sesiones_inexistentes()
    {
        await using var server = Server();
        await using var connection = Connect(server);
        await connection.StartAsync();
        await Assert.ThrowsAsync<HubException>(() => connection.InvokeAsync<JsonElement>("Watch", "otra"));
    }

    [Fact]
    public async Task El_simulador_informa_de_duplicados_y_de_ordenes_imposibles()
    {
        await using var server = Server();
        using var client = server.CreateClient();
        await Act(client, new { action = "JOIN" });
        var repeated = await Act(client, new { action = "REPEAT_LAST" });
        Assert.Equal(1, repeated.GetProperty("outcomes").GetProperty("DUPLICATE").GetInt32());
        await Act(client, new { action = "RESET_SESSION" });
        var early = await client.PostAsJsonAsync(Actions, new { action = "FINISH_RACE" });
        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        var excessive = await client.PostAsJsonAsync(Actions, new { action = "JOIN", count = 5000 });
        Assert.Equal(HttpStatusCode.BadRequest, excessive.StatusCode);
        var unknown = await client.PostAsJsonAsync(Actions, new { action = "TRAMPA" });
        Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);
    }
}

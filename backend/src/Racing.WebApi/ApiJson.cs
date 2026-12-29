using System.Text.Json;
using System.Text.Json.Serialization;

namespace Racing.WebApi;

/// <summary>Formato común de la API, SignalR y Luna.</summary>
public static class ApiJson
{
    public static readonly JsonStringEnumConverter Enums = new(JsonNamingPolicy.SnakeCaseUpper, allowIntegerValues: false);

    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { Converters = { Enums } };
}

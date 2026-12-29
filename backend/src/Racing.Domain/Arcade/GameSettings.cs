namespace Racing.Domain.Arcade;

/// <summary>Ajustes de un juego. Se cambian desde el panel y valen desde la siguiente partida.</summary>
public sealed record GameSettings
{
    public double CountdownSeconds { get; init; } = 15;

    /// <summary>Duración máxima de una partida.</summary>
    public double RoundSeconds { get; init; } = 240;
    public double ResultsSeconds { get; init; } = 14;

    /// <summary>Encadena partidas mientras haya participantes.</summary>
    public bool AutoStart { get; init; } = true;

    /// <summary>Sin público juegan los BOT: quien abre el LIVE encuentra siempre acción, no una espera.</summary>
    public bool Showcase { get; init; }
    public int MaxPlayers { get; init; } = 200;
    public const int PlayerLimit = 500;

    /// <summary>Con menos gente se completa con participantes automáticos, siempre identificados como BOT.</summary>
    public int MinFighters { get; init; } = 8;
    public double InactiveSeconds { get; init; } = 300;
    public bool CommandsEnabled { get; init; } = true;
    public IReadOnlyList<GameCommand> DisabledCommands { get; init; } = [];

    /// <summary>Tiempo mínimo entre dos órdenes de la misma persona, sean cuales sean.</summary>
    public double CommandIntervalSeconds { get; init; } = 1;

    /// <summary>Espera propia de cada orden; las que faltan usan la del juego.</summary>
    public IReadOnlyDictionary<GameCommand, double> Cooldowns { get; init; } = new Dictionary<GameCommand, double>();
    public bool GiftsEnabled { get; init; } = true;

    /// <summary>Ventajas por regalo que admite cada persona en una partida. Un regalo ayuda, no compra la victoria.</summary>
    public int MaxGiftPowers { get; init; } = 5;
    public double GiftPowerSeconds { get; init; } = 10;
    public int BigGiftDiamonds { get; init; } = 30;
    public int LegendaryGiftDiamonds { get; init; } = 500;

    /// <summary>Oleadas de una partida de zombis.</summary>
    public int Waves { get; init; } = 5;

    public GiftTier TierOf(long diamonds) =>
        diamonds >= LegendaryGiftDiamonds ? GiftTier.Legendary : diamonds >= BigGiftDiamonds ? GiftTier.Big : GiftTier.Normal;

    /// <returns>El motivo por el que no son válidos, o nulo.</returns>
    public string? Problem()
    {
        if (CountdownSeconds is < 0 or > 120 || ResultsSeconds is < 0 or > 120)
        {
            return "La cuenta atrás y los resultados deben durar entre 0 y 120 segundos.";
        }
        if (RoundSeconds is < 1 or > 1800)
        {
            return "La partida debe durar entre 1 segundo y 30 minutos.";
        }
        if (MaxPlayers is < 1 or > PlayerLimit || MinFighters is < 0 or > 50 || MinFighters > MaxPlayers)
        {
            return $"Admite de 1 a {PlayerLimit} participantes, y hasta 50 automáticos.";
        }
        if (Waves is < 1 or > 12 || MaxGiftPowers is < 0 or > 50 || GiftPowerSeconds is < 0 or > 300)
        {
            return "Oleadas o límites de regalos fuera de rango.";
        }
        if (CommandIntervalSeconds is < 0.2 or > 60 || Cooldowns.Values.Any(s => s is < 0 or > 600))
        {
            return "Las esperas entre órdenes están fuera de rango.";
        }
        if (InactiveSeconds is < 10 or > 7200 || BigGiftDiamonds < 1 || LegendaryGiftDiamonds <= BigGiftDiamonds)
        {
            return "Inactividad o categorías de regalo fuera de rango.";
        }
        return null;
    }
}

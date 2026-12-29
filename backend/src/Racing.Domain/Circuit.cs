namespace Racing.Domain;

/// <summary>Un trazado con su nombre; la pantalla elige con él el escenario.</summary>
public sealed record Circuit(string Id, string Name, double Length, SpeedProfile Profile);

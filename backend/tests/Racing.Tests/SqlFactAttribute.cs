namespace Racing.Tests;

/// <summary>Prueba contra SQL Server real. Se omite, y así consta, si no se indica un servidor.</summary>
public sealed class SqlFactAttribute : FactAttribute
{
    public const string Variable = "RACING_TEST_SQL";

    public SqlFactAttribute()
    {
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(Variable)))
        {
            Skip = $"Define {Variable} con la cadena de conexión de un SQL Server de pruebas.";
        }
    }
}

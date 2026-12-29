using System.Globalization;
using System.Text;
using Racing.Domain;

namespace Racing.Application;

/// <summary>Comprueba y limpia los sucesos externos antes de que lleguen al motor.</summary>
public static class LiveEventValidator
{
    public const int MaxIdLength = 128;
    public const int MaxNameLength = 40;
    private const int MaxUnits = 100_000;
    private const int MaxDiamonds = 1_000_000;
    private const int MaxLikes = 10_000;

    /// <summary>TikTok admite 150; más largo no es una orden ni algo que contestar.</summary>
    private const int MaxComment = 500;

    /// <returns>El suceso saneado, o el motivo por el que se rechaza.</returns>
    public static (LiveEvent? Event, string? Error) Validate(LiveEvent candidate)
    {
        if (!IsId(candidate.EventId) || !IsId(candidate.Provider) || !IsId(candidate.UserId))
        {
            return (null, "Identificadores ausentes o demasiado largos.");
        }
        if (!Enum.IsDefined(candidate.Type))
        {
            return (null, "Tipo de suceso desconocido.");
        }
        var username = CleanName(candidate.Username);
        if (username.Length == 0)
        {
            return (null, "Falta el nombre de usuario.");
        }
        if (candidate.Type == LiveEventType.Like)
        {
            return candidate.Likes is < 1 or > MaxLikes
                ? (null, "Cantidad de likes fuera de rango.")
                : (candidate with { Username = username, Gift = null, Comment = null }, null);
        }
        if (candidate.Type != LiveEventType.Gift)
        {
            var comment = candidate.Type == LiveEventType.Comment ? CleanText(candidate.Comment, MaxComment) : null;
            return (candidate with { Username = username, Gift = null, Likes = 0, Comment = comment }, null);
        }
        if (candidate.Gift is not { } gift || !IsId(gift.Id) || CleanName(gift.Name).Length == 0)
        {
            return (null, "Faltan los datos del regalo.");
        }
        if (gift.Count is < 1 or > MaxUnits || gift.Diamonds is < 0 or > MaxDiamonds)
        {
            return (null, "Cantidad o valor del regalo fuera de rango.");
        }
        if (gift.StreakId is { } streak && !IsId(streak))
        {
            return (null, "Identificador de racha no válido.");
        }
        return (candidate with { Username = username, Likes = 0, Comment = null, Gift = gift with { Name = CleanName(gift.Name) } }, null);
    }

    /// <summary>Sin espacios en los extremos: SQL Server los ignora al comparar y mezclaría identidades.</summary>
    private static bool IsId(string? id) =>
        !string.IsNullOrWhiteSpace(id) && id.Length <= MaxIdLength && id.Trim().Length == id.Length;

    /// <summary>Quita caracteres de control y de formato, que podrían alterar el texto en pantalla.</summary>
    private static string CleanName(string? name) => CleanText(name, MaxNameLength);

    private static string CleanText(string? name, int maxLength)
    {
        var builder = new StringBuilder();
        var length = 0;
        foreach (var rune in (name ?? "").EnumerateRunes())
        {
            var category = Rune.GetUnicodeCategory(rune);
            var isJoiner = rune.Value == 0x200D; // Une emojis compuestos.
            if (category is UnicodeCategory.Control || (category is UnicodeCategory.Format && !isJoiner))
            {
                continue;
            }
            if (++length > maxLength)
            {
                break;
            }
            builder.Append(rune);
        }
        return builder.ToString().Trim();
    }
}

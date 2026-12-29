using System.Globalization;
using System.Text;

namespace Racing.Domain.Arcade;

public enum GameKind
{
    Racing,
    Zombies,
    Arena,
}

/// <summary>Lo único que un comentario puede pedir. Un texto que no encaja no hace nada.</summary>
public enum GameCommand
{
    Join,
    Turbo,
    Shield,
    Left,
    Right,
    Jump,
    Repair,
    Attack,
    Defend,
    Heal,
    Reload,
    Rescue,
    Collect,
    Hide,
    Run,
    Soldier,
    Medic,
    Engineer,
    Scout,
    Sniper,
}

/// <summary>Traduce un comentario a una orden del juego. Nunca interpreta nada más que esta lista.</summary>
public static class CommandParser
{
    /// <summary>Con más palabras es conversación, no una orden.</summary>
    private const int MaxWords = 3;

    private static readonly Dictionary<string, GameCommand> Words = Build(
        (GameCommand.Join, "join jugar juego entrar unirme participar"),
        (GameCommand.Turbo, "turbo nitro acelerar acelera"),
        (GameCommand.Shield, "escudo shield"),
        (GameCommand.Left, "izquierda izq left"),
        (GameCommand.Right, "derecha der right"),
        (GameCommand.Jump, "salto saltar salta jump"),
        (GameCommand.Repair, "reparar repara repair"),
        (GameCommand.Attack, "atacar ataca ataque disparar dispara golpear golpea pegar pega attack"),
        (GameCommand.Defend, "defender defiende defensa cubrirme defend"),
        (GameCommand.Heal, "curar cura curarme heal"),
        (GameCommand.Reload, "recargar recarga reload"),
        (GameCommand.Rescue, "rescatar rescata revivir revive rescue"),
        (GameCommand.Collect, "recoger recoge suministros collect"),
        (GameCommand.Hide, "esconderse escondete esconder esconderme ocultar hide"),
        (GameCommand.Run, "correr corre huir huye escapar escapa run"),
        (GameCommand.Soldier, "soldado"),
        (GameCommand.Medic, "medico medica doctor"),
        (GameCommand.Engineer, "ingeniero ingeniera"),
        (GameCommand.Scout, "explorador exploradora"),
        (GameCommand.Sniper, "francotirador francotiradora sniper"));

    private static readonly Dictionary<GameKind, HashSet<GameCommand>> Known = new()
    {
        [GameKind.Racing] =
        [
            GameCommand.Join, GameCommand.Turbo, GameCommand.Shield, GameCommand.Left, GameCommand.Right,
            GameCommand.Jump, GameCommand.Repair,
        ],
        [GameKind.Zombies] =
        [
            GameCommand.Join, GameCommand.Attack, GameCommand.Defend, GameCommand.Heal, GameCommand.Reload,
            GameCommand.Rescue, GameCommand.Collect, GameCommand.Hide, GameCommand.Repair, GameCommand.Soldier,
            GameCommand.Medic, GameCommand.Engineer, GameCommand.Scout, GameCommand.Sniper, GameCommand.Run,
            GameCommand.Left, GameCommand.Right,
        ],
        [GameKind.Arena] =
        [
            GameCommand.Join, GameCommand.Run, GameCommand.Jump, GameCommand.Left, GameCommand.Right,
            GameCommand.Hide, GameCommand.Attack, GameCommand.Defend, GameCommand.Heal,
        ],
    };

    public static IReadOnlyCollection<GameCommand> CommandsOf(GameKind game) => Known[game];

    public static GameCommand? Parse(GameKind game, string? comment)
    {
        if (string.IsNullOrWhiteSpace(comment) || comment.Length > 60)
        {
            return null;
        }
        var words = Fold(comment).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return words.Length is > 0 and <= MaxWords
            && Words.TryGetValue(words[0], out var command)
            && Known[game].Contains(command)
                ? command
                : null;
    }

    private static Dictionary<string, GameCommand> Build(params (GameCommand Command, string Words)[] entries) =>
        entries
            .SelectMany(e => e.Words.Split(' ').Select(word => (Word: Fold(word), e.Command)))
            .ToDictionary(e => e.Word, e => e.Command);

    /// <summary>Minúsculas, sin tildes ni signos y sin letras repetidas: «¡¡TURBOOO!!» es «turbo».</summary>
    private static string Fold(string text)
    {
        var folded = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }
            var next = char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c) : ' ';
            if (folded.Length == 0 || folded[^1] != next)
            {
                folded.Append(next);
            }
        }
        return folded.ToString();
    }
}

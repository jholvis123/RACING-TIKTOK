using Racing.Domain.Arcade;

namespace Racing.Application.Arcade;

/// <param name="Text">Con {0}, {1}… donde va cada nombre: Luna decide cómo se pronuncian y si se pueden decir.</param>
/// <param name="Interrupts">Corta lo que Luna esté diciendo.</param>
/// <param name="ValidSeconds">Después ya no tiene sentido decirlo.</param>
public sealed record Narration(string Text, IReadOnlyList<string> Names, int Priority, bool Interrupts, double ValidSeconds);

/// <summary>
/// Convierte lo que ocurre en el motor en frases de Luna. Las frases están escritas a mano: llegan al
/// instante y nunca cuentan algo que no ha pasado. Elige lo más importante y deja huecos para conversar.
/// </summary>
public sealed class Narrator
{
    private const double MinGapSeconds = 6;
    private const double UrgentGapSeconds = 2.5;
    private const double MaxAgeSeconds = 5;
    private readonly List<(Moment Moment, double At)> waiting = [];
    private readonly Dictionary<MomentKind, int> used = [];
    private double spokenAt = -60;

    public void Observe(GameKind game, IEnumerable<Moment> moments, double now)
    {
        foreach (var moment in moments)
        {
            if (Lines(game, moment).Length > 0)
            {
                waiting.Add((moment, now));
            }
        }
    }

    public void Clear() => waiting.Clear();

    /// <returns>Lo siguiente que debe decir, o nulo si es mejor callar.</returns>
    public Narration? Next(GameKind game, double now)
    {
        waiting.RemoveAll(w => now - w.At > MaxAgeSeconds);
        if (waiting.Count == 0)
        {
            return null;
        }
        // La más importante; entre iguales, la más reciente.
        var (moment, _) = waiting.OrderBy(w => w.Moment.Priority).ThenByDescending(w => w.At).First();
        var isUrgent = moment.Priority <= MomentPriority.RoundEnd;
        if (now - spokenAt < (isUrgent ? UrgentGapSeconds : MinGapSeconds))
        {
            return null;
        }
        waiting.RemoveAll(w => w.Moment.Priority >= moment.Priority);
        spokenAt = now;
        var lines = Lines(game, moment);
        var turn = used.GetValueOrDefault(moment.Kind);
        used[moment.Kind] = turn + 1;
        var text = lines[turn % lines.Length].Replace("{n}", $"{moment.Amount}", StringComparison.Ordinal)
            .Replace("{d}", moment.Detail ?? "", StringComparison.Ordinal);
        return new Narration(
            text,
            [moment.Name ?? "", moment.Other ?? ""],
            (int)moment.Priority,
            moment.Priority == MomentPriority.Emergency,
            isUrgent ? 8 : 5);
    }

    private static string[] Lines(GameKind game, Moment m) => m.Kind switch
    {
        MomentKind.RoundSoon => game switch
        {
            GameKind.Racing =>
            [
                "¡Preparen motores! La próxima carrera es en {d}. Escribe turbo, escudo, izquierda, derecha o salto para manejar tu coche.",
                "¡Todos a la parrilla de salida! Hoy corremos en {d}. Toca la pantalla para ganar velocidad.",
                "Se viene otra carrera, esta vez en {d}. Escribe jugar y ya tienes tu coche.",
            ],
            GameKind.Zombies =>
            [
                "El pueblo está lleno de zombis y salen por todos lados. Toca la pantalla para disparar más rápido, o escribe atacar.",
                "Supervivientes, revisen su munición. Pueden elegir clase escribiendo soldado, médico, ingeniero, explorador o francotirador.",
                "Atención, equipo: nadie sobrevive solo esta noche. Escribe jugar y ya estás dentro.",
            ],
            _ =>
            [
                "¡Bienvenidos a la isla! Solo uno quedará en pie. Toca la pantalla para correr y escribe atacar para embestir.",
                "La tormenta se está formando sobre la isla. Escribe jugar para entrar antes de que empiece.",
                "¿Listos para sobrevivir? Recuerden: con saltar esquivan los temblores y las trampas.",
            ],
        },
        MomentKind.RoundStarted => game switch
        {
            GameKind.Racing => ["¡Luces verdes y arrancamos! {n} coches en pista.", "¡Y salen disparados! Ojo con el aceite y las rocas."],
            GameKind.Zombies => ["¡Somos {n} y la tierra ya se mueve! No se separen.", "¡A las calles! Busquen las cajas verdes: dan mejores armas."],
            _ => ["¡Empieza la supervivencia! {n} participantes y una sola corona.", "¡A correr! Desde ahora la isla decide quién se queda."],
        },
        MomentKind.BigGift => game switch
        {
            GameKind.Racing => ["¡Qué detalle, {0}! Ese regalo enciende el turbo de tu coche.", "¡Gracias, {0}! Miren cómo sale disparado ese coche."],
            GameKind.Zombies => ["¡{0} manda refuerzos! Llegan una torreta y armas nuevas.", "¡Gracias, {0}! Tu ayuda acaba de salvar a medio equipo."],
            _ => ["¡{0} recibe un escudo y caen suministros para todos! Muchas gracias.", "¡Gracias, {0}! Se viene una lluvia de suministros."],
        },
        MomentKind.Winner when m.Name is null => [],
        MomentKind.Winner => game == GameKind.Racing
            ?
            [
                "¡Bandera a cuadros! ¡{0} gana la carrera! Un aplauso, por favor.",
                "¡Se acabó! La victoria es para {0}. ¡Qué manera de conducir!",
                "¡{0} cruza la meta en primer lugar! ¿Quién se anima a quitarle el trono?",
            ]
            :
            [
                "¡Tenemos ganador! ¡{0} es la última persona en pie!",
                "¡La isla ya tiene leyenda, y se llama {0}!",
                "¡{0} sobrevivió a todo! Felicidades, te ganaste la corona.",
            ],
        MomentKind.CollectiveWin =>
        [
            "¡Lo logramos! ¡El pueblo es nuestro! La persona más valiosa del equipo fue {0}.",
            "¡Amanece y seguimos aquí! Gran trabajo de todos, y en especial de {0}.",
        ],
        MomentKind.CollectiveLoss =>
        [
            "La horda se queda con el pueblo. Pelearon con todo, y {0} aguantó como nadie. ¿Lo intentamos otra vez?",
            "Nos superaron esta vez. La próxima, más gente rescatando. {0}, gran partida.",
        ],
        MomentKind.LeaderChanged =>
        [
            "¡Cambio de líder! {0} se pone en cabeza.",
            "¡Pero qué acaba de pasar! ¡{0} le quita el primer puesto a {1}!",
            "¡{0} pasa por fuera y ya manda en la carrera!",
        ],
        MomentKind.Ability =>
        [
            "¡{0} activa el turbo! Esto se está poniendo interesante.",
            "¡Turbo de {0}! ¡Agárrense!",
        ],
        MomentKind.Crash =>
        [
            "¡Uy! {0} se va de lado. Escribe reparar para recuperar tu coche.",
            "¡Golpe para {0}! Con un escudo eso no pasaba.",
            "¡Trompo de {0}! Todavía queda carrera para remontar.",
        ],
        MomentKind.FinalSprint =>
        [
            "¡Últimos treinta segundos! Los toques y regalos valen el doble. Manda {0}.",
            "¡Recta final! {0} va delante, pero nada está decidido.",
        ],
        MomentKind.WaveStarted => m.Amount == 1
            ? ["¡Primera oleada! Mantengan la calma y disparen.", "¡Ahí vienen! Oleada número uno."]
            : ["¡Oleada {n}! Vienen más y con más ganas.", "¡Atentos, empieza la oleada {n}! Toquen la pantalla y disparen."],
        MomentKind.WaveCleared =>
        [
            "¡Oleada {n} superada! Respiren y busquen armas.",
            "¡Limpio! La oleada {n} es historia. Unos segundos de descanso.",
        ],
        MomentKind.BossArrived =>
        [
            "¡Alerta máxima! ¡Llega el gigante! ¡Todos a atacar!",
            "¡Tiembla el suelo! Es el jefe de la horda. ¡Concentren el fuego!",
        ],
        MomentKind.BossDefeated => m.Name is null
            ? ["¡El gigante ha caído!"]
            : ["¡Cayó el gigante! El golpe final fue de {0}.", "¡{0} remata al jefe! ¡Increíble!"],
        MomentKind.TeamInDanger => ["¡Solo quedan {n} en pie! ¡Rescaten a los caídos!", "¡Esto se pone feo! Quedan {n}. Si caíste, toca la pantalla para levantarte."],
        MomentKind.BarricadeBroken =>
        [
            "¡Rompieron una barricada! Con reparar levantas otra.",
            "¡Se acabó esa barricada! ¿Quién pone la siguiente?",
        ],
        MomentKind.PlayerDown =>
        [
            "¡{0} ha caído! Toca la pantalla para levantarte.",
            "¡Perdemos a {0}! Todavía pueden rescatarle.",
        ],
        MomentKind.PlayerRescued =>
        [
            "¡{1} rescata a {0}! Así se juega en equipo.",
            "¡{0} vuelve a la pelea gracias a {1}!",
        ],
        MomentKind.PlayerRose =>
        [
            "¡{0} se levanta y vuelve a la pelea!",
            "¡{0} no se rinde! Otra vez en pie.",
        ],
        MomentKind.SupplyDrop => game == GameKind.Zombies
            ? ["¡Cajas con armas! Escribe recoger.", "Llegaron armas mejores. ¿Quién las recoge?"]
            : ["¡Caen suministros! El primero en llegar se los queda.", "Cajas nuevas en la isla. Cúrate mientras puedas."],
        MomentKind.HordeEvent => m.Detail == "niebla"
            ? ["Se levanta la niebla. Casi no vemos. Mucho cuidado."]
            : ["¡Vienen corriendo! ¡Zombis rápidos!"],
        MomentKind.ZoneMoves =>
        [
            "¡La zona segura se cierra! Quedan {n}. ¡Corran!",
            "¡Muévanse! El anillo ya viene y quedan {n} en pie.",
        ],
        MomentKind.PlayerInDanger =>
        [
            "¡{0}, sal de la tormenta! Escribe correr.",
            "¡A {0} le queda poquita vida! Escribe curar.",
        ],
        MomentKind.Eliminated => m.Other is null
            ? ["{0} se despide de la isla. Quedan {n}.", "¡Eliminado {0}! Ya solo son {n}.", "La isla se lleva a {0}. Siguen {n} en pie."]
            : ["¡{1} deja fuera a {0}! Quedan {n}.", "¡Qué golpe de {1}! {0} queda fuera."],
        MomentKind.HazardSoon => m.Detail switch
        {
            "tormenta" => ["¡Rayos! Salgan de los círculos marcados."],
            "terremoto" => ["¡Terremoto! ¡Escriban saltar, ya!"],
            "inundacion" => ["Sube el agua en parte de la isla. Aléjense."],
            "animal" => ["¡Hay un lobo suelto! Escóndanse o corran."],
            "toxica" => ["Nube tóxica en la isla. No se queden dentro."],
            "meteoritos" => ["¡Lluvia de meteoritos! Cambien de carril.", "¡Cuidado arriba! Caen meteoritos sobre la pista."],
            _ => [],
        },
        MomentKind.LastThree => ["¡Solo quedan {n}! Aquí se decide todo.", "¡Final de infarto! Quedan {n} en la isla."],
        _ => [],
    };
}

public enum LunaState
{
    /// <summary>Sin dirección ni clave configuradas.</summary>
    Off,
    Connected,
    Unreachable,
}

/// <summary>Lo que quien presenta le ha pedido a Luna de viva voz.</summary>
/// <param name="Game">El juego que quiere ver; nulo, el cuarto de Luna.</param>
public sealed record LunaWish(GameKind? Game);

/// <summary>Conexión con Luna. Nunca bloquea ni detiene un juego: si Luna no está, se juega sin narración.</summary>
public interface ILunaLink
{
    LunaState State { get; }
    void Narrate(Narration narration);

    /// <summary>Le pasa un suceso del LIVE para que converse. No recibe las órdenes del juego.</summary>
    void Forward(Racing.Domain.LiveEvent liveEvent);
    void SetViewers(int count);

    /// <summary>Le dice que acompaña a un juego, para que no cuente historias mientras tanto.</summary>
    /// <param name="game">Nulo si no se ve ninguno.</param>
    void Accompany(GameKind? game);

    /// <summary>La última petición de cambiar de pantalla, una sola vez.</summary>
    LunaWish? TakeWish();
}

public sealed class NoLuna : ILunaLink
{
    public LunaState State => LunaState.Off;

    public LunaWish? TakeWish() => null;

    public void Narrate(Narration narration)
    {
    }

    public void Forward(Racing.Domain.LiveEvent liveEvent)
    {
    }

    public void SetViewers(int count)
    {
    }

    public void Accompany(GameKind? game)
    {
    }
}

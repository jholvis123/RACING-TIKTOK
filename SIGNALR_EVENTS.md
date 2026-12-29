# SignalR

Hub: `/hubs/racing`. Es de solo lectura: ningún mensaje del cliente modifica un juego.

| Mensaje | Dirección | Contenido |
|---|---|---|
| `Watch(sesión)` | Cliente a servidor | Suscribe a la sesión y devuelve su `RaceSnapshot` actual. Falla si no existe |
| `WatchStage(sesión)` | Cliente a servidor | Suscribe a los tres juegos y devuelve cuál se emite |
| `StageUpdated` | Servidor a cliente | Juego, pausa, votación, estado de Luna y si se ve su cuarto. Cada segundo y al cambiar |
| `RaceUpdated` | Servidor a cliente | `RaceSnapshot` completo, 10 veces por segundo, durante una carrera |
| `ArcadeUpdated` | Servidor a cliente | `ArcadeSnapshot` completo, 10 veces por segundo, en zombis e isla |

Los contratos están en `frontend/src/app/core/race-snapshot.ts` y `arcade-snapshot.ts`, y en `RaceSnapshot.cs` y `Arcade/ArcadeSnapshot.cs` de `backend/src/Racing.Application`; ambos lados deben cambiar a la vez.

`ArcadeSnapshot` omite los campos con su valor por defecto y a los eliminados que no están entre los cinco primeros. Por eso con 500 personas ocupa unos 180 KB y no más.

Cada envío contiene el estado completo, así que perder uno no importa. Tras reconectar, el cliente llama de nuevo a `Watch`.

Una racha de regalos es un solo suceso: conserva su `id` y su `count` crece.

`viewers` es el número de espectadores del LIVE, o `null` si hace más de 2 minutos que no llega.

En la carrera, `interaction` reúne lo que el público puede lograr:

| Campo | Contenido |
|---|---|
| `likes`, `likeGoal`, `crowdBoost` | Avance hacia el turbo para todos, y si está activo |
| `finalSprint` | Los regalos y likes dan más impulso |
| `spotlight` | A quién debe seguir la cámara, o `null` |
| `supporters` | Hasta tres personas, por monedas regaladas en la carrera |
| `guide` | Las cifras que la pantalla explica al público |

Cada regalo trae su `tier` (`NORMAL`, `BIG` o `LEGENDARY`) y cada corredor, `gold` si su coche es dorado.

## Avisos puntuales

`WatchEvents(sesión)` suscribe a los avisos, que son independientes del estado completo. La pantalla no los usa: un aviso puede perderse en una reconexión y el estado ya lo incluye todo. Sirven para otros clientes, como un panel o un marcador, y el simulador los muestra.

| Aviso | Contenido | Cuándo |
|---|---|---|
| `PlayerJoined` | Espectador | Recibe un coche con la carrera abierta |
| `PlayerBoosted` | Espectador, regalo, unidades e impulso pendiente | Un regalo suma impulso. En una racha, uno por aviso |
| `RaceStarted` | Nombre, duración y participantes | Empieza a correr el tiempo |
| `LeaderboardUpdated` | Diez primeros | Cambia el orden de esos puestos; hasta 10 por segundo |
| `RaceFinished` | Clasificación oficial completa | Termina la carrera |

No existe `PlayerFinished`: la carrera es por tiempo y todos terminan a la vez, así que `RaceFinished` ya lo dice todo en un solo mensaje.

## Acceso

El hub exige la clave de pantalla, ver [API](API.md#acceso). El cliente la entrega con `accessTokenFactory`. En la pantalla se escribe al final del enlace: `#clave=...`.

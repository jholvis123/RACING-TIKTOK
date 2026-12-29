# API del backend

Dirección en desarrollo: `http://localhost:5080`. Las enumeraciones viajan en mayúsculas (`RACE_FULL`). Los errores usan el formato estándar *problem details*.

| Método y ruta | Entorno | Uso |
|---|---|---|
| `GET /` | Todos | Pantalla del LIVE, sin datos. Pide la clave al conectarse |
| `GET /health` | Todos | Indica que el servicio responde |
| `GET /api/races/active` | Todos | Carrera actual de cada sesión |
| `GET /api/races?sessionId=&beforeNumber=&take=` | Todos | Carreras terminadas, de la más reciente a la más antigua. `take`: de 1 a 100 (predeterminado: 20) |
| `GET /api/races/{id}` | Todos | Una carrera |
| `GET /api/races/{id}/leaderboard` | Todos | Clasificación, provisional o final |
| `POST /api/races/{id}/start` | Todos | Inicia la carrera actual. Requiere clave |
| `POST /api/races/{id}/finish` | Todos | Finaliza la carrera actual. Requiere clave |
| `POST /api/sessions/{sesión}/events` | Todos | Recibe sucesos del Bridge. Requiere su clave |
| `PUT /api/sessions/{sesión}/audience` | Todos | Recibe del Bridge cuántos espectadores hay: `{ "viewers": 153 }`. Requiere su clave |
| `/api/admin/...` | Todos | Panel, ver [más abajo](#panel). Requiere la clave de administración |
| `/hubs/racing` | Todos | Estado del juego, ver [SignalR](SIGNALR_EVENTS.md) |
| `GET /api/dev/simulator` | Desarrollo | Sesiones y regalos de ejemplo |
| `POST /api/dev/sessions/{sesión}/actions` | Desarrollo | Ejecuta una acción del simulador |

Fuera de desarrollo, las rutas `/api/dev` no existen y devuelven 404.

El historial devuelve 503 si el servidor funciona sin base de datos.

No hay una ruta para crear carreras: cada sesión prepara la siguiente por sí sola.

## Acceso

La clave se envía en la cabecera `Authorization: Bearer <clave>`.

| Clave | Permite | Si falta en la configuración |
|---|---|---|
| `Racing:ScreenKey` | Ver carreras, por API y por SignalR | En desarrollo, acceso abierto. En producción, el servidor no arranca |
| `Racing:AdminKey` | Lo anterior, iniciar y finalizar | Nadie puede iniciar ni finalizar por la API |
| `Racing:BridgeKey` | Enviar sucesos y nada más | No se acepta ningún suceso externo |

Deben ser distintas, tener 32 caracteres o más y definirse fuera del repositorio, con `dotnet user-secrets` o con variables como `Racing__ScreenKey`. Sin clave válida la respuesta es 401; con una clave sin permiso suficiente, 403.

Quien tenga el enlace de la pantalla puede ver la carrera, pero no modificarla. No lo muestres en directo.

## Límites

Por encima de 20 peticiones por segundo y dirección, con ráfagas de 100, la respuesta es 429. Las claves incorrectas también cuentan. El Bridge tiene un cupo propio, que nadie más puede agotar. El detalle está en [Despliegue](DEPLOYMENT.md#límites).

No se admiten peticiones desde páginas de otro origen (CORS).

## Sucesos del Bridge

Una lista de 1 a 200 sucesos. `gift` solo acompaña a `GIFT` y `likes`, a `LIKE`:

```json
[{
  "eventId": "7301", "provider": "tiktok", "type": "GIFT",
  "userId": "77", "username": "Ana", "timestamp": "2026-12-28T10:00:00Z",
  "gift": { "id": "5655", "name": "Rose", "diamonds": 1, "count": 3, "streakId": "4242" }
}]
```

En una racha, `count` es el total acumulado. Los tipos son `JOIN`, `LEAVE`, `FOLLOW`, `GIFT`, `COMMENT` y `LIKE`. En este último, `likes` va de 1 a 10.000 y cuenta solo los de ese aviso.

Un suceso no válido no afecta al resto. La respuesta los separa: `{ "outcomes": { "ACCEPTED": 2 }, "rejected": [{ "eventId": "3", "error": "..." }] }`. Reenviar un lote es seguro: lo ya procesado cuenta como `DUPLICATE`.

## Panel

Todas las rutas empiezan por `/api/admin` y exigen `Racing:AdminKey`. La página `/panel#clave=...` las usa. Una orden aceptada devuelve 204; una imposible, 409.

| Ruta | Uso |
|---|---|
| `GET /sessions`, `/server`, `/logs` | Sesiones, carga del servidor y últimos registros |
| `GET /sessions/{sesión}` | Qué se juega, participantes, tiempo y Luna |
| `GET /sessions/{sesión}/players` | Clasificación actual |
| `POST /sessions/{sesión}/select` | Cambia de juego: `{ "game": "ARENA" }` (`RACING`, `ZOMBIES`) |
| `POST /sessions/{sesión}/start`, `/pause`, `/resume`, `/finish`, `/restart` | Control de la partida |
| `POST /sessions/{sesión}/luna` | El juego espera y se ve el cuarto de Luna. Se vuelve con `select` o `resume` |
| `POST /sessions/{sesión}/vote` | El público elige el siguiente juego en 25 s |
| `POST /sessions/{sesión}/event` | Provoca un suceso en zombis o isla |
| `PUT /sessions/{sesión}/options` | Avisos a Luna y circuito fijo |
| `GET` y `PUT /sessions/{sesión}/settings/{juego}` | Ajustes, desde la siguiente partida |
| `GET /sessions/{sesión}/rounds`, `/stats`, `GET /rounds/{id}` | Historial. 503 sin base de datos |

## Acciones del simulador

Además de en desarrollo, está disponible con `Racing:Simulator` y la clave de administración, para ensayar. Quítalo antes del LIVE.

```json
{ "action": "GIFT", "count": 1, "giftId": "5655" }
```

`count` va de 1 a 500 (predeterminado: 1). `giftId` solo se usa con regalos.

| Acción | Efecto |
|---|---|
| `JOIN` | Entran `count` espectadores nuevos |
| `JOIN_AGAIN` | Repite la entrada de alguien presente |
| `FOLLOW`, `COMMENT` | Un seguidor o un comentario |
| `LIKE` | `count` likes de alguien |
| `GIFT` | Un regalo suelto de `count` unidades |
| `STREAK` | Una racha de `count` avisos |
| `LEAVE`, `RECONNECT` | Desconecta o reconecta a alguien |
| `REPEAT_LAST` | Reenvía el último suceso; debe ignorarse |
| `START_RACE`, `FINISH_RACE`, `RESET_SESSION` | Control de la carrera |
| `AUTO_ON`, `AUTO_OFF` | Actividad espontánea cada segundo |

La respuesta indica qué hizo el motor: `{ "sent": 5, "outcomes": { "ACCEPTED": 5 }, "auto": false }`.

| Resultado | Significado |
|---|---|
| `ACCEPTED` | Procesado |
| `DUPLICATE` | Ya se había procesado |
| `RACE_FULL` | Sin plaza en esta carrera |
| `IGNORED` | Sin efecto |

Una orden imposible, como finalizar una carrera que no ha empezado, devuelve 409.

# Arquitectura

## Principio

El servidor decide y la pantalla dibuja. Puestos, golpes, disparos, tiempos y ganadores se calculan en .NET. Luna solo cuenta lo que ya ha ocurrido.

```
Simulador (desarrollo) ─┐
                        ├─ LiveEvent ─> GameHost ─> Racing | Zombies | Arena
Bridge de TikTok ───────┘                  │  │
                                           │  └─ momentos ─> Narrator ─> Luna
                                 estado completo (10/s)
                                           │ SignalR
                                   Pantalla y panel
```

El simulador y TikTok comparten entrada, validación y motor.

## Estructura de `backend/src`

| Proyecto | Contenido |
|---|---|
| `Racing.Domain` | Carrera, sesión, jugadores, regalos y reglas. En `Arcade/`, zombis, isla y lo que comparten. Sin dependencias |
| `Racing.Application` | Validación de sucesos, sesiones concurrentes, contrato de estado, `GameHost` (qué juego recibe los sucesos) y `Narrator` (qué se cuenta a Luna) |
| `Racing.Infrastructure` | Entity Framework Core: tablas, migraciones y `SqlRaceStore` |
| `Racing.WebApi` | Reloj, SignalR, configuración, panel, simulador y envío a Luna |

La carpeta `Access` comprueba las claves y `Events` recibe los sucesos del Bridge. La carpeta `Races` de `Racing.WebApi` contiene la API de carreras.

```
SessionHost ─> RaceJournal (cola) ─> JournalWriterService ─> IRaceStore ─> SQL Server
```

## Estructura de `bridge/racing_bridge`

Proceso Python independiente. Si falla, la carrera continúa.

```
EventSource (TikTokLive) ─> Supervisor ─> EventSender (cola) ─> POST /api/sessions/{sesión}/events
```

| Módulo | Contenido |
|---|---|
| `events.py`, `source.py` | Suceso normalizado y contrato de proveedor |
| `tiktok_source.py` | Único módulo que conoce TikTokLive |
| `supervisor.py` | Reconexión y filtro de duplicados |
| `backend.py` | Cola ordenada y reintentos hacia el servidor |

## Estructura de `frontend/src/app`

| Carpeta | Contenido |
|---|---|
| `core/` | Contrato de estado y conexión con el servidor |
| `dev/` | Panel del simulador; no entra en producción |
| `features/broadcast/` | Pantalla que se transmite |
| `features/panel/` | Panel de administración |
| `features/broadcast/rehearsal/` | Medidas para preparar el LIVE, con `?ensayo=si` |
| `features/broadcast/hud/` | Encabezado, clasificación, eventos, regalos, cuenta atrás y podio |
| `game/arcade/` | Lo común a zombis e isla: personajes, golpes, barras, daño y cámara |
| `game/zombies/`, `game/arena/` | El pueblo y la isla |
| `game/track/` | Trazado, pista, cielo y entorno |
| `game/vehicles/` | Flota, material y movimiento de cada jugador |
| `game/vehicles/car/` | Geometría del coche por piezas |
| `game/effects/` | Llamas, estelas, chispas y luz bajo el coche |
| `game/theme/` | Ambientes: atardecer, noche y día |
| `game/rendering/` | Ampliación de materiales y efectos de pantalla |
| `game/audio/` | Motor, derrape y turbo; los archivos están en `public/sounds/` |
| `game/camera/` | Cámara trasera |
| `game/state/` | Interpolación, carriles y elección del coche enfocado |
| `game/engine/` | Bucle, escena, render y liberación de recursos |
| `game/config/` | Parámetros visuales |

## Decisiones

- **Snapshots completos, no eventos sueltos.** Tras una desconexión basta recibir uno para recuperar el estado.
- **Retardo de 220 ms** al dibujar, para interpolar entre dos snapshots.
- **Carriles solo visuales.** Si varios coches coinciden, se reparten en carriles o filas. Su distancia oficial no cambia.
- **Cámara anclada al coche.** Solo se suavizan rumbo, distancia y campo visual, para que no vibre a gran velocidad. Sigue al líder y mantiene cada plano al menos 4 s.
- **Coche reemplazable.** Un modelo GLB puede sustituir a `createCarGeometry` si incluye los atributos `aTint` y `aFinish`.
- **Flota instanciada.** Todos los coches comparten 5 mallas; el color, el turbo y el freno van por instancia. Entrar o salir solo crea o libera una etiqueta. Los 28 más cercanos llevan todo el detalle; el resto, o a más de 55 m, un modelo de 964 triángulos.
- **Ambientes como datos.** Un ambiente es un objeto `Theme`; sus valores llegan a los shaders por uniformes compartidos. Los reflejos de la pintura se generan a partir de su cielo.
- **Dos calidades.** `alta` añade resplandor y acabado final; `baja` los omite. Las etiquetas se dibujan después para que sigan nítidas.
- **Calidad automática.** Por debajo de 27 FPS durante 8 s se baja un paso: sin efectos, 75 % y 60 % de resolución. No sube sola, para que el LIVE no alterne entre dos aspectos. El umbral es menor que 30 porque hay fuentes de captura limitadas a 30 FPS. Se ajusta en `scene-config.ts`.
- **De delante hacia atrás.** Los coches se dibujan antes que la pista, y el suelo y el cielo al final. Así no se calculan píxeles ocultos.
- **Corte de conexión a los 5 s.** Sin noticias del servidor en ese tiempo, la pantalla se reconecta.
- **Materiales ampliados.** `patchShader` modifica los materiales de Three.js y falla de forma visible si una versión nueva cambia sus fragmentos.
- **`dev/` solo existe en desarrollo.** `angular.json` añade su ruta mediante `fileReplacements`.
- **HUD en unidades `cqw`.** Escala con el ancho del escenario y conserva el diseño en cualquier resolución 9:16.
- **Zonas libres.** El HUD deja libres la parte superior y la inferior, donde TikTok superpone el perfil y el chat. Las medidas son aproximadas y se ajustan en `broadcast.css`; falta contrastarlas con un LIVE real.
- **Etiquetas selectivas.** Solo se muestran las que caben enteras y no pisan otro coche ni otra etiqueta. Tienen prioridad los coches cercanos.
- **Los comentarios no se muestran.** Solo se indica quién comenta, porque el texto no está moderado.
- **Iconos:** `@lucide/angular` (licencia ISC); solo se incluyen los utilizados.
- **Administración aparte.** La pantalla de transmisión no contiene controles. El panel está en `/panel` y exige su propia clave.

- **El servidor entrega la pantalla.** `npm run build` la deja en `wwwroot`. Una sola dirección y un solo proceso, sin CORS.
- **Recargar ante un fallo de vídeo.** La pantalla no guarda nada propio: recargarla es más seguro que reconstruir la escena por partes.
- **Entorno `Live`.** Transmitir desde el propio PC exige lo mismo que producción, pero lee las claves de los secretos de usuario y crea las tablas.

### Seguridad

- **Tres claves con permisos separados.** Quien ve la carrera no puede alterarla y el Bridge solo puede enviar sucesos.
- **El navegador nunca envía sucesos.** El canal en tiempo real es de solo lectura.
- **Política de contenido estricta.** La pantalla solo ejecuta código propio y no se puede incrustar en otra página. Los estilos en línea se permiten porque Angular los necesita.
- **Límites por dirección y cupo aparte para el Bridge.** Un ataque no puede dejar fuera los regalos.
- **La limpieza de datos va en la cola de guardado.** Así no coincide con una escritura de la misma persona.

### Motor

- **.NET 10** en lugar de .NET 8, sin soporte desde noviembre de 2026.
- **Validación y registro propios de .NET.** No se usan FluentValidation ni Serilog: la validación son unas pocas reglas junto a cada contrato y el registro integrado cubre lo necesario.
- **Un comentario solo puede ser una orden de la lista.** `CommandParser` compara la primera palabra de textos de hasta tres. Lo demás no hace nada en el juego.
- **Un solo pueblo.** `town-map.json` contiene calles y casas: el servidor lo usa para los choques y la pantalla lo dibuja.
- **Zombis cercanos por cuadrícula.** Con 500 personas, comparar a cada una con cada zombi costaría demasiado; `SpatialGrid` solo mira alrededor.
- **Golpes en dos tiempos.** El servidor decide el golpe y su resultado 0,2 s después. La pantalla dibuja la carga, el contacto y el retroceso a partir de ese dato, sin decidir nada.
- **Orden de fases.** El motor (Fase 5) y un SignalR básico (Fase 6) se adelantan a la Fase 3: sin ellos, el simulador necesitaría un segundo motor en el navegador.
- **Pasos fijos de 50 ms.** Los mismos sucesos en los mismos pasos dan siempre el mismo resultado.
- **Una sola fuente del circuito.** `npm run track:export` genera `tracks.json` a partir de las pistas 3D; el servidor lo usa para frenar en las curvas.
- **Rachas.** Cada aviso trae el total acumulado y solo cuentan las unidades nuevas. Funciona aunque los avisos se repitan, se desordenen o se pierdan.
- **Sesiones fijas.** Se definen en la configuración; un cliente no puede crear otras. Cada una tiene su bucle y su bloqueo.
- **La carrera no espera a la base de datos.** Los resultados y sucesos pasan por una cola, ver [Base de datos](DATABASE.md). Reiniciar el servidor cancela la carrera en curso, pero conserva el historial.
- **Reglas de regalos en la configuración.** Hay una sola fuente; llevarlas a la base de datos solo compensa si se editan desde un panel.

## Reglas de zombis e isla

Los valores iniciales están en `Racing:Games` de `appsettings.json`; los cambios del panel se guardan en la base de datos y valen desde la siguiente partida.

- **Sin público hay partida.** Con `Showcase`, los BOT juegan solos a los 4 s. Quien llega ocupa el lugar de un BOT con al menos el 70 % de la vida.
- **Quien cae sigue contando.** En zombis, sus toques lo levantan. En la isla, llenan una barra que trae suministros para todos.
- **Un regalo ayuda, no asegura la victoria.** Hay un máximo de ventajas por persona y partida, y espera entre embestidas. Con una Rosa cada 5 s se ganaron 0 o 1 de 12 partidas simuladas.
- **Regalos grandes, efectos grandes.** Desde 30 monedas, torreta o onda expansiva; desde 500, bombardeo o lluvia de suministros. La cámara sigue a quien lo envía.
- **La dificultad crece con el público**: más zombis, más vida y más daño. Nunca hay más de 130 a la vez.
- **La zona de la isla** empieza más ancha cuanta más gente hay y se cierra hasta forzar un ganador.
- **El servidor arranca en `Racing:FirstGame`**, ahora la isla: tiene acción desde el principio, mientras que la carrera espera a alguien.

## Reglas de la carrera

Se configuran en la sección `Racing:Rules` de `appsettings.json`.

- Gana quien recorre más distancia en 180 s. A igual distancia, quien entró antes.
- Quien entra tarde sale desde la línea de salida, con distancia 0.
- Sin participar, un coche avanza a 10 km/h. Cada like suma 2 km/h, hasta 216, y lo ganado se reduce a la mitad cada 10 s: hay que seguir tocando.
- Los likes de la cuenta atrás no se pierden: dan ventaja en la salida.
- Un regalo lanza el coche hacia los 280 km/h, haya tocado o no la pantalla, y deja inercia al acabar. Un regalo mayor alarga el impulso, no lo hace más rápido.
- Cada punto son 0,4 s de impulso, hasta 60 s acumulados. Un diamante es un punto; la Rosa vale 10.
- El impulso se gasta en tramos de 10 s con 2 s de descanso. Los segundos sobrantes no se pierden: siguen tras el descanso, mientras dure la carrera.
- Un regalo cuenta aunque su aviso llegue tarde. Una salida atrasada no desconecta a quien ya volvió.
- La velocidad nunca supera 80 m/s.
- El ritmo de cada coche oscila un 3 %, sin favorecer a nadie de forma permanente.
- TikTok dice cuántos espectadores hay. Si sobran coches, se retiran al instante los de quienes llevan más tiempo callados; quien ha regalado sale el último. Si alguien seguía mirando, al participar recupera su coche con su distancia y su impulso.
- TikTok no avisa de quién se va: tras 5 minutos sin actividad (`InactiveSeconds`) no se sale en la siguiente carrera. Cualquier interacción devuelve el coche.
- Un regalo recibido durante el podio se guarda para la siguiente carrera, con sus monedas y el coche dorado.
- Cada 50 likes de una persona dan 2 s de impulso a su coche. Al alcanzar todo el público 150 por coche, con un mínimo de 500, son 5 s para todos. Esa meta no cambia a mitad de camino.
- Un regalo, o una racha, de 30 monedas o más lleva la cámara a quien lo envía durante 5 s. Desde 500 son 10 s y su coche es dorado hasta el final de la carrera.
- En los últimos 30 s, los regalos y los likes propios cuentan el doble.
- Los coches derrapan y chirrían cuando toman una curva cerca del límite de agarre. Es solo imagen y sonido: no afecta al resultado.
- Los likes no se guardan en la base de datos ni aparecen en la lista de eventos: son demasiados.
- Caben 200 coches por carrera. Si hay más espectadores, salen los de actividad más reciente.

El identificador `5655` de la Rosa debe comprobarse en un LIVE real, ver [Integración con TikTok](TIKTOK_INTEGRATION.md#primera-prueba-en-un-live).

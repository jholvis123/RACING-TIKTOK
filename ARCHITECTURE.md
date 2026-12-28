# Arquitectura

## Principio

La escena solo dibuja el estado que recibe. Puestos, velocidades, impulsos y tiempos llegan decididos en un `RaceSnapshot`; el navegador no calcula resultados.

```
RaceStateSource ── RaceSnapshot (10/s) ──> SnapshotInterpolator ──> RaceWorld ──> WebGL
  desarrollo: DevRaceSource
  producción: DisconnectedRaceSource (SignalR en la Fase 6)
```

## Estructura de `frontend/src/app`

| Carpeta | Contenido |
|---|---|
| `core/` | Contrato de estado y su origen |
| `dev/` | Carrera de demostración; no entra en producción |
| `features/broadcast/` | Pantalla que se transmite |
| `features/broadcast/hud/` | Encabezado, clasificación, eventos, regalos, cuenta atrás y podio |
| `game/track/` | Trazado, pista, cielo y entorno |
| `game/vehicles/` | Flota, material y movimiento de cada jugador |
| `game/vehicles/car/` | Geometría del coche por piezas |
| `game/effects/` | Llamas, estelas, chispas y luz bajo el coche |
| `game/theme/` | Ambientes: atardecer, noche y día |
| `game/rendering/` | Ampliación de materiales y efectos de pantalla |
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
- **Materiales ampliados.** `patchShader` modifica los materiales de Three.js y falla de forma visible si una versión nueva cambia sus fragmentos.
- **`dev/` se sustituye al compilar** mediante `fileReplacements` en `angular.json`. `DevRace` es provisional y no es el motor del juego, que vivirá en .NET.
- **HUD en unidades `cqw`.** Escala con el ancho del escenario y conserva el diseño en cualquier resolución 9:16.
- **Zonas libres.** El HUD deja libres la parte superior y la inferior, donde TikTok superpone el perfil y el chat. Las medidas son aproximadas y se ajustan en `race-hud.css`; falta contrastarlas con un LIVE real.
- **Etiquetas selectivas.** Solo se muestran las que caben enteras y no pisan otro coche ni otra etiqueta. Tienen prioridad los coches cercanos.
- **Los comentarios no se muestran.** Solo se indica quién comenta, porque el texto no está moderado.
- **Iconos:** `@lucide/angular` (licencia ISC); solo se incluyen los utilizados.
- **Administración aparte.** La pantalla de transmisión no contiene controles. El panel tendrá su propia ruta y autenticación cuando exista el backend.

## Reglas supuestas, pendientes de confirmar

- Gana quien recorre más distancia en 180 s.
- Quien entra tarde sale desde la línea de salida, con distancia 0.

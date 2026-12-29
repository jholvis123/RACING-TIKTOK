# Pruebas

## Automáticas

- `dotnet test`: 153 pruebas, algunas contra SQL Server real, de los tres juegos, órdenes por comentario, equilibrio de los regalos, 500 participantes, panel, avisos a Luna, duración, clasificación, determinismo, regalos, rachas, duplicados, reconexión, aislamiento entre sesiones, validación, persistencia, claves de acceso, sucesos del Bridge, avisos, SignalR, límites de uso, borrado de datos antiguos y ausencia del simulador en producción.
- `npm test -- --watch=false`: 106 pruebas de HUD, zombis, isla, avisos, conexión, etiquetas, trazado, interpolación, carriles, cámara, escena, coche, turbo, shaders, liberación de recursos y bucle.

- `pytest`, en `bridge/`: 36 pruebas de interpretación de mensajes, reconexión, duplicados, cola, configuración y errores. Los mensajes se construyen con las clases de TikTokLive y pasan por su bucle de lectura real.

Tres de las pruebas del Bridge usan un servidor real en desarrollo, sin clave de pantalla, y se omiten si no se definen `RACING_TEST_URL` y `RACING_TEST_KEY`, su `Racing:BridgeKey`.

## Tres juegos (29 de diciembre de 2026)

**Todo con público simulado; falta un LIVE real.** Equipo de transmisión: Ryzen 7 5800H, 16 GB y RTX 3050 de portátil.

Carga con `node scripts/load-test.mjs JUEGO`, por la entrada del Bridge y con una pantalla conectada:

| Juego | Personas | Envío (p50 / p95) | Paso del motor | Estado cada | Tamaño | Memoria |
|---|---|---|---|---|---|---|
| Zombis | 200 | — | — | — | 72 KB | — |
| Zombis | 500 | 2,6 / 5,4 ms | 0,68 ms | 96 ms | 173 KB | 162 MB |
| Isla | 500 | 2,4 / 5,8 ms | 0,43 ms | 96 ms | 181 KB | 184 MB |
| Carrera | 200 | 2,9 / 6,0 ms | 0,30 ms | 96 ms | 56 KB | 152 MB |

Cada paso dispone de 50 ms. Se ignoraron todos los sucesos repetidos y las cinco reconexiones de cada prueba recuperaron el estado. El guion mide de 1 a 500, pero solo la serie de zombis empezó sin gente: las otras midieron siempre con el máximo dentro.

Imagen a 675×1200:

| Escena | FPS |
|---|---|
| Zombis, 30 personas | unos 106 |
| Zombis, 500 personas | 55-56, mínimo 39 |
| Isla, 500 personas | 58-62, mínimo 39 |
| Isla, 200 personas, con Luna en pantalla y narrando | 49-78 |
| Carrera, 200 coches, con Luna | 87 |

Al abrir la página hay un tirón de carga (mínimo de 11 FPS). No se ha medido con LIVE Studio emitiendo a la vez, que también usa la tarjeta gráfica.

Recorrido a la vista: partida de BOT sin público, llegada de espectadores a mitad, oleadas, jefe, regalos grandes, golpes, cierre de la zona, podio, nueva partida, cambio de juego y narración de Luna.

## Seguridad y despliegue (Fase 10)

Servidor publicado con `dotnet publish`, en modo `Production`, con SQL Server 2022, un usuario solo con lectura y escritura, y Caddy con HTTPS delante:

| Caso | Resultado |
|---|---|
| Arrancar sin tablas | Se niega |
| `migracion.sql` sobre una base de datos vacía | Correcto |
| Pantalla en Chromium por HTTPS con la política de contenido | Correcta, sin errores en consola |
| Enviar sucesos sin clave, o con la de pantalla | 401 y 403 |
| Petición de 2 MB | 413 |
| 150 lotes del Bridge a la vez | 45 aceptados, 105 con 429 |
| Incrustar la pantalla en otra página | El navegador lo bloquea |
| Datos con 100 días de antigüedad | Borrados: 20 espectadores y 20 sucesos |
| Claves en el registro del servidor | No aparecen |
| Claves o contraseñas en el historial de Git | No se encontraron |

Vulnerabilidades conocidas a 28 de diciembre de 2026: ninguna en el servidor, el Bridge ni la pantalla que se entrega. `npm audit` señala 18 en las herramientas de compilación, que no forman parte del juego. Corregirlas exige Angular 22.

No se ha probado en un servidor Windows, con un dominio y certificado públicos ni como servicio del sistema.

## Rendimiento y carga (Fase 9)

Equipo: contenedor Linux con 4 núcleos y 15 GB, **sin GPU**. Los FPS de aquí no predicen los de un PC con tarjeta gráfica.

### Coste de la imagen

Un fotograma en calidad alta con 200 coches, a 540×960 y con WebGL por software: 222 ms. Ahorro al quitar cada parte, medida por separado:

| Parte | Ahorro |
|---|---|
| Pista y suelo | 37 % |
| Efectos y suavizado | 35 % |
| Coches | 25 % |
| Sombras | 12 % |
| Entorno | 11 % |

Cambiar el orden de dibujo bajó el coste de 164 a 153 ms, medido sin el acabado final. Entre ambas imágenes solo variaron 3 valores de color de 2 millones.

La calidad automática recorrió todos sus pasos en este equipo y pasó de 5 a 12 FPS.

### Carga

Modo `live`, SQL Server, sucesos por la entrada del Bridge (10 regalos por segundo) y pantalla a 180×320:

| Jugadores | Red | Respuesta (p95) | Del suceso a la pantalla | JavaScript por fotograma | CPU del servidor (de un núcleo) |
|---|---|---|---|---|---|
| 1 | 12 kB/s | 5,1 ms | 131 ms | 1,8 ms | 63 % |
| 10 | 28 kB/s | 4,0 ms | 170 ms | 1,9 ms | 22 % |
| 25 | 55 kB/s | 2,6 ms | 184 ms | 1,5 ms | 6 % |
| 50 | 102 kB/s | 3,5 ms | 115 ms | 1,6 ms | 6 % |
| 100 | 197 kB/s | 3,1 ms | 173 ms | 1,8 ms | 6 % |
| 200 | 381 kB/s | 2,5 ms | 317 ms | 2,2 ms | 5 % |

El orden de la tabla es el de la medición. La CPU alta del principio baja en segundos con más jugadores, así que no depende de ellos; lo más probable es que sea el calentamiento de .NET.

El motor aceptó 186.000 sucesos por segundo durante 8 s. A ese ritmo la base de datos no da abasto: el historial descartó lo que no cabía en la cola y lo registró como error. La carrera no se vio afectada.

## Transmisión (Fase 8)

**No se ha probado en LIVE Studio ni con GPU.** Recorrido en Chromium con la pantalla definitiva, el modo `live`, SQL Server y sucesos enviados por la entrada del Bridge:

| Comprobación | Resultado |
|---|---|
| Tamaño del lienzo con una fuente de 1080×1920 | 1080×1920 |
| Paneles, de la salida al podio | Dentro de la zona que se supone visible |
| Pérdida de vídeo provocada | Aviso, recarga y vuelta a la misma carrera |
| Simulador y sus rutas | 404 |
| Clave en la barra de direcciones y en el registro del servidor | No aparece |

Sesión continua de 16 minutos, con 60 espectadores y regalos cada segundo, en calidad baja y a 270×480:

| Medida | Minuto 1 | Minuto 16 |
|---|---|---|
| Memoria de JavaScript | 9,3 MB | 9,7 MB |
| Nodos de la página | 479 | 416 |
| Memoria del servidor | 212 MB | 192 MB |

Se completaron cinco carreras, sin recargas ni errores. No mide la memoria de vídeo.

## Bridge (Fase 7)

**No se ha probado con un LIVE real.** Bridge y servidor reales, con una fuente de prueba:

| Situación | Resultado |
|---|---|
| Racha interrumpida por un corte y repetida al volver | Cada unidad se aplicó una sola vez |
| Dos Bridges envían la misma racha | Sin duplicados |
| Servidor apagado al empezar, 150 regalos | Los 150 aplicados |
| Clave incorrecta | El Bridge se detiene y explica el motivo |
| TikTok inaccesible | Reintentos cada vez más espaciados |

## Reglas y tiempo real (Fases 5 y 6)

Recorrido en Chromium por WebSocket, con clave de pantalla configurada:

- Una clave incorrecta muestra «Sin acceso: revisa la clave del enlace»; con la correcta se ve la carrera.
- La clave no aparece en el registro del servidor.
- El impulso de un regalo grande se interrumpe y se reanuda tras el descanso.
- Los avisos llegan en orden al simulador.

## Persistencia (Fase 4)

Recorrido con SQL Server 2022 en Docker, 200 jugadores y carreras acortadas a 20 s:

| Situación | Resultado |
|---|---|
| SQL Server parado a mitad de carrera | La carrera terminó a su hora |
| 35 avisos de regalo durante la caída | Los 35 guardados al volver |
| Servidor eliminado con `kill -9` | Al arrancar, carrera a medias cancelada y numeración continuada |
| Apagado normal | Todo guardado; salida con código 0 |

## Simulador (Fase 3)

Recorrido manual con backend, panel y pantalla en Chromium: entradas, regalos, racha, duplicado, desconexión, reconexión, control de carrera y caída del servidor. La pantalla avisa y se recupera sola.

Una carrera completa en tiempo real con 30 coches y actividad automática duró 10 + 180 + 12 s, dio paso a la siguiente, no superó 80 m/s y mantuvo la clasificación coherente.

Carga del servidor, con una pantalla conectada y 20 regalos por segundo (contenedor Linux, 4 núcleos):

| Jugadores | Envíos/s | Red | Regalo procesado (p95) | CPU (de un núcleo) |
|---|---|---|---|---|
| 1 | 10 | 11 kB/s | 2,5 ms | 19,2 % |
| 10 | 10 | 26 kB/s | 2,1 ms | 3,0 % |
| 25 | 10 | 52 kB/s | 2,0 ms | 3,0 % |
| 50 | 10 | 95 kB/s | 2,1 ms | 2,4 % |
| 100 | 10 | 181 kB/s | 1,9 ms | 2,4 % |
| 200 | 10 | 355 kB/s | 1,8 ms | 2,6 % |

La primera fila es la primera medición tras arrancar el servidor; no se ha investigado su CPU más alta. Son mediciones de 5 s y solo del servidor; no sustituyen las pruebas de carga y resistencia de la Fase 9.

## HUD

Revisado con el nuevo aspecto en 1080×1920, 540×960, 270×480 y ventana horizontal: conserva 9:16, sin paneles solapados ni fuera de pantalla.

## Mediciones de la escena

Entorno: contenedor Linux con 4 núcleos, **sin GPU** (WebGL por software). Calidad alta, coches cada 3 m y cámara detrás del último, para que el pelotón quede delante.

| Jugadores | Draw calls | Triángulos | Coches dibujados | Actualización media (CPU) |
|---|---|---|---|---|
| 1 | 44 | 145.177 | 1 | 0,02 ms |
| 10 | 43 | 176.029 | 10 | 0,06 ms |
| 25 | 43 | 330.409 | 20 | 0,07 ms |
| 50 | 44 | 410.491 | 17 | 0,1 ms |
| 100 | 45 | 382.531 | 22 | 0,13 ms |
| 200 | 43 | 381.541 | 30 | 0,23 ms |

Frente a la Fase 1 hay menos draw calls y más triángulos. La calidad alta suma además varias pasadas a pantalla completa, cuyo coste solo se puede medir con una GPU.

Memoria: con 3.220 altas de jugadores con turbo, las geometrías (33) y las texturas (25) no crecen y el heap se mantiene entre 53 y 54 MB. Al destruir la escena quedan 0 geometrías y 0 texturas.

## Pendiente

- Zombis, isla y Luna dentro del juego en un LIVE real.
- FPS con LIVE Studio emitiendo.
- Captura en TikTok LIVE Studio y zonas que tapa su interfaz.
- Franjas que tapa TikTok, con el modo de ensayo.
- Resistencia de 30 y 60 minutos, y cualquier duración en el equipo de transmisión.

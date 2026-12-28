# Pruebas

## Automáticas

`npm test -- --watch=false`: 63 pruebas de HUD, etiquetas, trazado, interpolación, carriles, cámara, escena, coche, turbo, shaders, liberación de recursos y bucle.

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

- FPS en el equipo de transmisión, en calidad alta y baja. **Estas cifras no demuestran que se soporten 200 jugadores.**
- Captura en TikTok LIVE Studio y zonas que tapa su interfaz.
- Resistencia de 15, 30 y 60 minutos.

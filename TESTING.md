# Pruebas

## Automáticas

`npm test -- --watch=false`: 36 pruebas de trazado, interpolación, carriles, cámara, escena, turbo, liberación de recursos y bucle.

## Mediciones de la Fase 1

Entorno: contenedor Linux con 4 núcleos, **sin GPU** (WebGL por software). Coches recién salidos de la parrilla.

| Jugadores | Draw calls | Triángulos | Actualización media (CPU) |
|---|---|---|---|
| 1 | 33 | 29.486 | 0,02 ms |
| 10 | 66 | 42.282 | 0,04 ms |
| 25 | 81 | 46.962 | 0,08 ms |
| 50 | 103 | 53.826 | 0,15 ms |
| 100 | 103 | 53.826 | 0,39 ms |
| 200 | 103 | 53.826 | 1,19 ms |

Los draw calls dejan de crecer porque el resto de coches queda fuera de cámara. No es el peor caso posible.

Memoria: tras 4.800 altas y bajas de jugadores, el heap se estabiliza en 15,7 MB. Al destruir la escena quedan 0 geometrías y 0 texturas.

## Pendiente

- FPS en el equipo de transmisión. **Estas cifras no demuestran que se soporten 200 jugadores.**
- Captura en TikTok LIVE Studio.
- Resistencia de 15, 30 y 60 minutos.

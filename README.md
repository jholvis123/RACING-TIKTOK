# TikTok Racing LIVE

Juego de carreras 3D en vertical (9:16) para transmitir en TikTok LIVE Studio. Cada espectador tendrá su coche y podrá impulsarlo con regalos.

**Estado:** Fase 2 (escena 3D y HUD) con el nuevo aspecto visual. Aún no hay backend ni conexión con TikTok; en desarrollo se usan datos de demostración.

## Requisitos

- Node.js 22.12 o superior.
- npm 11. Con npm 10 la instalación falla (`Cannot read properties of null (reading 'edgesOut')`). Para actualizar: `npm install -g npm@11`.

## Ejecución

Desde `frontend/`:

| Comando | Uso |
|---|---|
| `npm install` | Instala las dependencias |
| `npm start` | Desarrollo en `http://localhost:4200`, con carrera de demostración |
| `npm test -- --watch=false` | Pruebas unitarias |
| `npm run build` | Paquete de producción |
| `npm run verify:prod` | Comprueba que ese paquete no incluye datos de demostración |

Parámetros de URL:

- `?ambiente=atardecer|noche|dia`. Predeterminado: `atardecer`.
- `?calidad=alta|baja`. Usa `baja` si la escena no va fluida.

Solo en desarrollo: `?players=50` (0 a 200) y `?skip=60` (segundos ya transcurridos).

El paquete de producción muestra la pista vacía con "Esperando la próxima carrera" hasta que exista el backend.

## Documentación

- [Arquitectura](ARCHITECTURE.md)
- [Pruebas](TESTING.md)
- [Cambios](CHANGELOG.md)

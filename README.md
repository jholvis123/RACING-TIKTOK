# TikTok Racing LIVE

Juego de carreras 3D en vertical (9:16) para transmitir en TikTok LIVE Studio. Cada espectador tendrá su coche y podrá impulsarlo con regalos.

**Estado:** Fase 3. El motor de carrera funciona en el servidor y se prueba con un simulador. Aún no hay base de datos ni conexión con TikTok.

## Requisitos

- .NET SDK 10.
- Node.js 22.12 o superior.
- npm 11. Con npm 10 la instalación falla (`Cannot read properties of null (reading 'edgesOut')`). Para actualizar: `npm install -g npm@11`.

## Ejecución

En una terminal, desde `backend/src/Racing.WebApi/`:

```bash
dotnet run
```

En otra, desde `frontend/`:

```bash
npm install
npm start
```

- Pantalla del LIVE: `http://localhost:4200`
- Simulador: `http://localhost:4200/simulador`

Parámetros de la pantalla:

- `?sesion=principal`. Las sesiones se definen en `appsettings.json`.
- `?ambiente=atardecer|noche|dia`. Predeterminado: `atardecer`.
- `?calidad=alta|baja`. Usa `baja` si la escena no va fluida.

## Comprobaciones

| Carpeta | Comando | Uso |
|---|---|---|
| `backend/` | `dotnet test` | Pruebas del motor y de la API |
| `frontend/` | `npm test -- --watch=false` | Pruebas de la pantalla |
| `frontend/` | `npm run build` | Paquete de producción |
| `frontend/` | `npm run verify:prod` | Comprueba que ese paquete no incluye el simulador |
| `frontend/` | `npm run track:check` | Comprueba que el backend usa el circuito actual |

Si cambias el circuito en `circuit.ts`, ejecuta `npm run track:export`.

## Documentación

- [Arquitectura](ARCHITECTURE.md)
- [API](API.md)
- [SignalR](SIGNALR_EVENTS.md)
- [Pruebas](TESTING.md)
- [Cambios](CHANGELOG.md)

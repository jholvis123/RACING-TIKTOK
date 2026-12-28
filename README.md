# TikTok Racing LIVE

Juego de carreras 3D en vertical (9:16) para transmitir en TikTok LIVE Studio. Cada espectador tendrá su coche y podrá impulsarlo con regalos.

**Estado:** Fase 10, la última prevista. El motor de carrera funciona en el servidor, guarda los resultados en SQL Server y se prueba con un simulador. El Bridge que lo conecta con TikTok está hecho, pero falta probarlo con un LIVE real, igual que la captura en LIVE Studio.

## Requisitos

- .NET SDK 10.
- SQL Server 2022, opcional en desarrollo: sin él no se guarda el historial.
- Python 3.11 o superior, solo para conectar con TikTok.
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
- `?calidad=alta|baja`. Predeterminado: `alta`. Si el equipo no llega a 27 FPS, la pantalla baja sola la calidad.
- `?volumen=70`. Sonido de los coches, de 0 (sin sonido) a 100.
- `?ensayo=si`. Muestra los FPS, la resolución, el estado del sonido y las franjas que tapa TikTok.
- `#clave=...`, al final del enlace. Solo hace falta si el servidor tiene una clave de pantalla, ver [API](API.md#acceso).

### Transmitir

El servidor entrega la pantalla y no hace falta `npm start`. Los pasos están en [Transmitir con LIVE Studio](LIVE_STUDIO.md).

### Conectar con TikTok

La conexión no es oficial: lee antes [Integración con TikTok](TIKTOK_INTEGRATION.md). Los pasos están en [Bridge](bridge/README.md).

### Guardar los resultados

Desde `backend/src/Racing.WebApi/`, indica una sola vez tu SQL Server. La cadena queda en tu perfil de usuario, fuera del repositorio. Ejemplo con LocalDB en Windows:

```bash
dotnet user-secrets set "ConnectionStrings:Racing" "Server=(localdb)\MSSQLLocalDB;Database=Racing;Integrated Security=true"
```

La base de datos y sus tablas se crean al arrancar.

## Comprobaciones

| Carpeta | Comando | Uso |
|---|---|---|
| `backend/` | `dotnet test` | Pruebas del motor, la API y la base de datos |
| `bridge/` | `pytest` | Pruebas del Bridge |
| `frontend/` | `npm test -- --watch=false` | Pruebas de la pantalla |
| `frontend/` | `npm run build` | Pantalla definitiva, que deja en `wwwroot` del servidor |
| `frontend/` | `npm run verify:prod` | Comprueba que ese paquete no incluye el simulador |
| `frontend/` | `npm run track:check` | Comprueba que el backend usa el circuito actual |

Las pruebas de base de datos se omiten si no defines `RACING_TEST_SQL` con la conexión a un SQL Server de pruebas.

Si cambias el circuito en `circuit.ts`, ejecuta `npm run track:export`.

## Documentación

- [Arquitectura](ARCHITECTURE.md)
- [API](API.md)
- [Transmitir con LIVE Studio](LIVE_STUDIO.md)
- [Despliegue](DEPLOYMENT.md)
- [Integración con TikTok](TIKTOK_INTEGRATION.md)
- [Base de datos](DATABASE.md)
- [SignalR](SIGNALR_EVENTS.md)
- [Pruebas](TESTING.md)
- [Cambios](CHANGELOG.md)

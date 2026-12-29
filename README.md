# Juegos interactivos para TikTok LIVE

Tres juegos 3D en vertical (9:16) que el público controla con toques, comentarios y regalos. Comparten motor, pantalla y panel, y Luna puede narrarlos.

| Juego | Tocar la pantalla | Rosa | Algunas palabras |
|---|---|---|---|
| **Survival Arena:** gana el último en pie | Correr y escapar | Golpear al más cercano | ATACAR, DEFENDER, SALTAR, CURAR, ESCONDERSE |
| **Zombie Apocalypse:** el equipo resiste cinco oleadas en un pueblo abierto | Disparar más rápido | Lanzar una granada | RECOGER, CORRER, CURAR, RESCATAR, REPARAR, MÉDICO |
| **Racing Chaos:** gana quien llega más lejos | Acelerar | Turbo | TURBO, ESCUDO, SALTAR, IZQUIERDA, DERECHA |

Se entra escribiendo JUGAR o con cualquier interacción. Zombis e isla admiten 500 personas; la carrera, 200. Si falta público, juegan BOT, siempre rotulados.

**Estado:** los tres juegos funcionan con público simulado. La carrera ya se ha emitido en un LIVE real; **zombis, isla y la versión actual de la carrera todavía no.**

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
- Panel: `http://localhost:4200/panel#clave=...`, con la `Racing:AdminKey`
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

### Narrar con Luna

Luna es el personaje de AI Character Studio y se ejecuta aparte. Desde `backend/src/Racing.WebApi/`:

```bash
dotnet user-secrets set "Racing:Luna:Url" "http://localhost:5090"
dotnet user-secrets set "Racing:Luna:Key" "clave-de-sucesos-de-luna"
dotnet user-secrets set "Racing:Luna:Screen" "http://localhost:5090/escena?modo=esquina"
```

Sin esos valores los juegos funcionan igual, sin narración. Con Luna en la pantalla del juego, cierra su ventana propia: si no, se oye dos veces.

Con el micrófono de Luna encendido puedes cambiar lo que se ve sin tocar nada: «Luna, apaga el juego, ve a tu escritorio y enséñame ciberseguridad» deja la partida esperando y enseña su cuarto en la misma ventana; «Luna, volvamos al juego» o «Luna, vamos a los zombis» la retoma. El panel tiene el mismo botón.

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

Si cambias un circuito, ejecuta `npm run track:export`.

## Documentación

- [Qué funciona en TikTok LIVE](TIKTOK_LIVE_RESEARCH.md)
- [Arquitectura](ARCHITECTURE.md)
- [API](API.md)
- [Transmitir con LIVE Studio](LIVE_STUDIO.md)
- [Despliegue](DEPLOYMENT.md)
- [Integración con TikTok](TIKTOK_INTEGRATION.md)
- [Base de datos](DATABASE.md)
- [SignalR](SIGNALR_EVENTS.md)
- [Pruebas](TESTING.md)
- [Cambios](CHANGELOG.md)

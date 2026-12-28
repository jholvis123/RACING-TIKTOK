# Despliegue

Hay dos formas de usar el juego:

- **En tu propio PC.** Es la recomendada: la pantalla, el servidor y LIVE Studio están en el mismo equipo y no se expone nada a Internet. Sigue [Transmitir con LIVE Studio](LIVE_STUDIO.md); no necesitas esta página.
- **En un servidor aparte.** Es lo que se explica aquí.

## 1. Generar los archivos

Desde `frontend/`:

```bash
npm ci
npm run build
npm run verify:prod
```

Desde `backend/`:

```bash
dotnet tool restore
dotnet publish src/Racing.WebApi -c Release -o publicado
dotnet ef migrations script --idempotent -p src/Racing.Infrastructure -o migracion.sql
```

`publicado/` contiene el servidor y la pantalla. El equipo de destino necesita el *runtime* de ASP.NET Core 10.

## 2. Base de datos

Crea una base de datos vacía y aplica el script con un usuario administrador. Es seguro repetirlo en cada actualización:

```bash
sqlcmd -S servidor -d Racing -I -b -i migracion.sql
```

`-I` es imprescindible: sin esa opción fallan los índices.

La aplicación solo necesita leer y escribir datos. Dale un usuario propio, no el administrador:

```sql
CREATE LOGIN racing WITH PASSWORD = '<contraseña>';
USE Racing;
CREATE USER racing FOR LOGIN racing;
ALTER ROLE db_datareader ADD MEMBER racing;
ALTER ROLE db_datawriter ADD MEMBER racing;
```

## 3. Configuración

Son variables de entorno del servicio. No las guardes en el repositorio.

| Variable | Valor |
|---|---|
| `ASPNETCORE_ENVIRONMENT` | `Production` |
| `ASPNETCORE_URLS` | `http://127.0.0.1:5080`: solo acepta conexiones del propio equipo |
| `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | `true`, para que los límites distingan a cada visitante detrás del proxy |
| `ConnectionStrings__Racing` | Conexión del usuario `racing` |
| `Racing__ScreenKey`, `Racing__BridgeKey`, `Racing__AdminKey` | Tres claves distintas de 32 caracteres o más |
| `Racing__RetentionDays` | Opcional: días que se conservan los datos de espectadores (predeterminado: 90; 0, siempre) |

Con `FORWARDEDHEADERS` activado, el servidor confía en quien le habla. Actívalo solo si escucha en `127.0.0.1` y tiene un proxy delante.

Para crear cada clave:

```bash
openssl rand -hex 24
```

El servidor no arranca si falta la base de datos, sus tablas o la clave de pantalla, o si las claves son cortas o iguales.

## 4. HTTPS

Fuera de tu PC es obligatorio: las claves viajan en cada conexión. Pon delante un proxy que cifre. Con [Caddy](https://caddyserver.com) basta este `Caddyfile`, y el certificado se obtiene solo:

```
carreras.ejemplo.com {
  reverse_proxy 127.0.0.1:5080
}
```

Abre al exterior solo los puertos 80 y 443. No actives en el proxy un registro de accesos con direcciones completas: la conexión en tiempo real lleva la clave de pantalla en la URL.

## 5. Arrancar y comprobar

Desde `publicado/`, `dotnet Racing.WebApi.dll`. Configúralo como servicio del sistema para que se reinicie solo.

1. `https://carreras.ejemplo.com/health` responde 200.
2. `https://carreras.ejemplo.com/#clave=<clave de pantalla>` muestra «Esperando a los primeros corredores».
3. En el `.env` del Bridge, pon `RACING_BACKEND_URL=https://carreras.ejemplo.com` y arráncalo.

Ejecuta **un solo servidor por base de datos**.

## Actualizar

1. Haz una copia de seguridad de la base de datos.
2. Detén el servidor: guarda lo pendiente antes de cerrarse. La carrera en curso se cancela.
3. Aplica `migracion.sql`, sustituye `publicado/` y arranca.

Para volver atrás, restaura los archivos anteriores. Si la actualización cambió las tablas, restaura también la copia.

## Límites

| Límite | Valor | Al superarlo |
|---|---|---|
| Peticiones por dirección IP | 20 por segundo, con ráfagas de 100 | 429 |
| Lotes del Bridge | 20 por segundo, con ráfagas de 40 | 429; el Bridge espera y reintenta |
| Tamaño de una petición | 1 MB | 413 |
| Conexiones | 200, de ellas 50 en tiempo real | Se rechazan las nuevas |

Están en `ServerLimits.cs`. El público no se conecta al servidor: ve el LIVE en TikTok. Por eso bastan pocas conexiones.

## Si una clave se filtra

Cambia su variable y reinicia el servidor. Si es la del Bridge, cámbiala también en su `.env`; si es la de pantalla, en el enlace de LIVE Studio.

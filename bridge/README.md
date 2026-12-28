# Bridge de TikTok

Escucha un LIVE y envía sus sucesos al servidor de carreras. Antes de usarlo, lee [Integración con TikTok](../TIKTOK_INTEGRATION.md): la conexión no es oficial.

Requiere Python 3.11 o superior.

## Instalación

Desde `bridge/`, en Windows:

```powershell
py -m venv .venv
.venv\Scripts\pip install --require-hashes -r requirements.txt
copy .env.example .env
```

En Linux o macOS cambia `py` por `python3`, `.venv\Scripts\` por `.venv/bin/` y `copy` por `cp`.

Escribe tu usuario de TikTok en `.env`.

## Probar sin el juego

Con un LIVE en marcha:

```powershell
.venv\Scripts\python -m racing_bridge --prueba
```

Muestra entradas, seguidores, comentarios (sin su texto) y regalos con su identificador. No envía nada.

## Usar con el juego

1. Inventa una clave de 32 caracteres o más y ponla en `RACING_BRIDGE_KEY`, dentro de `.env`.
2. Dale la misma al servidor, desde `backend/src/Racing.WebApi/`:

   ```powershell
   dotnet user-secrets set "Racing:BridgeKey" "tu-clave"
   ```

3. Arranca el servidor y después el Bridge:

   ```powershell
   .venv\Scripts\python -m racing_bridge
   ```

Se detiene con Ctrl+C. Para otra sesión de carrera, arranca otro Bridge con su propio `RACING_SESSION`.

## Desarrollo

Con [uv](https://docs.astral.sh/uv/) y el entorno `.venv` activado:

```bash
uv pip install --group dev
pytest
ruff check . && ruff format --check . && mypy
```

`requirements.txt` se genera a partir de `pyproject.toml`:

```bash
uv pip compile pyproject.toml --universal --generate-hashes -o requirements.txt
```

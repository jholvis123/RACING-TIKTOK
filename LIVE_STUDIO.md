# Transmitir con TikTok LIVE Studio

La carrera se ha emitido en un LIVE real con la opción C. **Zombis, isla y Luna dentro del juego solo se han probado con público simulado.** Las opciones A y B se basan en documentación.

## 1. Preparar (una sola vez)

1. Configura tu SQL Server, ver [README](README.md#guardar-los-resultados).
2. Crea tres claves distintas. En PowerShell, cada ejecución da una:

   ```powershell
   [guid]::NewGuid().ToString("N")
   ```

3. Guárdalas desde `backend/src/Racing.WebApi/`:

   ```powershell
   dotnet user-secrets set "Racing:ScreenKey" "clave-1"
   dotnet user-secrets set "Racing:BridgeKey" "clave-2"
   dotnet user-secrets set "Racing:AdminKey" "clave-3"
   ```

4. Configura el [Bridge](bridge/README.md) con la segunda clave.

## 2. Arrancar

1. Prepara la pantalla desde `frontend/`. Repítelo solo al actualizar el juego:

   ```powershell
   npm run build
   ```

2. Arranca el servidor desde `backend/src/Racing.WebApi/`:

   ```powershell
   dotnet run --launch-profile live
   ```

   Este modo no incluye el simulador y exige las claves.

3. La pantalla está en `http://localhost:5080/#clave=clave-1`. La clave desaparece de la barra de direcciones al abrirla.
4. Arranca el Bridge cuando empiece el LIVE.
5. Abre el panel, `http://localhost:5080/panel#clave=clave-3`, en otra ventana o en otro navegador. **No la captures.** Desde ahí cambias de juego, abres votaciones y ajustas las partidas.

El servidor empieza en la isla y a los pocos segundos ya hay partida. Se cambia con `Racing:FirstGame`.

## 3. Llevar la pantalla a LIVE Studio

Usa una escena vertical. Prueba las opciones en este orden:

| Opción | Cómo | Ten en cuenta |
|---|---|---|
| A. Enlace | Añade una fuente de enlace o página web con la dirección de la pantalla, a 1080×1920 | Es la más directa. Las guías consultadas no coinciden en si todas las versiones la tienen |
| B. OBS | Lienzo de OBS a 1080×1920, fuente de navegador del mismo tamaño e **Iniciar cámara virtual**. En LIVE Studio, añade esa cámara | Conserva la resolución completa. Consume algo más |
| C. Ventana | Abre la pantalla en su propia ventana y captúrala | En un monitor de 1080 líneas la imagen mide como mucho unos 607×1080 y se ve menos nítida |

Para la opción C, este comando abre una ventana sin barra de direcciones que sigue dibujando aunque otra la tape:

```powershell
start chrome "--app=http://localhost:5080/#clave=clave-1 --user-data-dir=$env:TEMP\racing-live --disable-features=CalculateNativeWinOcclusion --autoplay-policy=no-user-gesture-required"
```

No la minimices: el navegador deja de dibujar.

## 4. Ensayo

Añade `?ensayo=si` antes de `#clave`:

```
http://localhost:5080/?ensayo=si#clave=clave-1
```

Verás los FPS, el mínimo alcanzado, la resolución real y, en rojo, las franjas que el juego supone tapadas por TikTok. Haz un LIVE de prueba y míralo desde un móvil:

- **Resolución:** debe empezar en 1080×1920 en las opciones A y B.
- **Fluidez:** si no llega a 27 FPS, la pantalla quita primero los efectos y luego reduce la resolución. Déjala un minuto y apunta en qué se queda. Para empezar ya sin efectos, usa `?ensayo=si&calidad=baja`. Recargar vuelve a la calidad inicial.
- **Sonido:** debe decir `activo`. Si dice `bloqueado`, haz clic una vez en la pantalla; los navegadores exigen un gesto. En OBS, activa **Controlar audio a través de OBS** en la fuente de navegador. La cámara virtual no lleva audio: añade a LIVE Studio el audio del PC.
- **Franjas:** compáralas con el perfil y el chat reales. Se ajustan con `--safe-top` y `--safe-bottom` en `broadcast.css`.

**Quita `ensayo=si` antes del LIVE de verdad.**

Con las franjas estimadas, el chat taparía parte del coche protagonista. La cámara se ajustará cuando haya una medida real.

## Durante el LIVE

- **Quédate y participa.** TikTok puede limitar un LIVE que se lleva solo, ver [Qué funciona en TikTok LIVE](TIKTOK_LIVE_RESEARCH.md#lo-que-puede-limitar-o-cerrar-un-live).
- Desactiva la suspensión del PC y de la pantalla.
- Si se corta la conexión, la pantalla avisa a los 5 s y se recupera sola.
- Si el servidor se reinicia, la pantalla se reconecta sola. La carrera en curso se cancela y empieza otra.
- Si falla la tarjeta gráfica, la pantalla avisa y se recarga a los 5 s. La carrera sigue en el servidor.
- El sonido baja con `?volumen=40`, de 0 a 100, antes de `#clave`.
- No muestres el Bridge, la terminal del servidor ni el enlace con la clave.

| Mensaje en pantalla | Qué hacer |
|---|---|
| Conectando con la carrera | Comprueba que el servidor está en marcha |
| Sin acceso: revisa la clave del enlace | La clave no es la de `Racing:ScreenKey` |
| Esperando a los primeros corredores | Nadie ha entrado aún en la carrera. Si hay público, revisa el Bridge |
| Este navegador no puede mostrar la carrera en 3D | Activa la aceleración por hardware en el navegador u OBS |

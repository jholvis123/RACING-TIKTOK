# Integración con TikTok

**Es experimental.** No hemos encontrado una API pública de TikTok para leer entradas, comentarios y regalos de un LIVE. El Bridge usa una biblioteca no oficial, que puede dejar de funcionar en cualquier momento.

**Aún no se ha probado con un LIVE real.** El entorno de desarrollo no tiene acceso a TikTok.

## Opciones consultadas (diciembre de 2026)

| Opción | Resultado |
|---|---|
| [TikTok for Developers](https://developers.tiktok.com/doc/our-guidelines-developer-guidelines) | Exige revisión de la aplicación. No encontramos acceso a los sucesos de un LIVE |
| [TikTokLive](https://pypi.org/project/TikTokLive) 7.0.1 (Python) | **Elegida.** Ofrece todos los sucesos necesarios menos la salida de espectadores. Sus autores la definen como ingeniería inversa, no apta para producción |
| Servicios de pago que retransmiten los sucesos | No elegidos: añaden coste y otro intermediario |

## Cómo se conecta

1. TikTokLive busca el LIVE por su nombre de usuario. No hace falta iniciar sesión.
2. Pide a [Euler Stream](https://github.com/eulerstream/euler-api-sdk), un tercero, una dirección de conexión firmada. Recibe el identificador del LIVE.
3. Escucha los sucesos directamente de TikTok.

Euler Stream limita las conexiones gratuitas. Una clave gratuita, en `RACING_EULER_KEY`, aumenta el límite. El Bridge solo pide una firma en cada conexión.

TikTokLive 7.0.1 no verifica el certificado de Euler Stream. El Bridge sí lo hace.

## Riesgos

- **Condiciones de TikTok.** Podrían prohibir la lectura automatizada; no hemos podido consultar el texto vigente. Revísalo antes de usar una cuenta importante.
- **Interrupciones.** Un cambio de TikTok o una caída de Euler Stream detienen la entrada de sucesos. La carrera sigue, sin entradas ni regalos nuevos.
- **Licencia.** TikTokLive usa una AGPL-3.0 modificada. Permite usarla en juegos para LIVE sin publicar tu código, pero no en un servicio comercial cerrado ofrecido a terceros. Si piensas vender el juego como servicio, consulta antes la licencia.

El Bridge no usa cookies de sesión, no resuelve verificaciones y no emplea proxies. Si TikTok rechaza la conexión tres veces seguidas, se detiene.

## Qué se recibe

| TikTok | Suceso | Notas |
|---|---|---|
| Entrada | `JOIN` | TikTok puede no avisar de todas en un LIVE con mucha gente |
| Nuevo seguidor | `FOLLOW` | |
| Comentario | `COMMENT` | El texto (hasta 500 caracteres) busca una orden del juego y llega a Luna; no se guarda ni se muestra |
| Likes | `LIKE` | Solo los de cada aviso. TikTok los agrupa y puede no avisar de todos |
| Regalo | `GIFT` | En una racha, con el total acumulado |
| Aviso de público | `JOIN` y número de espectadores | Nombra a los más destacados, no a todos |
| Salida | — | No existe. Los coches que sobran se retiran según el número de espectadores. Quien pasa 5 minutos sin actividad no sale en la siguiente carrera; al volver a interactuar recupera su coche |

Quien ya estaba en el LIVE antes de arrancar el Bridge recibe su coche con su primera interacción, o antes si TikTok lo incluye entre los destacados. **TikTok no da la lista completa de quien está mirando**, así que habrá menos coches que espectadores.

## Cortes y duplicados

- **Se corta TikTok:** se reintenta a los 5 s, y la espera se duplica hasta 5 min. Al volver se piden los sucesos recientes. Lo que TikTok no repita se pierde.
- **El LIVE no ha empezado:** se comprueba cada minuto.
- **Límite de Euler Stream:** se espera lo que indique.
- **Se cae el servidor:** los sucesos esperan en orden. A partir de 10.000 se descarta todo menos los regalos.
- **Duplicados:** el Bridge los filtra y el motor también, por identificador de suceso y de racha. Reenviar es seguro.
- **Se cierra el Bridge:** intenta entregar lo pendiente durante 5 s. Si se fuerza el cierre, lo pendiente se pierde.

## Primera prueba en un LIVE

1. Instala el [Bridge](bridge/README.md) e inicia un LIVE.
2. Ejecuta `--prueba` y comprueba que aparecen una entrada, un comentario, un seguidor y unos likes.
3. Pide una Rosa y anota su `id`. Si no es `5655`, corrige `Racing:Rules:GiftPoints` en `appsettings.json`.
4. Toca la pantalla durante 10 s y compara las líneas `LIKE` con tus toques. La velocidad de los coches depende de ellas: si TikTok avisa de pocos, sube `Racing:Rules:SpeedPerLike`.
5. Pide una racha: el contador debe crecer en cada aviso.
6. Repite con el juego en marcha.

## Cambiar de proveedor

Solo `bridge/racing_bridge/tiktok_source.py` conoce TikTokLive. Otro proveedor implementa `EventSource` (`source.py`) y se elige en `__main__.py`. El motor no cambia.

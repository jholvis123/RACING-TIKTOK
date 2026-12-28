# Cambios

## Público del LIVE

- La pantalla muestra cuántos espectadores hay en el LIVE, además de los coches.
- Los espectadores destacados reciben su coche aunque no hagan nada.
- Si hay más coches que espectadores, se retiran al instante los de quienes llevan más tiempo callados. Al volver, recuperan su coche.
- Sin ese dato, quien se va deja de salir a los 5 minutos en lugar de 15.

## Velocidad por likes

- Los coches avanzan a 10 km/h y cada like los acelera. Al dejar de tocar, frenan poco a poco.
- Los regalos lanzan el coche a la velocidad máxima desde cualquier ritmo.
- La meta de likes para el turbo de todos crece con el número de coches.
- El simulador imita a un público que toca la pantalla.

## Sonido

- Motor con cambios de marcha, derrape en las curvas y turbo. Suenan el coche protagonista y los tres más cercanos.
- Los coches cruzan la trasera al derrapar.
- Volumen con `?volumen=`.

## Más formas de participar

- Los likes cuentan: aceleran el coche propio y llenan una barra que da turbo a todos.
- Los regalos grandes llevan la cámara a quien los envía. Los mayores dan un coche dorado.
- Recta final con impulso doble.
- La pantalla explica cómo participar y el podio agradece a quienes más apoyaron.
- La lista de eventos muestra dos en lugar de tres.
- Los coches ya no salen amarillos ni naranja claro, para que el dorado se distinga.

## Fase 10: seguridad y despliegue

- Límites de peticiones, conexiones y tamaño.
- Cabeceras de seguridad y política de contenido en la pantalla.
- Los datos de espectadores se borran a los 3 días sin actividad. El plazo es configurable.
- Guía de despliegue en un servidor propio.

## Fase 9: optimización y carga

- La pantalla baja sola la calidad si el equipo no alcanza 27 FPS.
- Dibujar la escena cuesta un 7 % menos, con la misma imagen.
- Un corte silencioso de la conexión se detecta en 5 s en lugar de 30.

## Fase 8: TikTok LIVE Studio

- El servidor entrega la pantalla definitiva, con un modo `live` para transmitir desde el PC.
- Modo de ensayo con FPS, resolución y franjas que tapa TikTok.
- La pantalla se recupera sola de un fallo de vídeo.
- La clave desaparece de la barra de direcciones y el cursor no se ve sobre la carrera.
- Los avisos ya no quedan debajo del chat.

## Fase 7: Bridge de TikTok

- Servicio Python que lleva entradas, seguidores, comentarios y regalos de un LIVE al juego. Conexión no oficial y sin probar aún con un LIVE real.
- Modo `--prueba`, que muestra los sucesos sin enviarlos.
- Entrada de sucesos en el servidor, con una clave propia que no sirve para nada más.
- Reconexión automática. Los regalos esperan si el servidor cae y no se cuentan dos veces.
- Quien lleva 15 minutos sin actividad no sale en la siguiente carrera.

## Fases 5 y 6: reglas y tiempo real

- El impulso se gasta en tramos con descanso, sin perder segundos.
- Los avisos de salida atrasados ya no desconectan a quien volvió.
- Avisos puntuales por SignalR, visibles en el simulador.
- Clave obligatoria en producción para ver las carreras. La de administración pasa de `X-Admin-Key` a `Authorization: Bearer`.

## Fase 4: base de datos

- Carreras, clasificaciones, espectadores y sucesos se guardan en SQL Server.
- La carrera continúa si la base de datos cae, y lo pendiente se guarda al volver.
- Un reinicio del servidor no repite regalos ni borra el historial.
- API de carreras, con clave para iniciar y finalizar.
- Dos proveedores pueden usar el mismo identificador de espectador sin mezclarse.

## Fase 3: motor y simulador

- Motor de carrera autoritativo en .NET 10, con sesiones independientes y reglas configurables.
- Simulador de espectadores, regalos, rachas, comentarios y desconexiones, solo en desarrollo.
- La pantalla recibe el estado por SignalR y se reconecta sola.
- Se retira la carrera de demostración del navegador, con sus parámetros `players` y `skip`: el simulador la sustituye.

## Nuevo aspecto visual

- Coche rediseñado: pasos de rueda reales, zaga completa, alerón, franjas y reflejos del cielo.
- Asfalto, bordillos, vallas, gradas, palmeras, ciudad y arcos luminosos nuevos.
- Ambientes de atardecer (predeterminado), noche y día, y calidad alta o baja.
- Resplandor, desenfoque de velocidad y luces de freno.
- Todos los coches se dibujan con mallas instanciadas.
- La cámara está más cerca y las etiquetas mantienen su tamaño en pantalla.

## Fase 2: HUD vertical

- Encabezado con carrera, tiempo y jugadores; cinco primeros puestos; últimos eventos; regalos; cuenta atrás y podio.
- Etiquetas legibles que no tapan otros coches ni se cortan en los bordes.
- El contrato de estado incluye nombre de carrera y últimos eventos.
- Corrección: la estela del turbo ya no se alarga con pocos FPS.

## Fase 1: escena 3D

- Proyecto Angular 21 con Three.js.
- Circuito cerrado con barreras, señales, salida/meta y entorno.
- Coche deportivo por piezas, con color y nombre por jugador.
- Cámara trasera, movimiento interpolado y turbo.
- Carrera de demostración, exclusiva de desarrollo.

# Base de datos

SQL Server con Entity Framework Core 10. El esquema se define en `backend/src/Racing.Infrastructure`.

## Tablas

| Tabla | Contenido | Claves y restricciones |
|---|---|---|
| `LiveSessions` | Sesiones configuradas | `Id` |
| `Players` | Espectadores, comunes a todas las sesiones | Único por proveedor e identificador |
| `Races` | Carreras: estado, inicio y fin | Único por sesión y número |
| `RaceResults` | Clasificación final | Un puesto por espectador y un espectador por puesto |
| `LiveEvents` | Sucesos procesados | Único por sesión, proveedor e identificador |
| `GameRounds` | Partidas de zombis e isla | `Id` |
| `GameRoundResults` | Puesto, puntos y si sobrevivió | Una fila por partida y espectador |
| `GameSettings` | Ajustes cambiados desde el panel | Por sesión y juego |

- Los identificadores distinguen mayúsculas, igual que el motor.
- Ninguna relación borra en cascada: el historial no desaparece por accidente.
- El texto de los comentarios no se guarda.
- `GiftCount` es el total acumulado de la racha hasta ese aviso; no se deben sumar los avisos de una misma `StreakId`.
- Las carreras sin participantes no se guardan.

## Datos de espectadores

Se guardan su identificador y nombre públicos de TikTok, y sus entradas, seguimientos, comentarios (sin el texto) y regalos.

Al arrancar y cada hora se borran los sucesos con más de 3 días y los datos de quien no aparece desde entonces. Las carreras y sus puestos se conservan; en lugar del nombre queda «Espectador». Si esa persona vuelve, cuenta como nueva.

El plazo se cambia con `Racing:RetentionDays`; con 0 no se borra nada. Con el servidor apagado no hay limpieza: lo vencido se borra al volver a arrancarlo.

## Cómo se guarda

El motor no espera a la base de datos. Anota lo ocurrido en una cola en memoria y un proceso la guarda en orden, en lotes de hasta 500 y con una transacción por lote.

| Situación | Qué ocurre |
|---|---|
| La base de datos cae | La carrera sigue. Se reintenta hasta que vuelva |
| Hay 100 000 anotaciones pendientes | Se descartan sucesos nuevos y se registra el error. Las carreras y sus resultados se conservan |
| El servidor se apaga | Guarda lo pendiente antes de cerrarse |
| El servidor muere de golpe | Se pierde lo que aún estaba en la cola. La carrera a medias queda como cancelada al arrancar |
| La base de datos no responde al arrancar | El servidor no arranca |

Al arrancar se leen el último número de carrera y los 20 000 sucesos más recientes de cada sesión, para no procesar dos veces un regalo.

Solo debe haber un servidor por base de datos: otro cancelaría al arrancar las carreras del primero.

## Licencia

SQL Server **Developer** es gratuito, pero solo para desarrollo y pruebas. Para emitir usa **Express**, también gratuito y suficiente. Revisa las condiciones de tu edición.

## Conexión

La cadena se llama `ConnectionStrings:Racing` y nunca se guarda en el repositorio. En desarrollo es opcional: sin ella no hay historial. En producción es obligatoria y se define con la variable de entorno `ConnectionStrings__Racing`.

## Migraciones

En desarrollo se aplican al arrancar. En producción, al desplegar. Desde `backend/`:

```bash
dotnet tool restore
```

```bash
dotnet ef migrations script --idempotent -p src/Racing.Infrastructure -o migracion.sql
```

Para crear una nueva tras cambiar el modelo:

```bash
dotnet ef migrations add Nombre -p src/Racing.Infrastructure
```

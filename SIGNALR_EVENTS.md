# SignalR

Hub: `/hubs/racing`. Es de solo lectura: ningún mensaje del cliente modifica la carrera.

| Mensaje | Dirección | Contenido |
|---|---|---|
| `Watch(sesión)` | Cliente a servidor | Suscribe a la sesión y devuelve su `RaceSnapshot` actual. Falla si no existe |
| `RaceUpdated` | Servidor a cliente | `RaceSnapshot` completo, 10 veces por segundo |

El contrato está en `frontend/src/app/core/race-snapshot.ts` y en `backend/src/Racing.Application/RaceSnapshot.cs`; ambos deben cambiar a la vez.

Cada envío contiene el estado completo, así que perder uno no importa. Tras reconectar, el cliente llama de nuevo a `Watch`.

Una racha de regalos es un solo suceso: conserva su `id` y su `count` crece.

Los avisos sueltos (`PlayerJoined`, `PlayerBoosted`…) y el control de acceso se abordarán en la Fase 6.

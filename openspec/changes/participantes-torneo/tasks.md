# Tareas

- [x] 1. Dominio: `torneos.estado` en la entidad (`status`, `isFinished`), puerto `ParticipantListingRepository` y `TournamentParticipantRepository.remove`.
- [x] 2. Casos de uso: `ListParticipants`, `RemoveParticipant`, `LeaveTournament` y `FinishTournament`, con errores nuevos mapeados en el filtro.
- [x] 3. `lockTournament` rechaza torneos finalizados; chequeo rápido en cada caso de uso de escritura.
- [x] 4. Infraestructura: `PgParticipantListingRepository`, baja con `recalcPlaces` y `finish`.
- [x] 5. HTTP: `ParticipantesController`, DTOs, presenter de administración, Swagger y throttle.
- [x] 6. Base de datos: `schema.sql` y migración idempotente.
- [x] 7. Email de supervisores: se resuelve el `TODO(decision)`.
- [x] 8. Tests: unitarios, e2e y pg (baja contra el oráculo, reingreso, concurrencia con resultados, bloqueos por finalizado, migración repetida).

## Revisión de seguridad

- [x] 9. Finalizado bloquea supervisores, link de invitación y creación de solicitudes, bajo `lockTournament`.
- [x] 10. Finalizar rechaza las solicitudes pendientes en la misma transacción.
- [x] 11. Baja = expulsión: tabla `torneo_expulsiones` y chequeo bajo lock en alta directa, solicitud y aceptación.
- [x] 12. Chequear el resultado de `lockTournament` en `resolve` de solicitudes.
- [x] 13. Migración: CHECK `NOT VALID` + `VALIDATE`, tabla de expulsiones.
- [x] 14. Lint: `tournament-write-requires-lock` y `lock-result-checked`.
- [x] 15. Tests: tabla de escrituras con torneo finalizado derivada de `torneos.module.ts`, expulsión y reingreso, abandono y reingreso, solicitudes rechazadas al finalizar, finalización en paralelo con una solicitud, respuestas públicas sin emails.

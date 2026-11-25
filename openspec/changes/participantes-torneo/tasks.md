# Tareas

- [x] 1. Dominio: `torneos.estado` en la entidad (`status`, `isFinished`), puerto `ParticipantListingRepository` y `TournamentParticipantRepository.remove`.
- [x] 2. Casos de uso: `ListParticipants`, `RemoveParticipant`, `LeaveTournament` y `FinishTournament`, con errores nuevos mapeados en el filtro.
- [x] 3. `lockTournament` rechaza torneos finalizados; chequeo rápido en cada caso de uso de escritura.
- [x] 4. Infraestructura: `PgParticipantListingRepository`, baja con `recalcPlaces` y `finish`.
- [x] 5. HTTP: `ParticipantesController`, DTOs, presenter de administración, Swagger y throttle.
- [x] 6. Base de datos: `schema.sql` y migración idempotente.
- [x] 7. Email de supervisores: se resuelve el `TODO(decision)`.
- [x] 8. Tests: unitarios, e2e y pg (baja contra el oráculo, reingreso, concurrencia con resultados, bloqueos por finalizado, migración repetida).

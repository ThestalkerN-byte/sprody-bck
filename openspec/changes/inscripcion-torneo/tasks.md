# Tareas

> Decisiones cerradas: d1–d16 (d1–d10 en `proposal.md`; d11–d16 en `design.md`, aprobadas con la recomendación).

## Back (`sprody-bck`, rama `feature/inscripcion-torneo`)
- [x] 1. Base:
  - `database/schema.sql`: `costo_inscripcion integer`, `alias_transferencia varchar(22)`, los cuatro `CHECK` (`torneos_costo_inscripcion_ck`, `torneos_alias_transferencia_ck`, `torneos_inscripcion_completa_ck`, `torneos_inscripcion_privado_ck`) y `COMMENT ON COLUMN`.
  - `database/migrations/2026-11-29-inscripcion-torneo.sql`: cabecera, `BEGIN`, `SET LOCAL lock_timeout = '10s'`, `ADD COLUMN IF NOT EXISTS`, `CHECK` en `DO $$ IF NOT EXISTS (pg_constraint)`, comentarios, `COMMIT`.
- [x] 2. Dominio: `domain/tournament/entry-fee.ts` (límites, `TRANSFER_ALIAS_PATTERN`, helpers); `ITournament`/`Tournament` (parámetros al final con default `null`, `with`); `tournament.model.ts`; `TournamentCard` + `RestrictedTournamentCard.payment?`.
- [x] 3. Aplicación: `TournamentFields` + `fieldErrors` (formato) + `entryFeeErrors(final, sent)`; `CreateTournament`; `UpdateTournament` (estado combinado, d4, d6 con el token, d8 sin `usage`); `ListTournaments.toListItem` (`payment` solo con actor).
- [x] 4. Infraestructura: `PgTournamentRepository` (`SEARCH_SQL`, `SELECT_BY_ID`, `SELECT_BY_INVITATION_TOKEN`, `INSERT`, `UPDATE`, `CardRow`, `toCard`).
- [x] 5. HTTP: DTOs create/update (`@IsInt @Min @Max`, `@Transform(blankToNull) @IsString @MaxLength(22) @Matches`); mapeo en `crear` y `gestionar`; presenters (`toPublicTournament`, `toFullCard`, `toRestrictedCard` condicional); response DTOs; Swagger de `POST`, `PATCH` y `GET /torneos`.
- [x] 6. Tests unitarios: `entry-fee`, `entryFeeErrors` (tabla del `PATCH`), casos de uso, `toListItem` por lector, presenters (claves exactas), DTOs, model.
- [x] 7. Tests e2e: `POST`/`PATCH` (201/200/400 con `field` y mensaje, d4, d5, d6); `GET /torneos` anónimo sin claves, con sesión con claves, miembro y `todos=true` completas; `respuestas-publicas` sin el alias en respuestas anónimas.
- [x] 8. Tests pg (`test/inscripcion-torneo.pg-spec.ts`): migración dos veces sobre una base con torneos (idempotente, existentes en `NULL`, constraints iguales a `schema.sql`); cada `CHECK` por SQL directo; repositorio lee y escribe los dos campos en create/update/findById/findByInvitationToken/search.
- [x] 9. `npm run lint` (sin `disable` nuevos), `npm test`, `npm run test:e2e`, `npm run test:pg` en verde. Nota: `test:pg` tiene una falla **previa** a este cambio (también en la base de la rama): `revision-participantes.pg-spec.ts` no registra `RemoveTournamentTeam` (de `eliminar-equipo`) en su tabla de casos de uso de escritura.
- [x] 10. `docs/endpoints-nuevos.md`: `GET /torneos` (tarjetas y tabla de lectores), sección 7 (`POST`/`PATCH` con reglas, errores y tabla), sección 8 (migración nueva antes del back; el front puede salir después).

## Front (`../SprodyFront`, fuera de este cambio del back)
- [ ] 11. Implementar "CONTRATO PARA EL FRONT" de `design.md`: tipos, `validaciones.ts` (regex y `MAX_LONGITUD_ALIAS = 22`), envío en el alta, selector gratis/con costo en el modal de edición, adaptadores sin mocks y visualización en `TorneoCard`, `JugadorTorneoDetalle`, explorar y `TorneoDetalle` con `FeedbackProvider` y variables CSS.
- [ ] 12. Probar contra el back local (:3000) los criterios de aceptación del contrato.

## Despliegue
1. Correr `database/migrations/2026-11-29-inscripcion-torneo.sql` con la API detenida.
2. Deploy del back.
3. Deploy del front (puede ir después: los campos son opcionales y nuevos).

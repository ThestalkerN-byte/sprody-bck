## Context

Ver `proposal.md` para el motivo. Estado actual:

- `TorneosController` tiene `crear()` y `gestionar()` con `@Roles('ADMIN')` que lanzan `NotImplementedException`. `RolesGuard` deja pasar a SADMIN en cualquier `@Roles`.
- La arquitectura es limpia: casos de uso sin Nest en `src/application/tournaments/`, puertos en `src/domain/...`, adaptadores `Pg*` en `src/infrastructure/persistence/`, errores propios (`TournamentApplicationError`) traducidos por `TournamentErrorFilter`. `ValidationFailedError` (de auth) ya se traduce a 400 por `AuthErrorFilter`.
- `assertIsOrganizer(actor, tournament)` ya existe (SADMIN u organizador). Su error `NotTournamentOrganizerError` tiene un mensaje específico del link de invitación que hay que generalizar.
- `PgTournamentRepository` hoy solo lee y setea el token. `ConnectionManager.withTransaction` da el cliente transaccional.
- Esquema: `fn_validar_torneo` ya exige que el organizador tenga rol ADMIN (o SADMIN), deporte y plantilla activos, y que no se baje `cantidad_rondas` por debajo de una ronda existente. `fn_validar_ronda` impide rondas con número mayor a `cantidad_rondas`. El CHECK `torneos_token_visibilidad_ck` prohíbe token en público. `torneos` tiene el trigger `torneos_set_updated_at`, así que `updated_at` se mantiene solo.

## Goals / Non-Goals

**Goals:**
- Casos de uso `CreateTournament` y `UpdateTournament` testeables con fakes, sin Nest.
- Atomicidad del alta (torneo + reglas + rondas) y de la edición estructural (torneo + rondas).
- Autorización por torneo en el caso de uso; el rol solo habilita la ruta.

**Non-Goals:**
- Reimplementar el link de invitación, el ingreso o las solicitudes.
- Editar reglas de puntuación o cambiar de plantilla en un torneo existente.
- Borrar torneos, listar o consultar torneos (`GET`), asignar supervisores, cargar equipos o partidos.
- Cambios de esquema SQL.

## Decisions

1. **Dos casos de uso, `CreateTournament` y `UpdateTournament`**, en `src/application/tournaments/`. Reciben `TournamentActor` (`userId`, `roles`) más un comando con tipos de dominio (no el DTO de Nest). Devuelven la entidad `Tournament`. Alternativa descartada: un único caso de uso con modo; mezcla dos autorizaciones y flujos distintos.

2. **Autorización.** Alta: `@Roles('ADMIN')` en la ruta y el caso de uso exige `ADMIN` o `SADMIN` en `actor.roles` (defensa en profundidad, `NotAllowedToCreateTournamentError`, 403). Edición: se busca el torneo (404), luego `assertIsOrganizer` (403). Se renombra el mensaje de `NotTournamentOrganizerError` a algo genérico ("Solo el organizador del torneo puede hacer esto") y se ajusta el test de invitación si compara el texto. El SUPERVISOR no alcanza ni siquiera con ser supervisor del torneo.

3. **Puertos.** Se extiende `TournamentRepository` con:
   - `create(tournament: Tournament): Promise<void>`: una transacción que inserta en `torneos`, copia `reglas_puntuacion` de `tournament.templateId` a `torneo_reglas_puntuacion` (`INSERT ... SELECT`, solo si hay plantilla) y genera las rondas con `generate_series(1, cantidad_rondas)`.
   - `update(tournament: Tournament, rounds: { from: number; to: number } | null): Promise<void>`: una transacción que, bloqueando la fila con `SELECT ... FOR UPDATE`, borra las rondas sobrantes **antes** del `UPDATE` (el trigger lo exige) o inserta las faltantes **después** (la ronda nueva no puede superar `cantidad_rondas`), y actualiza todas las columnas editables incluyendo `token_invitacion`.
   - `usage(tournamentId): Promise<{ participants: boolean; teams: boolean; matches: boolean }>`: consulta de congelamiento.
   Un nuevo puerto `TournamentCatalog` con `isSportAvailable(id)` e `isTemplateAvailable(id)` (activos) para dar errores 400 claros antes de que salte el trigger. Alternativa descartada: depender solo de las excepciones del trigger, que llegarían como 500 genéricos.

4. **Entidad inmutable.** `Tournament` es de solo lectura; se agrega un método `with(changes)` que devuelve una nueva instancia, y el caso de uso lo usa para aplicar el PATCH. Ahí se aplica la regla de visibilidad: si `visibility` pasa a `publico`, el token del nuevo valor es `null`; si pasa a `privado`, el token sigue `null` (no se genera). `PATCH` nunca setea token.

5. **Congelamiento en el caso de uso**, no en SQL: se llama `usage()` solo si el comando intenta cambiar `deporteId`/`formato`/`cantidadRondas` con un valor distinto al actual. Se lanza `TournamentLockedError` (409) con mensaje que nombra el campo. La carrera entre el chequeo y el UPDATE se cierra en el adaptador: `update()` toma `FOR UPDATE` sobre el torneo y vuelve a verificar partidos antes de tocar rondas; si aparecieron, lanza el mismo error. Los participantes/equipos concurrentes se aceptan como riesgo menor.

6. **Validación en dos capas.** El DTO (`class-validator`, `ValidationPipe` global con `whitelist` y `forbidNonWhitelisted`) valida forma y rangos; el caso de uso revalida lo que importa al negocio (nombre recortado no vacío, rango de rondas, fecha límite futura con `Clock`, deporte/plantilla disponibles) con `ValidationFailedError` y `FieldError`, igual que `UpdateUserRoles`. El DTO de PATCH es todo opcional con `@ValidateIf` para permitir `null` en `ciudad`, `complejo` y `fechaLimitePronosticos`, y rechaza un body sin campos (400 en el caso de uso).

7. **HTTP.** `POST /torneos` responde 201 y `PATCH` 200 con un `toPublicTournament` (presenter en `src/torneos/tournament.presenter.ts`) en camelCase español, sin token de invitación. Errores nuevos en `errors.ts` y en `translate()` del filtro: `TournamentLockedError` a 409 y `NotAllowedToCreateTournamentError` a 403; los 400 salen por `ValidationFailedError`. Los DTO llevan decoradores `@ApiProperty` de Swagger como el resto.

8. **Cableado.** `TorneosModule` registra `CreateTournament` y `UpdateTournament` con `useFactory`, `TournamentCatalog` con `PgTournamentCatalog` (nuevo) y reutiliza `Clock`. El UUID del torneo lo genera el caso de uso (`randomUUID`) para poder testear; las rondas se insertan con `generate_series` y toman su id del default `gen_random_uuid()` de la base.

## Risks / Trade-offs

- [`updated_at` seteado a mano en el UPDATE] → es redundante porque el trigger `torneos_set_updated_at` ya lo hace; se dejó por ser inofensivo y puede quitarse sin efecto.
- [Carrera participante/equipo vs. cambio de formato] → riesgo menor aceptado; el candado de fila cubre partidos, que es lo crítico para las rondas.
- [Borrar rondas sobrantes es destructivo] → solo se permite si no hay partidos, y las rondas vacías no tienen datos que perder.
- [Pasar a público con solicitudes pendientes] → quedan pendientes; el organizador las resuelve o se puede automatizar después.
- [Congelamiento más estricto de lo necesario] → es más fácil relajarlo después que corregir datos inconsistentes.
- [Cambiar el mensaje de `NotTournamentOrganizerError`] → toca un texto ya implementado; se verifica con el spec existente.

## Ajustes durante la implementación

- **`updated_at`**: el diseño original afirmaba que `torneos` no tenía trigger; sí lo tiene (`torneos_set_updated_at`). Se corrigió el contexto y el riesgo asociado.
- **UUID de las rondas**: no los genera el caso de uso; salen del default de la base al insertar con `generate_series`, coherente con la decisión de hacer el alta en SQL.
- **Puerto `TournamentCatalog`**: vive junto a los demás puertos de torneos en `src/domain/tournament-join-request/tournament.catalog.ts` (el diseño no fijaba la ruta); su adaptador es `PgTournamentCatalog`.
- **PATCH con `null`**: solo `ciudad`, `complejo` y `fechaLimitePronosticos` lo aceptan; `null` en `nombre`, `deporteId`, `formato`, `visibilidad`, `cantidadRondas`, `criterioDesempate` o `puestosConPremio` da 400 desde el DTO.
- **Verificación real**: el alta atómica, el rollback ante un fallo al insertar rondas, subir/bajar rondas, el congelamiento por partidos y la distinción de deportes/plantillas activos se validaron contra PostgreSQL (PGlite y una base local descartable); la respuesta del PATCH no expone el token de invitación.
- **Mensaje de `NotTournamentOrganizerError`**: quedó generalizado ("Solo el organizador del torneo puede realizar esta acción"), compartido por invitación, edición y supervisores.

# Propuesta: inscripción del torneo (costo y alias de transferencia)

## Por qué
- El formulario de "Nuevo torneo" del front (rama `feature/inscripcion-gratis-o-costo`) ya deja elegir **Gratis / Con costo**, un monto numérico y un alias, pero **el back no los guarda**: `POST /torneos` los rechazaría (`forbidNonWhitelisted`) y el front hoy ni los manda.
- La tarjeta del torneo, el detalle del jugador y el modal de Explorar muestran costo y alias de **mocks** (`src/data/torneos.ts`: `"$5.000"`, `"prueba.sprody.mp"`). En los torneos reales salen siempre vacíos.
- No existe en ninguna capa: DTOs, tabla `torneos`, entidad `Tournament`, repositorio, presenters ni listado.

## Qué cambia
- **Dos campos nuevos del torneo**, solo para torneos **privados** e informativos (no hay seguimiento de pagos, d9):
  - `costoInscripcion`: `number | null`. Entero de 1 a 999.999.999 (pesos). `null` = gratis. `0` responde 400 (d1).
  - `aliasTransferencia`: `string | null`. Alias BCRA (6 a 20 letras, números, punto o guion) **o** CBU/CVU de 22 dígitos; se recortan los espacios de los extremos (d2).
  - Van **siempre juntos**: los dos con valor o los dos en `null` (d3). Lo garantiza un `CHECK` en la base y la aplicación responde 400 en el campo que falte, mirando el estado final en el `PATCH`.
- **`POST /torneos` y `PATCH /torneos/:torneoId`** aceptan los dos campos.
  - En un torneo público (o que queda público por el mismo `PATCH`): 400 "Solo para torneos privados" en el campo enviado (d5).
  - `PATCH` con `costoInscripcion: null` vacía también el alias (d4).
  - Pasar de privado a público vacía costo y alias, igual que el token de invitación (d6).
  - Se puede cambiar el costo aunque haya inscriptos (d8).
- **Quién ve qué** (d7), resuelto en `ListTournaments.toListItem` con el actor:
  - **Sin sesión** (o sesión inválida / con cambio de contraseña pendiente, que `GET /torneos` ya trata como anónimo): ni monto ni alias. En la tarjeta reducida las claves **no vienen** (d11).
  - **Con sesión y no miembro**: la tarjeta reducida suma `costoInscripcion` y `aliasTransferencia`.
  - **Miembros, organizador y SADMIN**: tarjeta completa (con los dos campos) y respuesta de `POST`/`PATCH`.
- **Base:** columnas `torneos.costo_inscripcion integer NULL` y `torneos.alias_transferencia varchar(22) NULL` con cuatro `CHECK`. Migración idempotente `database/migrations/2026-11-29-inscripcion-torneo.sql`.

## Fuera de alcance
- Registrar quién pagó, comprobantes, estados de pago o recordatorios (d9).
- Cobrar desde la app o validar contra un banco que el alias/CBU exista.
- Costo en torneos públicos.
- Mostrar el costo en `GET /torneos/invitacion/:token` (solo redirige; el detalle lo toma de `GET /torneos`).
- Pozo calculado en el back (el front lo sigue calculando como `costo × participantes`).

## Impacto
- **Código nuevo:** `src/domain/tournament/entry-fee.ts` (límites, patrón BCRA y helper); `entryFeeErrors` en `tournament-fields.ts`; migración.
- **Código modificado:**
  - Dominio: `ITournament`, `Tournament` (+`with`), `tournament.model.ts`, `tournament-search.ts` (`TournamentCard`, `RestrictedTournamentCard`).
  - Aplicación: `tournament-fields.ts`, `create-tournament.ts`, `update-tournament.ts`, `list-tournaments.ts` (`toListItem`).
  - Infraestructura: `pg-tournament.repository.ts` (`SEARCH_SQL`, `SELECT_BY_*`, `INSERT`, `UPDATE`, `CardRow`, `toCard`).
  - HTTP: `create-tournament.dto.ts`, `update-tournament.dto.ts`, `tournament.response.dto.ts`, `tournament-page.response.dto.ts`, `tournament.presenter.ts`, `tournament-page.presenter.ts`, `torneos.controller.ts` (mapeo y Swagger).
  - `database/schema.sql`, `docs/endpoints-nuevos.md`.
- **Compatibilidad:** campos nuevos y opcionales; los torneos existentes quedan gratis (`NULL`). Un cliente viejo que no los manda sigue funcionando. Hay que correr la migración **antes** del deploy del back (el back nuevo selecciona las columnas).
- **Front (`../SprodyFront`):** ver `design.md` → "CONTRATO PARA EL FRONT". Puede salir después del back.

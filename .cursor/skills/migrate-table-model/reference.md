# Tablas y carpetas

Orden de `database/schema.sql`. Una carpeta por tabla. Los archivos van adentro con el nombre de la clase en camelCase: `iRole.ts`, `role.ts`, `role.model.ts`.

| Tabla | Carpeta | Clase | Estado |
|---|---|---|---|
| `roles` | `src/domain/role` | `Role` | hecha |
| `usuarios` | `src/domain/abstract/users` | `User` | hecha |
| `usuario_roles` | `src/domain/user-role` | `UserRole` | hecha |
| `deportes` | `src/domain/sport` | `Sport` | hecha |
| `plantillas_puntuacion` | `src/domain/scoring-template` | `ScoringTemplate` | hecha |
| `reglas_puntuacion` | `src/domain/scoring-rule` | `ScoringRule` | hecha |
| `torneos` | `src/domain/tournament` | `Tournament` | hecha |
| `torneo_reglas_puntuacion` | `src/domain/tournament-scoring-rule` | `TournamentScoringRule` | hecha |
| `equipos` | `src/domain/team` | `Team` | hecha |
| `torneo_equipos` | `src/domain/tournament-team` | `TournamentTeam` | hecha |
| `torneo_supervisores` | `src/domain/tournament-supervisor` | `TournamentSupervisor` | hecha |
| `torneo_participantes` | `src/domain/tournament-participant` | `TournamentParticipant` | hecha |
| `torneo_favoritos` | `src/domain/tournament-favorite` | `TournamentFavorite` | hecha |
| `rondas` | `src/domain/round` | `Round` | hecha |
| `partidos` | `src/domain/match` | `Match` | hecha |
| `pronosticos` | `src/domain/prediction` | `Prediction` | hecha |
| `posiciones` | `src/domain/standing` | `Standing` | hecha |

`SuperAdmin` extiende `User` y no tiene tabla. No lo agregues a esta lista.

Antes de crear archivos, confirmá el estado mirando si existe el `*.model.ts`. Esta tabla puede quedar desactualizada.

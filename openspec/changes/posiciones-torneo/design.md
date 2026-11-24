# Diseño: tabla de posiciones

## Origen de los datos (v1: cálculo en vivo)
- **Por qué en vivo:** la tabla `posiciones` existe pero ningún flujo la escribe. Ver el pendiente importante en `PENDIENTES.md`. Por eso el ranking se agrega en cada pedido desde `torneo_participantes LEFT JOIN pronosticos`, contando solo los partidos con estado `jugado`.
- **Dependencia:** mientras nadie complete `pronosticos.puntos_obtenidos`, todos los jugadores van a figurar con 0 puntos.
- **Cambio futuro:** `StandingRepository` aísla el pasaje a leer la tabla `posiciones` (`ORDER BY puesto`, índice `(torneo_id, puesto)`) cuando exista la carga de resultados.

## Ranking
- **Orden:** `RANK() OVER (ORDER BY puntos DESC, aciertos_exactos DESC, primer_pronostico ASC NULLS LAST)`, donde `primer_pronostico = MIN(pronosticos.created_at)` dentro del torneo.
- **Empates:** los jugadores empatados comparten puesto (1, 1, 3).
- **Puesto con búsqueda:** el RANK se calcula sobre todos los participantes y la búsqueda filtra después, en la consulta externa. Así, un usuario buscado conserva su puesto real.
- **Aciertos:** `aciertosGanador` incluye los aciertos exactos.
- **Usuarios inactivos:** se incluyen.
- **Orden de presentación:** posición, apellido, nombre e id, para que el OFFSET sea estable.

## Acceso
- **Torneo público:** lo ve cualquiera, incluso sin sesión (`@OptionalAuth`).
- **Torneo privado:** lo ven el SADMIN, el organizador, los supervisores y los participantes. El resto recibe 403, también el anónimo.
- **Búsqueda por email:** solo aplica para quien gestiona el torneo (`canManage`) y por igualdad exacta (`lower(email) = lower($3)`). Esto evita que alguien enumere emails registrados.
- **Email en la respuesta:** nunca se devuelve; lo impide la regla de lint `sprody/no-sensitive-in-presenter`.
- **Límite de pedidos:** 60 por minuto por IP (ThrottlerGuard), igual que `GET /torneos`.

## Índices
No hace falta ninguno nuevo. Los índices que ya existen cubren las uniones de la consulta:
- PK de `torneo_participantes`: `(torneo_id, usuario_id)`.
- UNIQUE de `rondas`: `(torneo_id, numero)`.
- `partidos_ronda_id_idx`.
- UNIQUE de `pronosticos`: `(partido_id, usuario_id)`.

La búsqueda solo recorre a los participantes de un torneo, así que no necesita índices trigram sobre `usuarios`.

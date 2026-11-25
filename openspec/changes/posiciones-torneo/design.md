# Diseño: tabla de posiciones

> **Actualización 2026-11-25 (`openspec/changes/pronosticos-torneo`):** el ranking ya no se calcula en vivo. Ahora se lee de la tabla `posiciones`, que escribe la carga de resultados. La consulta en vivo descrita abajo quedó como oráculo de test (`test/support/live-ranking.ts`), y `test/posiciones-consistencia.pg-spec.ts` verifica que la tabla escrita da exactamente el mismo resultado.

## Origen de los datos (v1: cálculo en vivo)
- **Por qué en vivo:** la tabla `posiciones` existe pero ningún flujo la escribe. Ver el pendiente importante en `PENDIENTES.md`. Por eso el ranking se agrega en cada pedido desde `torneo_participantes LEFT JOIN pronosticos`, contando solo los partidos con estado `jugado`.
- **Puntos en vivo:** no se usa `pronosticos.puntos_obtenidos` (nadie la escribe). Los puntos se calculan en la consulta con los marcadores de cada partido `jugado` y las reglas del torneo en `torneo_reglas_puntuacion`:
  - resultado exacto: suma los puntos de `resultado_exacto`;
  - si no es exacto pero acierta ganador o empate: suma los de `acierto_ganador`;
  - no es acumulativo: un exacto no suma además los de ganador;
  - si el torneo no tiene una regla cargada, esa regla vale 0.
- **Cambio futuro:** `StandingRepository` aísla el pasaje a leer la tabla `posiciones` (`ORDER BY puesto`, índice `(torneo_id, puesto)`) cuando exista la carga de resultados.

## Ranking
- **Orden:** `RANK() OVER (ORDER BY puntos DESC, aciertos_exactos DESC, primer_pronostico ASC NULLS LAST)`, donde `primer_pronostico = MIN(pronosticos.created_at)` dentro del torneo.
- **Empates:** los jugadores empatados comparten puesto (1, 1, 3).
- **Desempate por fecha (decisión):** `primer_pronostico` toma el `MIN(created_at)` de **todos** los pronósticos del jugador en el torneo, también los de partidos todavía pendientes. Premia a quien empezó a pronosticar antes, tal como dice la regla "cargó antes". Si un pronóstico se borra y se vuelve a crear, su fecha cambia.
- **Premios con empate en el corte (decisión):** `recibePremio = posicion <= puestos_con_premio`. Si hay empate en el último puesto premiado, cobran todos los empatados. Ejemplo: con 3 premios y posiciones 1, 2, 3, 3, reciben premio 4 personas. Lo cubre un test de `ListStandings`.
- **Puesto con búsqueda:** el RANK se calcula sobre todos los participantes y la búsqueda filtra después, en la consulta externa. Así, un usuario buscado conserva su puesto real.
- **Aciertos:** `aciertosGanador` incluye los aciertos exactos.
- **Usuarios inactivos:** se incluyen.
- **Orden de presentación:** posición, apellido, nombre e id, para que el OFFSET sea estable.

## Acceso
- **Torneo público:** lo ve cualquiera, incluso sin sesión (`@OptionalAuth`).
- **Torneo privado:** lo ven el SADMIN, el organizador, los supervisores y los participantes. El resto recibe 403, también el anónimo.
- **Búsqueda por email:** solo aplica para quien gestiona el torneo (`canManage`) y por igualdad exacta (`lower(email) = lower($3)`). Esto evita que alguien enumere emails registrados.
- **Email en la respuesta:** nunca se devuelve; lo impide la regla de lint `sprody/no-sensitive-in-presenter`.
- **Límite de pedidos:** 60 por minuto por IP (ThrottlerGuard), igual que `GET /torneos`. Detrás de un proxy hay que configurar `TRUST_PROXY` (saltos o IPs/CIDRs del proxy). `true` se rechaza al arrancar porque permitiría falsificar `X-Forwarded-For`.
- **Página fuera de rango:** sin búsqueda, el total sale de un `count(*)` de `torneo_participantes`, que no agrega pronósticos. Con búsqueda se repite el ranking con `LIMIT 1` para obtener el total filtrado.

## Índices
No hace falta ninguno nuevo. Los índices que ya existen cubren las uniones de la consulta:
- PK de `torneo_participantes`: `(torneo_id, usuario_id)`.
- UNIQUE de `rondas`: `(torneo_id, numero)`.
- `partidos_ronda_id_idx`.
- UNIQUE de `pronosticos`: `(partido_id, usuario_id)`.

La búsqueda solo recorre a los participantes de un torneo, así que no necesita índices trigram sobre `usuarios`.

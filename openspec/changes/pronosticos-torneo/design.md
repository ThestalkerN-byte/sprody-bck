# Diseño: fixture, pronósticos y resultados

## Decisiones aprobadas (D1–D12)
- **D1. Plazo:**
  - El cierre es `min(partido.fecha, torneos.fecha_limite_pronosticos)` y se ignoran las fechas vacías. Si no hay ninguna, se puede pronosticar hasta que el partido se juegue.
  - No hay margen previo.
  - Se compara con la hora de la base (`now()` dentro de la transacción), nunca con la del proceso. En el instante exacto del cierre ya está cerrado.
- **D2. Marcadores:** enteros de 0 a 99.
- **D3. Supervisor que carga a nombre de otro:**
  - Solo un supervisor de ESE torneo puede cargar el pronóstico de un participante (`usuarioId` en el body), y también solo dentro del plazo.
  - El trigger `fn_validar_pronostico` también lo exige: el organizador y el SADMIN no pueden.
- **D4. Carga masiva:** todo o nada, hasta 50 pronósticos y sin partidos repetidos. El error trae `detalles: [{ partidoId, motivo }]`.
- **D5. Resultado anticipado:** no se carga un resultado antes de `partido.fecha` (409). Un partido sin fecha se puede cargar.
- **D6. Correcciones:** gana la última carga, protegida por el lock. No hay control de versión.
- **D7. Revertir:** no hay endpoint para volver un resultado a pendiente.
- **D8. Premios:** con algún partido jugado no se pueden cambiar los puestos con premio (409).
  - Se valida en el caso de uso y se revalida bajo `FOR UPDATE` en el repositorio.
  - Antes de que haya partidos jugados, cambiarlos recalcula `recibe_premio`.
  - Las reglas de puntuación no tienen endpoint de edición: se copian de la plantilla al crear el torneo.
- **D9. Auditoría:** `partidos.resultado_cargado_por` (FK con `ON DELETE SET NULL`) y `partidos.resultado_cargado_en`.
- **D10. Lectura del ranking:** `posiciones.aciertos_ganador` y `posiciones.pronosticos_evaluados` permiten leer desde `posiciones` sin cambiar `StandingRow` ni la respuesta.
- **D11. Fila de posiciones:** se crea al sumarse el participante, por alta directa o al aceptar su solicitud, y se recalculan los puestos.
- **D12. Fixture:** va como fase 0 de este mismo cambio.

## Una sola regla de puntos
- `src/domain/prediction/scoring.ts` es la única fuente de verdad de los puntos.
  - **Exacto:** suma `resultado_exacto`.
  - **Ganador o empate acertado, sin ser exacto:** suma `acierto_ganador`.
  - No es acumulativo, y una regla que falta vale 0.
- La carga de resultados lee los pronósticos del partido, los puntúa en TS y los escribe con `UPDATE ... FROM unnest(...)`. Esta es la opción (b) del spec.
- `posiciones.puntos` es la suma de `puntos_obtenidos`.
- Los conteos de aciertos (exactos y de ganador) se hacen en SQL con la misma definición: marcadores iguales o mismo signo.
- **Puestos:** `RANK()` por puntos, después aciertos exactos y después `primer_pronostico ASC NULLS LAST`.
  - Se calculan en SQL y no en TS porque `created_at` tiene microsegundos y un `Date` de JS los pierde, lo que cambiaría el desempate.
  - Los empatados en el corte de premios reciben premio todos.

## Concurrencia
- **Mutex por torneo:** `SELECT ... FROM torneos WHERE id = $1 FOR NO KEY UPDATE` es siempre el primer lock en cada escritura:
  - fixture
  - pronósticos
  - resultados
  - alta de participantes
  - aceptación de solicitudes
- **Por qué `NO KEY UPDATE`:**
  - choca consigo mismo y con el `FOR UPDATE` de la edición del torneo;
  - no choca con el `FOR KEY SHARE` que toman las FK al insertar filas hijas, así que no bloquea inserts ajenos;
  - evita el deadlock de "subir" de KEY SHARE a UPDATE.
- **Resultado contra pronóstico:** se serializan. Un pronóstico no se cuela después del `jugado`, porque la guardia se evalúa con el torneo ya bloqueado.
- **Resultados entre sí:** se serializan. El recálculo es completo (no incremental), así que las correcciones no acumulan errores.
- **Costo:** se serializan todos los pronósticos de un torneo. Son transacciones de pocos milisegundos y recalculan puestos solo cuando cambia el primer pronóstico del jugador, es decir, en su primera carga.
- No hace falta `SERIALIZABLE` ni reintentos.

## Guardias dentro de la transacción
- El caso de uso valida antes lo que no depende de la carrera: existencia, permisos y participación.
- Las reglas sensibles al tiempo y al estado se pasan al repositorio como una guardia:
  - `predictionWindowGuard` para el plazo de los pronósticos;
  - `assertResultAllowed` para D5.
- El repositorio evalúa la guardia después de bloquear y leer el estado con `now()`. Así la regla vive en dominio y aplicación, y la base solo aporta el estado consistente.

## Paso del ranking en vivo a `posiciones`
- **Antes:** el ranking se calculaba en vivo desde marcadores y reglas (`openspec/changes/posiciones-torneo/design.md`).
- **Ahora:** `PgStandingRepository` lee `posiciones` ordenando por `puesto`, con el índice `(torneo_id, puesto)`. La búsqueda filtra sin recalcular el puesto.
- **Oráculo:** la consulta en vivo quedó en `test/support/live-ranking.ts`.
- **Prueba de consistencia:** `test/posiciones-consistencia.pg-spec.ts` compara las dos salidas en un escenario con empates, partidos pendientes, un participante que se suma tarde, una corrección y otro torneo. Pasó, y por eso se quitó el SQL en vivo del código de producción.
- **Bases existentes:** la migración completa `puntos_obtenidos` y `posiciones`. Se verificó contra una base con el esquema anterior, y el resultado coincide con el oráculo.

## Seguridad
- **Pronóstico tardío:** el plazo y el estado se validan en el servidor, con la hora de la base y bajo lock.
- **Pronósticos ajenos antes del cierre:** ningún endpoint los devuelve. `mios` filtra siempre por el usuario del token y el ranking no expone pronósticos.
- **IDOR:** toda búsqueda de partido incluye `r.torneo_id = $1`. Un partido de otro torneo responde 404, igual que uno inexistente.
- **Escalada de permisos:** el resultado y el fixture exigen `assertCanManage` sobre el torneo concreto; el rol global SUPERVISOR no alcanza.
- **Límites y datos sensibles:**
  - DTOs acotados y `@Throttle` de 30 por minuto en las escrituras;
  - las rutas públicas tienen el throttle de listado;
  - SQL literal y parametrizado;
  - los presenters no exponen el email ni `cargado_por_usuario_id`.

## Riesgos conocidos
Están en `PENDIENTES.md`:
- La baja de participantes tiene que recalcular puestos.
- Borrar un torneo con partidos falla por un `RESTRICT`.
- Quitar el rol JUGADOR a un participante con pronósticos hace fallar la carga de resultados de sus partidos.


## Ajustes de la revisión de seguridad (2026-11-25)

- **Límite de pedidos global.** El `ThrottlerGuard` pasó a ser `APP_GUARD` en `app.module.ts`, con 120 pedidos por minuto por IP. Las rutas anónimas declaran su propio `@Throttle`, y las de credenciales usan límites más estrictos. Ya no se usa `@UseGuards(ThrottlerGuard)`, porque con el guard global contaría cada pedido dos veces.
- **Primer pronóstico.** Solo recalcula puestos si el torneo tiene partidos jugados. Antes del primer resultado todos tienen 0 puntos y comparten el puesto. El orden por quién pronosticó antes aparece con la primera carga de resultados, que recalcula todo. Así la ola de primeros pronósticos antes del cierre no hace un recálculo completo con el torneo bloqueado.
- **Resultado de un partido sin fecha.** Solo se admite cuando venció la fecha límite de pronósticos del torneo. Si no, quien carga el resultado lo haría con los pronósticos todavía abiertos.
- **Ex participantes.** La fila de `posiciones` la borra el trigger al salir. El ranking y `recalcPlaces` filtran por `torneo_participantes`, por si quedara alguna. Al reingresar se vuelven a puntuar sus pronósticos de partidos jugados con `scoring.ts`.
- **Migración.** Se corre con la API detenida. Toma `LOCK TABLE torneos IN EXCLUSIVE MODE`: es el modo más liviano que choca con el `ROW SHARE` de `lockTournament`, mientras que `SHARE ROW EXCLUSIVE` no alcanza.

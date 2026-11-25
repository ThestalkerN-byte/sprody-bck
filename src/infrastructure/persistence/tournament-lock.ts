import { type PoolClient } from 'pg';
import { TournamentFinishedError } from '../../application/tournaments/errors.js';

export type Queryable = Pick<PoolClient, 'query'>;

/**
 * Mutex por torneo para todas las escrituras de fixture, pronósticos, resultados, participantes
 * y posiciones. `FOR NO KEY UPDATE` choca consigo mismo y con el `FOR UPDATE` de la edición del
 * torneo, pero no con los `FOR KEY SHARE` que toman las FK al insertar filas hijas: así no
 * bloquea inserts ajenos ni genera deadlocks por "subir" de KEY SHARE a UPDATE. Siempre es el
 * PRIMER lock de la transacción, así el orden de locks es el mismo en todos los caminos.
 *
 * Un torneo finalizado es definitivo: por defecto lanza TournamentFinishedError, chequeado bajo
 * el lock (una finalización en paralelo no puede colarse entre el chequeo y la escritura).
 * `allowFinished` es solo para la propia finalización, que necesita leer el estado.
 *
 * Devuelve false si el torneo no existe.
 */
export async function lockTournament(
  client: Queryable,
  tournamentId: string,
  options: { allowFinished?: boolean } = {},
): Promise<boolean> {
  const result = await client.query<{ estado: string }>(
    'SELECT estado FROM torneos WHERE id = $1 FOR NO KEY UPDATE',
    [tournamentId],
  );
  const row = result.rows[0];
  if (!row) return false;
  if (row.estado === 'finalizado' && !options.allowFinished) throw new TournamentFinishedError();
  return true;
}

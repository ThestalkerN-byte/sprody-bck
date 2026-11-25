import { type PoolClient } from 'pg';

export type Queryable = Pick<PoolClient, 'query'>;

/**
 * Mutex por torneo para todas las escrituras de fixture, pronósticos, resultados y posiciones.
 * `FOR NO KEY UPDATE` choca consigo mismo y con el `FOR UPDATE` de la edición del torneo, pero
 * no con los `FOR KEY SHARE` que toman las FK al insertar filas hijas: así no bloquea inserts
 * ajenos ni genera deadlocks por "subir" de KEY SHARE a UPDATE. Siempre es el PRIMER lock de la
 * transacción, así el orden de locks es el mismo en todos los caminos.
 * Devuelve false si el torneo no existe.
 */
export async function lockTournament(client: Queryable, tournamentId: string): Promise<boolean> {
  const result = await client.query('SELECT id FROM torneos WHERE id = $1 FOR NO KEY UPDATE', [
    tournamentId,
  ]);
  return result.rows.length > 0;
}

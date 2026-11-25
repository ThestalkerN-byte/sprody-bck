import { type UUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { TournamentCatalog } from '../../domain/tournament-join-request/tournament.catalog.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { Tournament } from '../../domain/tournament/tournament.js';
import { throwIfErrors } from '../auth/validation.js';
import {
  PRIZE_LOCKED_MESSAGE,
  TournamentFinishedError,
  TournamentLockedError,
  TournamentNotFoundError,
} from './errors.js';
import { assertIsOrganizer, type TournamentActor } from './tournament-access.js';
import { fieldErrors, type TournamentFields } from './tournament-fields.js';

/** Campos editables; `undefined` = no enviado, `null` vacía ciudad, complejo o fecha límite. */
export type UpdateTournamentCommand = Partial<Omit<TournamentFields, 'templateId'>>;

/** Edita parcialmente un torneo; solo su organizador o un SADMIN. */
export class UpdateTournament {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly catalog: TournamentCatalog,
    private readonly clock: Clock,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    command: UpdateTournamentCommand,
  ): Promise<Tournament> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    assertIsOrganizer(actor, tournament);
    if (tournament.isFinished) throw new TournamentFinishedError();

    const changes = Object.fromEntries(
      Object.entries(command).filter(([, value]) => value !== undefined),
    ) as UpdateTournamentCommand;
    if (Object.keys(changes).length === 0) {
      throwIfErrors([{ field: 'body', message: 'Debe indicar al menos un campo a modificar' }]);
    }
    if (changes.name !== undefined) changes.name = changes.name.trim();

    const errors = fieldErrors(changes, this.clock.now());
    const newSportId = changes.sportId;
    const sportChanged = newSportId !== undefined && newSportId !== tournament.sportId;
    if (sportChanged && !(await this.catalog.isSportAvailable(newSportId))) {
      errors.push({ field: 'deporteId', message: 'El deporte no existe o no está disponible' });
    }
    throwIfErrors(errors);

    const formatChanged = changes.format !== undefined && changes.format !== tournament.format;
    const roundsChanged =
      changes.roundCount !== undefined && changes.roundCount !== tournament.roundCount;
    const prizeChanged =
      changes.prizePlaces !== undefined && changes.prizePlaces !== tournament.prizePlaces;
    if (sportChanged || formatChanged || roundsChanged || prizeChanged) {
      const usage = await this.tournaments.usage(tournamentId);
      // D8: con partidos jugados los premios ya se calcularon sobre ese corte.
      if (prizeChanged && usage.playedMatches) {
        throw new TournamentLockedError(PRIZE_LOCKED_MESSAGE);
      }
      if ((sportChanged || formatChanged) && (usage.participants || usage.teams || usage.matches)) {
        const field = sportChanged ? 'el deporte' : 'el formato';
        throw new TournamentLockedError(
          `No se puede cambiar ${field}: el torneo ya tiene participantes, equipos o partidos`,
        );
      }
      if (roundsChanged && usage.matches) {
        throw new TournamentLockedError(
          'No se puede cambiar la cantidad de rondas: el torneo ya tiene partidos',
        );
      }
    }

    // El token solo se vacía al cambiar la visibilidad; nunca se genera acá.
    const visibilityChanged =
      changes.visibility !== undefined && changes.visibility !== tournament.visibility;
    const updated = tournament.with({
      ...changes,
      ...(visibilityChanged ? { invitationToken: null } : {}),
    });
    await this.tournaments.update(
      updated,
      roundsChanged ? { from: tournament.roundCount, to: updated.roundCount } : null,
    );
    return updated;
  }
}

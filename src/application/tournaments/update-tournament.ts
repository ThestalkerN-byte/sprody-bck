import { type UUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { TournamentCatalog } from '../../domain/tournament-join-request/tournament.catalog.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { Tournament } from '../../domain/tournament/tournament.js';
import { templateUsableFor } from '../../domain/scoring-template/template-usability.js';
import { throwIfErrors } from '../auth/validation.js';
import {
  PRIZE_LOCKED_MESSAGE,
  TournamentFinishedError,
  TournamentLockedError,
  TournamentNotFoundError,
} from './errors.js';
import { assertIsOrganizer, type TournamentActor } from './tournament-access.js';
import {
  TEMPLATE_LOCKED_MESSAGE,
  chosenTemplateError,
  currentTemplateError,
} from './template-check.js';
import {
  entryFeeErrors,
  fieldErrors,
  finalEntryFee,
  type TournamentFields,
} from './tournament-fields.js';

/**
 * Campos editables; `undefined` = no enviado, `null` vacía ciudad, complejo, fecha límite o
 * plantilla (el torneo queda sin reglas). `entryFee: null` pasa a gratis y vacía el alias (d4).
 */
export type UpdateTournamentCommand = Partial<TournamentFields>;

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
    // Costo y alias se validan sobre el estado final (lo actual más lo enviado). No consulta
    // usage(): se pueden cambiar con participantes o partidos jugados (d8).
    const sentFee = { entryFee: changes.entryFee, transferAlias: changes.transferAlias };
    const fee = finalEntryFee(tournament, sentFee, changes.visibility ?? tournament.visibility);
    errors.push(...entryFeeErrors(fee, sentFee));
    const newSportId = changes.sportId;
    const sportChanged = newSportId !== undefined && newSportId !== tournament.sportId;
    const sportValid = !sportChanged || (await this.catalog.isSportAvailable(newSportId));
    if (!sportValid) {
      errors.push({ field: 'deporteId', message: 'El deporte no existe o no está disponible' });
    }
    // D18: la misma plantilla que ya tiene es un no-op (no se revalida ni choca con jugados).
    const templateChanged =
      changes.templateId !== undefined && changes.templateId !== tournament.templateId;
    // d26: vale el dueño del torneo, aunque edite un SADMIN.
    const target = { sportId: newSportId ?? tournament.sportId, organizerId: tournament.organizerId };
    if (templateChanged && changes.templateId) {
      const usability = templateUsableFor(await this.catalog.findTemplate(changes.templateId), target);
      const error = chosenTemplateError(usability, sportValid);
      if (error) errors.push(error);
    } else if (sportChanged && sportValid && !templateChanged && tournament.templateId) {
      // Cambia el deporte sin elegir plantilla: la actual tiene que servir para el deporte nuevo.
      const usability = templateUsableFor(
        await this.catalog.findTemplate(tournament.templateId),
        target,
      );
      const error = currentTemplateError(usability);
      if (error) errors.push(error);
    }
    throwIfErrors(errors);

    const formatChanged = changes.format !== undefined && changes.format !== tournament.format;
    const roundsChanged =
      changes.roundCount !== undefined && changes.roundCount !== tournament.roundCount;
    const prizeChanged =
      changes.prizePlaces !== undefined && changes.prizePlaces !== tournament.prizePlaces;
    if (sportChanged || formatChanged || roundsChanged || prizeChanged || templateChanged) {
      const usage = await this.tournaments.usage(tournamentId);
      // D8: con partidos jugados los premios ya se calcularon sobre ese corte.
      if (prizeChanged && usage.playedMatches) {
        throw new TournamentLockedError(PRIZE_LOCKED_MESSAGE);
      }
      // D18: con partidos jugados ya hay pronósticos puntuados con las reglas actuales.
      if (templateChanged && usage.playedMatches) {
        throw new TournamentLockedError(TEMPLATE_LOCKED_MESSAGE);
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
      entryFee: fee.entryFee,
      transferAlias: fee.transferAlias,
      ...(visibilityChanged ? { invitationToken: null } : {}),
    });
    await this.tournaments.update(
      updated,
      roundsChanged ? { from: tournament.roundCount, to: updated.roundCount } : null,
      {
        templateChanged,
        // Bajo el lock se compara con la base: un PATCH en paralelo no se pisa con esta lectura.
        before: {
          visibility: tournament.visibility,
          entryFee: tournament.entryFee,
          transferAlias: tournament.transferAlias,
        },
      },
    );
    return updated;
  }
}

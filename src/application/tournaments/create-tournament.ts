import { randomUUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { TournamentCatalog } from '../../domain/tournament-join-request/tournament.catalog.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { templateUsableFor } from '../../domain/scoring-template/template-usability.js';
import { Tournament } from '../../domain/tournament/tournament.js';
import { throwIfErrors } from '../auth/validation.js';
import { NotAllowedToCreateTournamentError } from './errors.js';
import { chosenTemplateError } from './template-check.js';
import {
  entryFeeErrors,
  fieldErrors,
  finalEntryFee,
  type TournamentFields,
} from './tournament-fields.js';
import { type TournamentActor } from './tournament-access.js';

export type CreateTournamentCommand = Pick<
  TournamentFields,
  'name' | 'sportId' | 'roundCount' | 'format' | 'visibility'
> &
  Partial<
    Pick<
      TournamentFields,
      'templateId' | 'city' | 'venue' | 'predictionDeadline' | 'tieBreakCriterion' | 'prizePlaces'
      | 'description' | 'entryFee' | 'transferAlias'
    >
  >;

/** Crea un torneo cuyo organizador es quien lo crea; solo ADMIN o SADMIN. */
export class CreateTournament {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly catalog: TournamentCatalog,
    private readonly clock: Clock,
  ) {}

  async execute(actor: TournamentActor, command: CreateTournamentCommand): Promise<Tournament> {
    if (!actor.roles.includes('ADMIN') && !actor.roles.includes('SADMIN')) {
      throw new NotAllowedToCreateTournamentError();
    }

    const errors = fieldErrors(command, this.clock.now());
    const sentFee = { entryFee: command.entryFee, transferAlias: command.transferAlias };
    const fee = finalEntryFee(
      { entryFee: null, transferAlias: null },
      sentFee,
      command.visibility,
    );
    errors.push(...entryFeeErrors(fee, sentFee));
    const sportValid = await this.catalog.isSportAvailable(command.sportId);
    if (!sportValid) {
      errors.push({ field: 'deporteId', message: 'El deporte no existe o no está disponible' });
    }
    const templateId = command.templateId ?? null;
    if (templateId) {
      // El organizador del torneo es quien lo crea: sirve una del sistema o una propia (d25/d26).
      const usability = templateUsableFor(await this.catalog.findTemplate(templateId), {
        sportId: command.sportId,
        organizerId: actor.userId,
      });
      const error = chosenTemplateError(usability, sportValid);
      if (error) errors.push(error);
    }
    throwIfErrors(errors);

    const tournament = new Tournament(
      randomUUID(),
      actor.userId,
      command.sportId,
      templateId,
      command.name.trim(),
      command.roundCount,
      command.format,
      command.visibility,
      command.city ?? null,
      command.venue ?? null,
      command.predictionDeadline ?? null,
      command.tieBreakCriterion ?? 'puntos_aciertos_fecha',
      command.prizePlaces ?? 0,
      null,
      command.description ?? null,
      'activo',
      fee.entryFee,
      fee.transferAlias,
    );
    await this.tournaments.create(tournament);
    return tournament;
  }
}

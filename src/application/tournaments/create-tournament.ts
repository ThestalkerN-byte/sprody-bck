import { randomUUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { TournamentCatalog } from '../../domain/tournament-join-request/tournament.catalog.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { Tournament } from '../../domain/tournament/tournament.js';
import { throwIfErrors } from '../auth/validation.js';
import { NotAllowedToCreateTournamentError } from './errors.js';
import { fieldErrors, type TournamentFields } from './tournament-fields.js';
import { type TournamentActor } from './tournament-access.js';

export type CreateTournamentCommand = Pick<
  TournamentFields,
  'name' | 'sportId' | 'roundCount' | 'format' | 'visibility'
> &
  Partial<
    Pick<
      TournamentFields,
      'templateId' | 'city' | 'venue' | 'predictionDeadline' | 'tieBreakCriterion' | 'prizePlaces'
      | 'description'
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
    if (!(await this.catalog.isSportAvailable(command.sportId))) {
      errors.push({ field: 'deporteId', message: 'El deporte no existe o no está disponible' });
    }
    const templateId = command.templateId ?? null;
    if (templateId && !(await this.catalog.isTemplateAvailable(templateId))) {
      errors.push({ field: 'plantillaId', message: 'La plantilla no existe o no está disponible' });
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
    );
    await this.tournaments.create(tournament);
    return tournament;
  }
}

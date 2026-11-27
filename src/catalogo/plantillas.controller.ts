import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { UUID } from 'crypto';
import { ListScoringTemplates } from '../application/catalog/list-scoring-templates.js';
import { type AuthRequest, requireAuth } from '../auth/auth-request.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { ListScoringTemplatesQueryDto } from './dto/list-scoring-templates.query.dto.js';
import { ScoringTemplateResponseDto } from './dto/scoring-template.response.dto.js';
import { toPublicScoringTemplate } from './scoring-template.presenter.js';

/** Pedidos por minuto (por usuario) para GET /plantillas (D2). */
export const PLANTILLAS_POR_MINUTO = 60;

@ApiBearerAuth()
@ApiTags('catalogo')
@Controller('plantillas')
export class PlantillasController {
  constructor(private readonly listTemplates: ListScoringTemplates) {}

  @Get()
  @Roles('ADMIN')
  @Throttle({ default: { limit: PLANTILLAS_POR_MINUTO, ttl: 60_000 } })
  // La lista depende de quién la pide (incluye sus personalizadas). Con `max-age` el navegador
  // la reusaba sin preguntar: si en el mismo navegador Ana cerraba sesión y entraba Beto, Beto
  // veía las de Ana. `no-cache` revalida siempre (ETag) y `Vary` separa por sesión.
  @Header('Cache-Control', 'private, no-cache')
  @Header('Vary', 'Origin, Authorization, Cookie')
  @ApiOperation({
    summary: 'Lista las plantillas de puntuación',
    description:
      'Solo ADMIN y SADMIN. Plantillas activas de deportes activos, para el select de plantilla al crear o editar un torneo. ' +
      'Un **ADMIN** ve las del sistema y sus personalizadas, nunca las de otro organizador; un **SADMIN** ve todas. ' +
      'Cada una trae `tipo` (`sistema` | `personalizada`), `organizadorId` (null en las del sistema) y `reglas` ' +
      '(una regla ausente vale 0). Orden: por deporte, primero las del sistema, después por nombre. ' +
      '`deporteId` filtra; si no existe o está inactivo responde `[]`. Sin paginado. ' +
      'Los ids los genera la base y cambian entre ambientes: el front no usa ids ni nombres fijos. ' +
      `Máximo ${PLANTILLAS_POR_MINUTO} pedidos por minuto por usuario (429). Cache-Control: private, no-cache (revalida con ETag); Vary: Origin, Authorization, Cookie.`,
  })
  @ApiOkResponse({ description: 'Plantillas visibles', type: ScoringTemplateResponseDto, isArray: true })
  @ApiErrors(400, 401, 429)
  async listar(@Query() query: ListScoringTemplatesQueryDto, @Req() request: AuthRequest) {
    const auth = requireAuth(request);
    const items = await this.listTemplates.execute(
      { userId: auth.user.id, roles: auth.roles },
      { sportId: query.deporteId as UUID | undefined },
    );
    return items.map(toPublicScoringTemplate);
  }
}

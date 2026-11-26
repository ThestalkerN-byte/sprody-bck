import { Injectable, Logger } from '@nestjs/common';
import {
  UserSearchAudit,
  type UserSearchAuditEntry,
} from '../../domain/abstract/users/user-search-audit.js';

/**
 * Auditoría de búsquedas de usuarios por log estructurado (JSON en una línea). Nunca incluye el
 * texto buscado ni datos de los resultados: solo quién buscó, el largo del texto y la cantidad.
 */
@Injectable()
export class LogUserSearchAudit extends UserSearchAudit {
  private readonly logger = new Logger('UserSearchAudit');

  record(entry: UserSearchAuditEntry): void {
    this.logger.log(JSON.stringify({ evento: 'busqueda_usuarios', ...entry }));
  }
}

import { describe, expect, it, vi } from 'vitest';
import { PgUserRepository } from './pg-user.repository.js';

const ID = '11111111-1111-4111-8111-111111111111';

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    email: 'a@b.com',
    password_hash: 'h',
    nombre: 'Lucía',
    apellido: 'Paz',
    fecha_nacimiento: '1990-05-17',
    pais_id: 1,
    provincia_id: 2,
    ciudad_id: 3,
    activo: true,
    debe_cambiar_password: false,
    password_actualizado_en: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

describe('PgUserRepository.updateProfile', () => {
  it('actualiza solo las columnas presentes con parámetros posicionales', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [row()] });
    const repo = new PgUserRepository({ query } as never);

    const user = await repo.updateProfile(ID, {
      name: 'Lucía',
      birthDate: new Date('1990-05-17T00:00:00.000Z'),
      cityId: 3,
    });

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('UPDATE usuarios SET nombre = $2, fecha_nacimiento = $3, ciudad_id = $4');
    expect(sql).toContain('WHERE id = $1 RETURNING');
    expect(sql).not.toContain('apellido = ');
    expect(params).toEqual([ID, 'Lucía', '1990-05-17', 3]);
    expect(user?.name).toBe('Lucía');
  });

  it('devuelve null si no hay fila', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repo = new PgUserRepository({ query } as never);

    expect(await repo.updateProfile(ID, { name: 'X' })).toBeNull();
  });
});

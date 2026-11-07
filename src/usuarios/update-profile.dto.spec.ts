import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateProfileDto } from './update-profile.dto.js';

async function errorsFor(body: object, whitelist = false) {
  const dto = plainToInstance(UpdateProfileDto, body);
  const errors = await validate(dto, whitelist ? { whitelist: true, forbidNonWhitelisted: true } : {});
  return errors.map((e) => e.property);
}

describe('UpdateProfileDto', () => {
  it('acepta campos opcionales válidos y {}', async () => {
    expect(await errorsFor({})).toEqual([]);
    expect(await errorsFor({ nombre: ' Ana ', fechaNacimiento: '1990-05-17', paisId: '1' })).toEqual([]);
  });

  it('rechaza null y vacío en los obligatorios', async () => {
    expect(await errorsFor({ nombre: null, apellido: '  ', fechaNacimiento: null })).toEqual([
      'nombre',
      'apellido',
      'fechaNacimiento',
    ]);
  });

  it('rechaza un campo no permitido como email', async () => {
    expect(await errorsFor({ nombre: 'Ana', email: 'x@y.com' }, true)).toEqual(['email']);
  });
});

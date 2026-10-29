import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './dto/register.dto.js';
import { validationExceptionFactory } from './validation-exception.js';

describe('validación del registro', () => {
  it('responde Es obligatorio en los campos vacíos del formulario', async () => {
    const dto = plainToInstance(RegisterDto, {
      nombre: ' ',
      apellido: '',
      email: '',
      paisId: '',
      provinciaId: '',
      ciudadId: '',
      fechaNacimiento: '',
      contrasena: '',
      confirmarContrasena: '',
    });
    const exception = validationExceptionFactory(await validate(dto));
    const body = exception.getResponse() as {
      message: string;
      errors: Array<{ field: string; message: string }>;
    };

    expect(exception.getStatus()).toBe(400);
    expect(body.message).toBe('Datos inválidos');

    for (const field of [
      'nombre',
      'apellido',
      'pais',
      'provincia',
      'ciudad',
      'fechaNacimiento',
    ]) {
      expect(body.errors).toContainEqual({ field, message: 'Es obligatorio' });
    }
  });
});

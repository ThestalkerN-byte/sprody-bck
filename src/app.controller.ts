import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from './auth/public.decorator.js';
import { AppService } from './app.service.js';

@ApiTags('app')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  // Health check: lo consultan balanceadores y monitores con frecuencia; devuelve un texto fijo sin tocar la base.
  @SkipThrottle()
  @Get()
  @ApiOperation({ summary: 'Comprueba que la API está en marcha',
    description: 'Ruta pública (no requiere Bearer). Sirve como health check: devuelve un texto fijo si el servidor responde.',
  })
  @ApiOkResponse({
    description: 'Texto de bienvenida',
    schema: { type: 'string', example: 'Hello World!' },
  })
  getHello(): string {
    return this.appService.getHello();
  }
}

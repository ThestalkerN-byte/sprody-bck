import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { GeoModule } from './geo/geo.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { TorneosModule } from './torneos/torneos.module.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';

/** Límite por defecto para toda la API (por IP y por minuto). Las rutas sensibles bajan este valor con @Throttle. */
export const PEDIDOS_POR_MINUTO_DEFAULT = 120;

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // ThrottlerGuard es global (APP_GUARD): toda ruta tiene límite por IP aunque no declare @Throttle.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: PEDIDOS_POR_MINUTO_DEFAULT }]),
    DatabaseModule,
    GeoModule,
    AuthModule,
    TorneosModule,
    UsuariosModule,
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com
    ObserveModule.forRoot({
      appKey: 'YOUR_APP_KEY',
      appSecret: 'YOUR_APP_SECRET',
      serviceId: 'sprody-bck',
    }),
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

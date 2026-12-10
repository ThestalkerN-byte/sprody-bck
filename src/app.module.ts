import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogoModule } from './catalogo/catalogo.module.js';
import { GeoModule } from './geo/geo.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { TorneosModule } from './torneos/torneos.module.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';

export { PEDIDOS_POR_MINUTO_DEFAULT } from './infrastructure/http/user-throttler.guard.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // El límite de pedidos (ThrottlerModule + UserThrottlerGuard global) vive en AuthModule: el
    // guard tiene que correr después de autenticar para contar por usuario.
    DatabaseModule,
    GeoModule,
    AuthModule,
    TorneosModule,
    UsuariosModule,
    CatalogoModule,
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com
    ObserveModule.forRoot({
      appKey: 'YOUR_APP_KEY',
      appSecret: 'YOUR_APP_SECRET',
      serviceId: 'sprody-bck',
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

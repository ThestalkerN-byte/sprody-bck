import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule, ObserveInstrument } from './app.module.js';
import { TournamentErrorFilter } from './torneos/tournament-error.filter.js';
import { CatalogErrorFilter } from './catalogo/catalog-error.filter.js';
import { UserErrorFilter } from './usuarios/user-error.filter.js';
import { AuthErrorFilter } from './auth/auth-error.filter.js';
import { validationExceptionFactory } from './auth/validation-exception.js';
import { loadAuthConfig } from './infrastructure/security/auth.config.js';
import { parseTrustProxy } from './infrastructure/http/trust-proxy.js';
import { type NestExpressApplication } from '@nestjs/platform-express';

async function bootstrap() {
  const authConfig = loadAuthConfig();
  // Se valida antes de levantar la app: un valor inválido (o 'true') corta el arranque.
  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
  });
  app.enableShutdownHooks();
  if (trustProxy !== undefined) {
    // Necesario para que el límite de pedidos por IP use la IP real del cliente detrás de un proxy.
    app.set('trust proxy', trustProxy);
  }
  app.use(cookieParser());
  app.enableCors({
    origin: authConfig.frontendOrigin,
    credentials: true,
  });
  app.useGlobalFilters(new AuthErrorFilter(), new TournamentErrorFilter(), new UserErrorFilter(), new CatalogErrorFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: validationExceptionFactory,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('Sprody')
    .setDescription(
      [
        'API del backend de Sprody.',
        '',
        '**Cómo probar rutas protegidas:** ejecutá `POST /auth/login`, copiá el `accessToken` de la respuesta y pegalo en **Authorize** (esquema Bearer). El token queda guardado en el navegador.',
        '',
        '**Roles:** cada ruta indica el rol exigido en su respuesta 403 y en la extensión `x-roles`. `SADMIN` está autorizado en todas.',
        '',
        '**Errores:** el cuerpo es `{ statusCode, message, error }`; los de validación son `{ statusCode: 400, message: \'Datos inválidos\', errors: [{ field, message }] }`.',
      ].join('\n'),
    )
    .setVersion('0.0.1')
    .addBearerAuth()
    .build();
  const documentFactory = () => SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, documentFactory, {
    swaggerOptions: { persistAuthorization: true },
  });

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();

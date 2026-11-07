import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule, ObserveInstrument } from './app.module.js';
import { TournamentErrorFilter } from './torneos/tournament-error.filter.js';
import { UserErrorFilter } from './usuarios/user-error.filter.js';
import { AuthErrorFilter } from './auth/auth-error.filter.js';
import { validationExceptionFactory } from './auth/validation-exception.js';
import { loadAuthConfig } from './infrastructure/security/auth.config.js';

async function bootstrap() {
  const authConfig = loadAuthConfig();
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });
  app.enableShutdownHooks();
  app.use(cookieParser());
  app.enableCors({
    origin: authConfig.frontendOrigin,
    credentials: true,
  });
  app.useGlobalFilters(new AuthErrorFilter(), new TournamentErrorFilter(), new UserErrorFilter());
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
    .setDescription('API del backend de Sprody')
    .setVersion('0.0.1')
    .addBearerAuth()
    .build();
  const documentFactory = () => SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, documentFactory);

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();

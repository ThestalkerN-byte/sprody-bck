import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module.js';
import { LOGINS_POR_MINUTO } from './../src/auth/auth.controller.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TokenIssuer } from './../src/domain/auth/token-issuer.js';
import { UserRepository } from './../src/domain/auth/user.repository.js';
import { RoleRepository } from './../src/domain/auth/role.repository.js';
import { PEDIDOS_POR_MINUTO_DEFAULT } from './../src/app.module.js';

const ME = '22222222-2222-4222-8222-222222222222';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConnectionManager)
      .useValue({
        onModuleInit: async () => undefined,
        onModuleDestroy: async () => undefined,
      })
      .overrideProvider(TokenIssuer)
      .useValue({ verifyAccess: () => ({ sub: ME, passwordUpdatedAt: null }) })
      .overrideProvider(UserRepository)
      .useValue({
        findById: async (id: string) => ({
          id, active: true, passwordUpdatedAt: null, mustChangePassword: false,
          email: 'a@b.com', name: 'Ana', lastName: null,
        }),
      })
      .overrideProvider(RoleRepository)
      .useValue({ findNamesByUserId: async () => ['JUGADOR'] })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('el health check no tiene límite de pedidos', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 130; i++) await request(server).get('/').expect(200);
  });

  it('login: el pedido siguiente al límite por minuto responde 429 (ThrottlerGuard global)', async () => {
    const server = app.getHttpServer();
    // Body vacío (sin pipe de validación en este test): lo que importa es que no sea 429 hasta el límite.
    for (let i = 0; i < LOGINS_POR_MINUTO; i++) {
      const res = await request(server).post('/auth/login').send({});
      expect(res.status).not.toBe(429);
    }
    await request(server).post('/auth/login').send({}).expect(429);
  });

  it('una ruta autenticada sin @Throttle propio usa el límite global por usuario', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < PEDIDOS_POR_MINUTO_DEFAULT; i++) {
      const res = await request(server).get('/auth/me').set('Authorization', 'Bearer x');
      expect(res.status).not.toBe(429);
    }
    await request(server).get('/auth/me').set('Authorization', 'Bearer x').expect(429);
  });

  it('sin sesión, una ruta protegida responde 401 antes de contar el límite', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < PEDIDOS_POR_MINUTO_DEFAULT + 1; i++) {
      await request(server).get('/auth/me').expect(401);
    }
  });

  afterEach(async () => {
    await app.close();
  });
});

import 'reflect-metadata';
import {
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';

import { UserRole } from '../generated/prisma/enums';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../src/auth/guards/roles.guard';
import { PrismaService } from '../src/prisma/prisma.service';
import { StoresController } from '../src/stores/stores.controller';
import { StoresService } from '../src/stores/stores.service';
import { StoresImportService } from '../src/stores/stores-import.service';

jest.mock('@nestjs/mapped-types', () => ({
  PartialType: (BaseClass: new (...args: any[]) => object) => {
    class PartialDto extends BaseClass {}
    return PartialDto;
  },
}));
jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));

describe('CASABELLA - Autenticacao e permissoes (e2e)', () => {
  let app: INestApplication<App>;

  const admin = {
    id: '00000000-0000-4000-8000-000000000201',
    name: 'Administrador Teste',
    email: 'admin@casabella.test',
    role: UserRole.ADMIN,
    active: true,
    passwordHash: bcrypt.hashSync('SenhaTeste123!', 4),
  };

  const rh = {
    id: '00000000-0000-4000-8000-000000000202',
    name: 'RH Teste',
    email: 'rh@casabella.test',
    role: UserRole.RH,
    active: true,
    passwordHash: bcrypt.hashSync('SenhaTeste123!', 4),
  };

  const prismaMock = {
    user: {
      findUnique: jest.fn(
        async ({
          where,
        }: {
          where: { email?: string; id?: string };
        }) => {
          return (
            [admin, rh].find(
              (user) =>
                (where.email !== undefined &&
                  user.email === where.email) ||
                (where.id !== undefined &&
                  user.id === where.id),
            ) ?? null
          );
        },
      ),
    },
  };

  const jwtMock = {
    signAsync: jest.fn(
      async (payload: {
        sub: string;
        email: string;
        role: string;
      }) => {
        return `token-teste-${payload.sub}`;
      },
    ),

    verifyAsync: jest.fn(async (token: string) => {
      const user = [admin, rh].find(
        (item) => token === `token-teste-${item.id}`,
      );

      if (!user) {
        throw new Error('Token invalido');
      }

      return {
        sub: user.id,
        email: user.email,
        role: user.role,
      };
    }),
  };

  const storesMock = {
    create: jest.fn(
      async (dto: { number: string; name: string }) => ({
        id: '00000000-0000-4000-8000-000000000203',
        ...dto,
        active: true,
      }),
    ),
    findAll: jest.fn(async () => []),
    findOne: jest.fn(),
    update: jest.fn(),
    activate: jest.fn(),
    remove: jest.fn(),
  };

  const storesImportMock = {
    preview: jest.fn(),
    confirm: jest.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        controllers: [
          AuthController,
          StoresController,
        ],
        providers: [
          AuthService,
          {
            provide: JwtService,
            useValue: jwtMock,
          },
          {
            provide: PrismaService,
            useValue: prismaMock,
          },
          {
            provide: StoresService,
            useValue: storesMock,
          },
          {
            provide: StoresImportService,
            useValue: storesImportMock,
          },
          {
            provide: APP_GUARD,
            useClass: JwtAuthGuard,
          },
          {
            provide: APP_GUARD,
            useClass: RolesGuard,
          },
        ],
      }).compile();

    app = moduleFixture.createNestApplication();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  async function getToken(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email,
        password: 'SenhaTeste123!',
      })
      .expect(200);

    return response.body.accessToken as string;
  }

  it('login valido retorna 200 e token', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'ADMIN@CASABELLA.TEST',
        password: 'SenhaTeste123!',
      })
      .expect(200);

    expect(response.body.accessToken).toEqual(
      expect.any(String),
    );
    expect(response.body.tokenType).toBe('Bearer');
    expect(response.body.user.role).toBe(UserRole.ADMIN);
    expect(response.body.user.passwordHash).toBeUndefined();
    expect(jwtMock.signAsync).toHaveBeenCalled();
  });

  it('login com senha incorreta retorna 401', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: admin.email,
        password: 'SenhaIncorreta',
      })
      .expect(401);
  });

  it('login com campos invalidos retorna 400', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'invalido',
        password: '',
      })
      .expect(400);
  });

  it('login com campo adicional retorna 400', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: admin.email,
        password: 'SenhaTeste123!',
        role: 'ADMIN',
      })
      .expect(400);
  });

  it('rota protegida sem token retorna 401', async () => {
    await request(app.getHttpServer())
      .get('/stores')
      .expect(401);
  });

  it('token invalido retorna 401', async () => {
    await request(app.getHttpServer())
      .get('/stores')
      .set('Authorization', 'Bearer token-invalido')
      .expect(401);
  });

  it('usuario RH nao pode cadastrar lojas: 403', async () => {
    const token = await getToken(rh.email);

    await request(app.getHttpServer())
      .post('/stores')
      .set('Authorization', `Bearer ${token}`)
      .send({
        number: '901',
        name: 'Loja Teste',
      })
      .expect(403);
  });

  it('administrador pode cadastrar loja: 201', async () => {
    const token = await getToken(admin.email);

    const response = await request(app.getHttpServer())
      .post('/stores')
      .set('Authorization', `Bearer ${token}`)
      .send({
        number: '901',
        name: 'Loja Teste',
      })
      .expect(201);

    expect(response.body.number).toBe('901');
    expect(storesMock.create).toHaveBeenCalled();
  });

  it('cadastro com dados invalidos retorna 400', async () => {
    const token = await getToken(admin.email);

    await request(app.getHttpServer())
      .post('/stores')
      .set('Authorization', `Bearer ${token}`)
      .send({
        number: '',
        name: '',
      })
      .expect(400);
  });
});

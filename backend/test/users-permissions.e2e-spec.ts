import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { UserRole } from '../generated/prisma/enums';
import { AuthService } from '../src/auth/auth.service';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../src/auth/guards/roles.guard';
import { UsersController } from '../src/users/users.controller';
import { UsersService } from '../src/users/users.service';

jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));

const admin = {
  id: '00000000-0000-4000-8000-000000000301',
  name: 'Administrador Teste',
  email: 'admin@casabella.test',
  role: UserRole.ADMIN,
  active: true,
};

const rh = {
  id: '00000000-0000-4000-8000-000000000302',
  name: 'RH Teste',
  email: 'rh@casabella.test',
  role: UserRole.RH,
  active: true,
};

const targetId = '00000000-0000-4000-8000-000000000303';

const jwtMock = {
  verifyAsync: jest.fn(async (token: string) => {
    const current = [admin, rh].find(
      (user) => token === `token-${user.id}`,
    );

    if (!current) {
      throw new Error('Token invalido');
    }

    return {
      sub: current.id,
      email: current.email,
      role: current.role,
    };
  }),
};

const authMock = {
  validateUser: jest.fn(async (id: string) => {
    const user = [admin, rh].find((item) => item.id === id);

    if (!user) {
      throw new Error('Usuario inexistente');
    }

    return user;
  }),
};

const usersMock = {
  findAll: jest.fn(async () => [admin, rh]),

  findOne: jest.fn(async (id: string) => ({
    id,
    name: 'Usuario Alvo',
    role: UserRole.RH,
    active: true,
  })),

  create: jest.fn(
    async (input: {
      name: string;
      email: string;
      role: UserRole;
    }) => ({
      id: targetId,
      name: input.name,
      email: input.email,
      role: input.role,
      active: true,
    }),
  ),

  update: jest.fn(
    async (id: string, input: object, actorId: string) => ({
      id,
      ...input,
      actorId,
    }),
  ),

  resetPassword: jest.fn(async () => ({
    message: 'Senha redefinida com sucesso.',
  })),

  setActive: jest.fn(
    async (id: string, active: boolean, actorId: string) => ({
      id,
      active,
      actorId,
    }),
  ),
};

describe('CASABELLA - permissoes das rotas de usuarios (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        controllers: [UsersController],
        providers: [
          { provide: UsersService, useValue: usersMock },
          { provide: AuthService, useValue: authMock },
          { provide: JwtService, useValue: jwtMock },
          { provide: APP_GUARD, useClass: JwtAuthGuard },
          { provide: APP_GUARD, useClass: RolesGuard },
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

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  const tokenOf = (user: typeof admin) =>
    `Bearer token-${user.id}`;

  it('nega listagem sem token: 401', async () => {
    await request(app.getHttpServer())
      .get('/users')
      .expect(401);

    expect(usersMock.findAll).not.toHaveBeenCalled();
  });

  it('nega token invalido: 401', async () => {
    await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', 'Bearer token-invalido')
      .expect(401);

    expect(usersMock.findAll).not.toHaveBeenCalled();
  });

  it('nega ao RH listagem, criacao e alteracoes: 403', async () => {
    const header = tokenOf(rh);

    await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', header)
      .expect(403);

    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', header)
      .send({
        name: 'Novo',
        email: 'novo@casabella.test',
        password: 'SenhaTeste123!',
        role: UserRole.RH,
      })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/users/${targetId}`)
      .set('Authorization', header)
      .send({ name: 'Alterado' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/users/${targetId}/password`)
      .set('Authorization', header)
      .send({ password: 'NovaSenha123!' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/users/${targetId}/active`)
      .set('Authorization', header)
      .send({ active: false })
      .expect(403);

    expect(usersMock.findAll).not.toHaveBeenCalled();
    expect(usersMock.create).not.toHaveBeenCalled();
    expect(usersMock.update).not.toHaveBeenCalled();
    expect(usersMock.resetPassword).not.toHaveBeenCalled();
    expect(usersMock.setActive).not.toHaveBeenCalled();
  });

  it('permite ao ADMIN listar usuarios: 200', async () => {
    const response = await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', tokenOf(admin))
      .expect(200);

    expect(response.body).toHaveLength(2);
    expect(usersMock.findAll).toHaveBeenCalledTimes(1);
  });

  it('permite ao ADMIN consultar usuario por ID: 200', async () => {
    const response = await request(app.getHttpServer())
      .get(`/users/${targetId}`)
      .set('Authorization', tokenOf(admin))
      .expect(200);

    expect(response.body.id).toBe(targetId);
    expect(usersMock.findOne).toHaveBeenCalledWith(targetId);
  });

  it('recusa ID invalido antes de consultar o servico: 400', async () => {
    await request(app.getHttpServer())
      .get('/users/id-invalido')
      .set('Authorization', tokenOf(admin))
      .expect(400);

    expect(usersMock.findOne).not.toHaveBeenCalled();
  });

  it('permite ao ADMIN cadastrar usuario: 201', async () => {
    const input = {
      name: 'Novo RH',
      email: 'novo@casabella.test',
      password: 'SenhaTeste123!',
      role: UserRole.RH,
    };

    const response = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', tokenOf(admin))
      .send(input)
      .expect(201);

    expect(response.body.id).toBe(targetId);
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(usersMock.create).toHaveBeenCalledWith(input);
  });

  it('envia o ID real do administrador ao editar usuario: 200', async () => {
    await request(app.getHttpServer())
      .patch(`/users/${targetId}`)
      .set('Authorization', tokenOf(admin))
      .send({ name: 'Nome Alterado' })
      .expect(200);

    expect(usersMock.update).toHaveBeenCalledWith(
      targetId,
      { name: 'Nome Alterado' },
      admin.id,
    );
  });

  it('permite ao ADMIN solicitar redefinicao de senha: 200', async () => {
    await request(app.getHttpServer())
      .patch(`/users/${targetId}/password`)
      .set('Authorization', tokenOf(admin))
      .send({ password: 'NovaSenha123!' })
      .expect(200);

    expect(usersMock.resetPassword).toHaveBeenCalledWith(
      targetId,
      'NovaSenha123!',
    );
  });

  it('envia o ID real do administrador para desativacao: 200', async () => {
    await request(app.getHttpServer())
      .patch(`/users/${targetId}/active`)
      .set('Authorization', tokenOf(admin))
      .send({ active: false })
      .expect(200);

    expect(usersMock.setActive).toHaveBeenCalledWith(
      targetId,
      false,
      admin.id,
    );
  });

  it('recusa cadastro com campos obrigatorios ausentes: 400', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', tokenOf(admin))
      .send({
        name: 'Novo RH',
        email: 'novo@casabella.test',
      })
      .expect(400);

    expect(usersMock.create).not.toHaveBeenCalled();
  });

  it('recusa cadastro com perfil invalido: 400', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', tokenOf(admin))
      .send({
        name: 'Novo RH',
        email: 'novo@casabella.test',
        password: 'SenhaTeste123!',
        role: 'SUPER_ADMIN',
      })
      .expect(400);

    expect(usersMock.create).not.toHaveBeenCalled();
  });

  it('recusa cadastro com campo nao autorizado: 400', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', tokenOf(admin))
      .send({
        name: 'Novo RH',
        email: 'novo@casabella.test',
        password: 'SenhaTeste123!',
        role: UserRole.RH,
        active: true,
      })
      .expect(400);

    expect(usersMock.create).not.toHaveBeenCalled();
  });

  it('recusa edicao com campo extra: 400', async () => {
    await request(app.getHttpServer())
      .patch(`/users/${targetId}`)
      .set('Authorization', tokenOf(admin))
      .send({
        name: 'Nome Alterado',
        passwordHash: 'hash-injetado',
      })
      .expect(400);

    expect(usersMock.update).not.toHaveBeenCalled();
  });

  it('recusa redefinicao de senha curta: 400', async () => {
    await request(app.getHttpServer())
      .patch(`/users/${targetId}/password`)
      .set('Authorization', tokenOf(admin))
      .send({ password: '123' })
      .expect(400);

    expect(usersMock.resetPassword).not.toHaveBeenCalled();
  });

  it('recusa ativacao com valor nao booleano: 400', async () => {
    await request(app.getHttpServer())
      .patch(`/users/${targetId}/active`)
      .set('Authorization', tokenOf(admin))
      .send({ active: 'false' })
      .expect(400);

    expect(usersMock.setActive).not.toHaveBeenCalled();
  });
});

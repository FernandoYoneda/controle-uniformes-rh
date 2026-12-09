import 'reflect-metadata';

import {
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

import { UserRole } from '../generated/prisma/enums';
import { AuthService } from '../src/auth/auth.service';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../src/auth/guards/roles.guard';
import { UniformStockMovementsController } from '../src/uniform-stock-movements/uniform-stock-movements.controller';
import { UniformStockMovementsService } from '../src/uniform-stock-movements/uniform-stock-movements.service';
import { UniformBatchesService } from '../src/uniform-stock-movements/uniform-batches.service';
import { UniformPurchaseBatchesService } from '../src/uniform-stock-movements/uniform-purchase-batches.service';
import { UniformReceiptsService } from '../src/uniform-stock-movements/uniform-receipts.service';

jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));

jest.mock('@nestjs/mapped-types', () => ({
  PartialType: (BaseClass: new (...args: any[]) => object) => {
    class PartialDto extends BaseClass {}
    return PartialDto;
  },
}));

describe('CASABELLA - Movimentacoes e atendimentos (e2e)', () => {
  let app: INestApplication<App>;

  const admin = {
    id: '00000000-0000-4000-8000-000000000301',
    name: 'Administrador Teste',
    email: 'admin-movimentos@casabella.test',
    role: UserRole.ADMIN,
    active: true,
  };

  const rh = {
    id: '00000000-0000-4000-8000-000000000302',
    name: 'RH Teste',
    email: 'rh-movimentos@casabella.test',
    role: UserRole.RH,
    active: true,
  };

  const employeeId = '00000000-0000-4000-8000-000000000303';
  const variantId = '00000000-0000-4000-8000-000000000304';
  const movementId = '00000000-0000-4000-8000-000000000305';

  const authMock = {
    validateUser: jest.fn(async (id: string) => {
      const user = [admin, rh].find((item) => item.id === id);

      if (!user) {
        throw new Error('Usuario invalido');
      }

      return user;
    }),
  };

  const jwtMock = {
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

  const movementsMock = {
    create: jest.fn(),
    findAll: jest.fn(async () => []),
    findOne: jest.fn(),
    approve: jest.fn(async (id: string, userId: string) => ({
      id,
      approvedBy: userId,
      status: 'APPROVED',
    })),
    reject: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };

  const batchesMock = {
    create: jest.fn(async (dto: any, userId: string) => ({
      id: '00000000-0000-4000-8000-000000000306',
      ...dto,
      requestedBy: userId,
    })),
    list: jest.fn(async () => []),
  };

  const purchaseBatchesMock = {
    create: jest.fn(),
    findAll: jest.fn(async () => []),
    findOne: jest.fn(),
    approve: jest.fn(),
    reject: jest.fn(),
  };

  const receiptsMock = {
    generateReceipt: jest.fn(),
    generateBatchReceipt: jest.fn(),
  };

  const validDelivery = {
    employeeId,
    type: 'DELIVERY',
    deliveryReason: 'ADMISSION',
    items: [
      {
        variantId,
        quantity: 2,
        condition: 'NEW',
      },
    ],
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        controllers: [UniformStockMovementsController],
        providers: [
          {
            provide: JwtService,
            useValue: jwtMock,
          },
          {
            provide: AuthService,
            useValue: authMock,
          },
          {
            provide: UniformStockMovementsService,
            useValue: movementsMock,
          },
          {
            provide: UniformBatchesService,
            useValue: batchesMock,
          },
          {
            provide: UniformReceiptsService,
            useValue: receiptsMock,
          },
          {
            provide: UniformPurchaseBatchesService,
            useValue: purchaseBatchesMock,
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

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  function token(user: typeof admin | typeof rh): string {
    return `Bearer token-teste-${user.id}`;
  }

  it('bloqueia atendimento sem token: 401', async () => {
    await request(app.getHttpServer())
      .post('/uniform-stock-movements/batches')
      .send(validDelivery)
      .expect(401);

    expect(batchesMock.create).not.toHaveBeenCalled();
  });

  it('bloqueia token invalido: 401', async () => {
    await request(app.getHttpServer())
      .post('/uniform-stock-movements/batches')
      .set('Authorization', 'Bearer invalido')
      .send(validDelivery)
      .expect(401);
  });

  it('permite entrega em lote pelo RH: 201', async () => {
    const response = await request(app.getHttpServer())
      .post('/uniform-stock-movements/batches')
      .set('Authorization', token(rh))
      .send(validDelivery)
      .expect(201);

    expect(response.body.type).toBe('DELIVERY');
    expect(response.body.requestedBy).toBe(rh.id);
    expect(batchesMock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        employeeId,
        type: 'DELIVERY',
      }),
      rh.id,
    );
  });

  it('permite entrega em lote pelo ADMIN: 201', async () => {
    const response = await request(app.getHttpServer())
      .post('/uniform-stock-movements/batches')
      .set('Authorization', token(admin))
      .send(validDelivery)
      .expect(201);

    expect(response.body.requestedBy).toBe(admin.id);
  });

  it('rejeita entrega sem motivo: 400', async () => {
    const invalid = {
      ...validDelivery,
      deliveryReason: 'MOTIVO_INVALIDO',
    };

    await request(app.getHttpServer())
      .post('/uniform-stock-movements/batches')
      .set('Authorization', token(rh))
      .send(invalid)
      .expect(400);

    expect(batchesMock.create).not.toHaveBeenCalled();
  });

  it('rejeita quantidade negativa: 400', async () => {
    await request(app.getHttpServer())
      .post('/uniform-stock-movements/batches')
      .set('Authorization', token(rh))
      .send({
        ...validDelivery,
        items: [{ variantId, quantity: -2, condition: 'NEW' }],
      })
      .expect(400);

    expect(batchesMock.create).not.toHaveBeenCalled();
  });

  it('rejeita identificador de colaborador invalido: 400', async () => {
    await request(app.getHttpServer())
      .post('/uniform-stock-movements/batches')
      .set('Authorization', token(rh))
      .send({
        ...validDelivery,
        employeeId: 'id-invalido',
      })
      .expect(400);

    expect(batchesMock.create).not.toHaveBeenCalled();
  });

  it('permite devolucao em lote pelo RH: 201', async () => {
    const response = await request(app.getHttpServer())
      .post('/uniform-stock-movements/batches')
      .set('Authorization', token(rh))
      .send({
        employeeId,
        type: 'RETURN',
        items: [
          {
            variantId,
            quantity: 1,
            sourceDeliveryId: movementId,
            returnCondition: 'USED',
          },
        ],
      })
      .expect(201);

    expect(response.body.type).toBe('RETURN');
    expect(response.body.requestedBy).toBe(rh.id);
  });

  it('RH nao pode aprovar ajuste: 403', async () => {
    await request(app.getHttpServer())
      .patch(`/uniform-stock-movements/${movementId}/approve`)
      .set('Authorization', token(rh))
      .expect(403);

    expect(movementsMock.approve).not.toHaveBeenCalled();
  });

  it('ADMIN pode aprovar ajuste: 200', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/uniform-stock-movements/${movementId}/approve`)
      .set('Authorization', token(admin))
      .expect(200);

    expect(response.body.status).toBe('APPROVED');
    expect(movementsMock.approve).toHaveBeenCalledWith(
      movementId,
      admin.id,
    );
  });

  it('rejeita ID de movimentacao invalido: 400', async () => {
    await request(app.getHttpServer())
      .patch('/uniform-stock-movements/id-invalido/approve')
      .set('Authorization', token(admin))
      .expect(400);

    expect(movementsMock.approve).not.toHaveBeenCalled();
  });

  it('permite consultar atendimentos do colaborador: 200', async () => {
    await request(app.getHttpServer())
      .get(`/uniform-stock-movements/batches/employee/${employeeId}`)
      .set('Authorization', token(rh))
      .expect(200)
      .expect([]);

    expect(batchesMock.list).toHaveBeenCalledWith(employeeId);
  });
});

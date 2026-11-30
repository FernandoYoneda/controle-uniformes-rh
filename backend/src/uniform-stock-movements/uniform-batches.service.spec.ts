import 'reflect-metadata';

import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  Prisma,
  UniformCondition,
  UniformMovementStatus,
  UniformMovementType,
  UniformReturnCondition,
} from '../../generated/prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { CreateUniformBatchDto } from './dto/create-uniform-batch.dto';
import { UniformBatchesService } from './uniform-batches.service';

describe('UniformBatchesService - seguranca do estoque', () => {
  let service: UniformBatchesService;

  const employee = {
    id: 'employee-1',
    active: true,
    storeId: 'store-1',
    store: {
      number: '001',
      name: 'Loja Teste',
    },
  };

  const variant = {
    id: 'variant-1',
    active: true,
    stockNew: 10,
    stockUsed: 3,
    averageCost: 50,
    product: {
      active: true,
      code: 'UNI001',
    },
    size: {
      active: true,
      name: 'M',
    },
  };

  const delivery = {
    id: 'delivery-1',
    employeeId: employee.id,
    variantId: variant.id,
    type: UniformMovementType.DELIVERY,
    status: UniformMovementStatus.APPROVED,
    quantity: 2,
    unitCost: 50,
  };

  const txMock = {
    employee: {
      findUnique: jest.fn(),
    },
    uniformServiceBatch: {
      create: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    uniformVariant: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    uniformStockMovement: {
      create: jest.fn(),
      findUnique: jest.fn(),
      aggregate: jest.fn(),
    },
  };

  const prismaMock = {
    $transaction: jest.fn(),
  };

  const deliveryDto = (): CreateUniformBatchDto => ({
    employeeId: employee.id,
    type: 'DELIVERY',
    deliveryReason: 'ADMISSION',
    items: [
      {
        variantId: variant.id,
        quantity: 2,
        condition: 'NEW',
      },
    ],
  });

  const returnDto = (): CreateUniformBatchDto => ({
    employeeId: employee.id,
    type: 'RETURN',
    items: [
      {
        variantId: variant.id,
        quantity: 1,
        sourceDeliveryId: delivery.id,
        returnCondition: 'USED',
      },
    ],
  });

  beforeEach(() => {
    jest.resetAllMocks();

    service = new UniformBatchesService(
      prismaMock as unknown as PrismaService,
    );

    prismaMock.$transaction.mockImplementation(
      async (callback: (tx: typeof txMock) => Promise<unknown>) =>
        callback(txMock),
    );

    txMock.employee.findUnique.mockResolvedValue(employee);
    txMock.uniformVariant.findUnique.mockResolvedValue(variant);

    txMock.uniformServiceBatch.create.mockResolvedValue({
      id: 'batch-1',
    });

    txMock.uniformServiceBatch.findUniqueOrThrow.mockResolvedValue({
      id: 'batch-1',
      movements: [],
    });

    txMock.uniformVariant.updateMany.mockResolvedValue({
      count: 1,
    });

    txMock.uniformVariant.update.mockResolvedValue(variant);

    txMock.uniformStockMovement.findUnique.mockResolvedValue(
      delivery,
    );

    txMock.uniformStockMovement.aggregate.mockResolvedValue({
      _sum: {
        quantity: 0,
      },
    });

    txMock.uniformStockMovement.create.mockResolvedValue({
      id: 'movement-1',
    });
  });

  it('realiza entrega valida com baixa de estoque', async () => {
    await service.create(deliveryDto(), 'usuario-rh');

    expect(txMock.uniformVariant.updateMany).toHaveBeenCalledWith({
      where: {
        id: variant.id,
        stockNew: {
          gte: 2,
        },
      },
      data: {
        stockNew: {
          decrement: 2,
        },
      },
    });

    expect(txMock.uniformStockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: UniformMovementType.DELIVERY,
          condition: UniformCondition.NEW,
          status: UniformMovementStatus.APPROVED,
          requestedBy: 'usuario-rh',
        }),
      }),
    );
  });

  it('bloqueia entrega quando o estoque e insuficiente', async () => {
    txMock.uniformVariant.updateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      service.create(deliveryDto(), 'usuario-rh'),
    ).rejects.toThrow(BadRequestException);

    expect(txMock.uniformStockMovement.create).not.toHaveBeenCalled();
  });

  it('bloqueia devolucao de outro colaborador', async () => {
    txMock.uniformStockMovement.findUnique.mockResolvedValue({
      ...delivery,
      employeeId: 'outro-colaborador',
    });

    await expect(
      service.create(returnDto(), 'usuario-rh'),
    ).rejects.toThrow(BadRequestException);

    expect(txMock.uniformVariant.update).not.toHaveBeenCalled();
    expect(txMock.uniformStockMovement.create).not.toHaveBeenCalled();
  });

  it('bloqueia devolucao acima da quantidade disponivel', async () => {
    txMock.uniformStockMovement.aggregate.mockResolvedValue({
      _sum: {
        quantity: 2,
      },
    });

    await expect(
      service.create(returnDto(), 'usuario-rh'),
    ).rejects.toThrow(BadRequestException);

    expect(txMock.uniformVariant.update).not.toHaveBeenCalled();
    expect(txMock.uniformStockMovement.create).not.toHaveBeenCalled();
  });

  it('realiza devolucao valida para estoque usado', async () => {
    await service.create(returnDto(), 'usuario-rh');

    expect(txMock.uniformVariant.update).toHaveBeenCalledWith({
      where: {
        id: variant.id,
      },
      data: {
        stockUsed: {
          increment: 1,
        },
      },
    });

    expect(txMock.uniformStockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: UniformMovementType.RETURN,
          returnCondition: UniformReturnCondition.USED,
          status: UniformMovementStatus.APPROVED,
          sourceDeliveryId: delivery.id,
          requestedBy: 'usuario-rh',
        }),
      }),
    );
  });
  it('retorna conflito quando o Prisma informa P2034', async () => {
    const erro = new Prisma.PrismaClientKnownRequestError(
      'Conflito de transacao simulado',
      {
        code: 'P2034',
        clientVersion: '7.10.1',
      },
    );

    prismaMock.$transaction.mockRejectedValue(erro);

    await expect(
      service.create(deliveryDto(), 'usuario-rh'),
    ).rejects.toThrow(ConflictException);
  });
});
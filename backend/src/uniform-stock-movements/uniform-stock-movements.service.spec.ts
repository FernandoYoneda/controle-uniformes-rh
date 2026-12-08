import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import { UserRole } from '../../generated/prisma/enums';
import {
  UniformMovementStatus,
  UniformMovementType,
} from '../../generated/prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { UniformStockMovementsService } from './uniform-stock-movements.service';

describe('UniformStockMovementsService - permissoes de edicao', () => {
  let service: UniformStockMovementsService;

  const prismaMock = {
    uniformStockMovement: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  const movement = {
    id: 'movimento-1',
    requestedBy: 'usuario-admin',
    status: UniformMovementStatus.PENDING,
    type: UniformMovementType.PURCHASE,
    purchaseBatchId: null,
    notes: 'Observacao original',
  };

  beforeEach(() => {
    jest.clearAllMocks();

    service = new UniformStockMovementsService(
      prismaMock as unknown as PrismaService,
    );

    prismaMock.uniformStockMovement.findUnique.mockResolvedValue({
      ...movement,
    });

    prismaMock.uniformStockMovement.updateMany.mockResolvedValue({
      count: 1,
    });
  });

  it('permite ADMIN editar solicitacao de outro usuario', async () => {
    await service.update(
      movement.id,
      { notes: 'Alteracao administrativa' },
      'outro-admin',
      UserRole.ADMIN,
    );

    expect(prismaMock.uniformStockMovement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: movement.id,
          status: UniformMovementStatus.PENDING,
        }),
      }),
    );
  });

  it('permite RH editar solicitacao propria', async () => {
    await service.update(
      movement.id,
      { notes: 'Alteracao do solicitante' },
      'usuario-admin',
      UserRole.RH,
    );

    expect(prismaMock.uniformStockMovement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: movement.id,
          status: UniformMovementStatus.PENDING,
          requestedBy: 'usuario-admin',
        }),
      }),
    );
  });

  it('bloqueia RH ao editar solicitacao de outro usuario', async () => {
    await expect(
      service.update(
        movement.id,
        { notes: 'Alteracao indevida' },
        'outro-usuario',
        UserRole.RH,
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prismaMock.uniformStockMovement.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    UniformMovementStatus.APPROVED,
    UniformMovementStatus.REJECTED,
  ])('bloqueia edicao com status %s', async (status) => {
    prismaMock.uniformStockMovement.findUnique.mockResolvedValue({
      ...movement,
      status,
    });

    await expect(
      service.update(
        movement.id,
        { notes: 'Alteracao indevida' },
        'usuario-admin',
        UserRole.ADMIN,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prismaMock.uniformStockMovement.updateMany).not.toHaveBeenCalled();
  });

  it('bloqueia edicao quando solicitacao muda durante atualizacao', async () => {
    prismaMock.uniformStockMovement.updateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      service.update(
        movement.id,
        { notes: 'Alteracao concorrente' },
        'usuario-admin',
        UserRole.RH,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it.each([UserRole.ADMIN, UserRole.RH])(
    'bloqueia edicao individual de compra multipla para %s',
    async (role) => {
      prismaMock.uniformStockMovement.findUnique.mockResolvedValue({
        ...movement,
        purchaseBatchId: 'lote-de-compra-1',
      });

      await expect(
        service.update(
          movement.id,
          { notes: 'Alteracao indevida no lote' },
          'usuario-admin',
          role,
        ),
      ).rejects.toThrow(
        'Este item pertence a uma compra múltipla e não pode ser editado individualmente.',
      );

      expect(
        prismaMock.uniformStockMovement.updateMany,
      ).not.toHaveBeenCalled();
    },
  );

  it('exige que a edicao individual filtre itens fora de lotes', async () => {
    await service.update(
      movement.id,
      { notes: 'Alteracao permitida' },
      'usuario-admin',
      UserRole.RH,
    );

    expect(prismaMock.uniformStockMovement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: movement.id,
          purchaseBatchId: null,
          status: UniformMovementStatus.PENDING,
        }),
      }),
    );
  });
});

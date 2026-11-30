import { BadRequestException } from '@nestjs/common';
import {
  UniformMovementStatus,
  UniformMovementType,
  UniformReturnCondition,
} from '../../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { DashboardService } from './dashboard.service';

describe('DashboardService - indicadores sem banco de dados', () => {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const productId = '22222222-2222-4222-8222-222222222222';

  let service: DashboardService;
  let findVariants: jest.Mock;
  let findMovements: jest.Mock;

  beforeEach(() => {
    findVariants = jest.fn().mockResolvedValue([]);
    findMovements = jest.fn().mockResolvedValue([]);
    const prisma = {
      uniformVariant: { findMany: findVariants },
      uniformStockMovement: { findMany: findMovements },
    } as unknown as PrismaService;
    service = new DashboardService(prisma);
  });

  it('calcula estoque centralizado, quantidade disponivel e valor total', async () => {
    findVariants.mockResolvedValue([
      { stockNew: 10, stockUsed: 3, stockDiscarded: 2, averageCost: 12.5 },
      { stockNew: 4, stockUsed: 1, stockDiscarded: 1, averageCost: 20 },
    ]);

    const result = await service.getStockSummary();

    expect(result).toMatchObject({
      totalNew: 14,
      totalUsed: 4,
      totalAvailable: 18,
      totalDiscarded: 3,
      totalValue: 262.5,
      totalVariants: 2,
    });
    expect(result.movements.purchases).toBe(0);
  });

  it('contabiliza movimentacoes financeiras aprovadas por categoria', async () => {
    findMovements.mockResolvedValue([
      { type: UniformMovementType.PURCHASE, quantity: 5, unitCost: 10, returnCondition: null },
      { type: UniformMovementType.DELIVERY, quantity: 2, unitCost: 10, returnCondition: null },
      { type: UniformMovementType.RETURN, quantity: 1, unitCost: 10, returnCondition: UniformReturnCondition.USED },
      { type: UniformMovementType.DISCARD, quantity: 3, unitCost: 10, returnCondition: null },
      { type: UniformMovementType.ADJUSTMENT, quantity: 1, unitCost: null, returnCondition: null },
    ]);

    const result = await service.getStockSummary();

    expect(result.movements).toMatchObject({
      purchases: 5,
      deliveries: 2,
      returns: 1,
      discards: 3,
      adjustments: 1,
      purchaseValue: 50,
      deliveryValue: 20,
      returnValue: 10,
      returnedToStockValue: 10,
      discardValue: 30,
      movementsWithoutCost: 0,
    });
  });

  it('contabiliza devolucao descartada em devolucoes e descartes sem duplicar o valor descartado', async () => {
    findMovements.mockResolvedValue([
      {
        type: UniformMovementType.RETURN,
        quantity: 2,
        unitCost: 15.5,
        returnCondition: UniformReturnCondition.DISCARDED,
      },
    ]);

    const result = await service.getStockSummary();

    expect(result.movements).toMatchObject({
      returns: 2,
      discards: 2,
      returnValue: 31,
      returnedToStockValue: 0,
      discardValue: 31,
    });
  });

  it('identifica custo ausente sem atribuir valor financeiro ficticio', async () => {
    findMovements.mockResolvedValue([
      { type: UniformMovementType.DELIVERY, quantity: 2, unitCost: null, returnCondition: null },
      { type: UniformMovementType.ADJUSTMENT, quantity: 1, unitCost: null, returnCondition: null },
    ]);

    const result = await service.getStockSummary();

    expect(result.movements).toMatchObject({
      deliveries: 2,
      deliveryValue: 0,
      adjustments: 1,
      movementsWithoutCost: 1,
    });
  });

  it('filtra movimentacoes pela loja historica sem aplicar loja ao estoque centralizado', async () => {
    await service.getStockSummary(undefined, undefined, storeId);

    expect(findVariants).toHaveBeenCalledWith({
      where: {},
      select: expect.objectContaining({ stockNew: true, stockUsed: true }),
    });
    expect(findMovements).toHaveBeenCalledWith({
      where: expect.objectContaining({
        status: UniformMovementStatus.APPROVED,
        storeIdAtMovement: storeId,
      }),
      select: expect.any(Object),
    });
    expect(findMovements.mock.calls[0][0].where).not.toHaveProperty('employee');
  });

  it('filtra estoque e movimentacoes pelo produto selecionado', async () => {
    await service.getStockSummary(undefined, undefined, undefined, productId);

    expect(findVariants.mock.calls[0][0].where).toEqual({ productId });
    expect(findMovements.mock.calls[0][0].where.variant).toEqual({
      is: { productId },
    });
  });

  it('monta limites UTC para o periodo solicitado', async () => {
    await service.getStockSummary('2026-11-01', '2026-11-30');

    expect(findMovements.mock.calls[0][0].where.createdAt).toEqual({
      gte: new Date('2026-11-01T00:00:00.000Z'),
      lte: new Date('2026-11-30T23:59:59.999Z'),
    });
  });

  it.each([
    ['data invalida', '2026-02-30', undefined, undefined, undefined],
    ['periodo invertido', '2026-12-01', '2026-11-30', undefined, undefined],
    ['loja invalida', undefined, undefined, 'loja-invalida', undefined],
    ['produto invalido', undefined, undefined, undefined, 'produto-invalido'],
  ])('rejeita %s antes de consultar o Prisma', async (_description, start, end, store, product) => {
    await expect(service.getStockSummary(start, end, store, product)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(findVariants).not.toHaveBeenCalled();
    expect(findMovements).not.toHaveBeenCalled();
  });
});

import { BadRequestException, Injectable } from '@nestjs/common';
import {
  UniformMovementStatus,
  UniformMovementType,
  UniformReturnCondition,
} from '../../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStockSummary(
    startDate?: string,
    endDate?: string,
    storeId?: string,
    productId?: string,
  ) {
    const parseDate = (value: string, endOfDay: boolean): Date => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new BadRequestException(
          'A data deve estar no formato AAAA-MM-DD.',
        );
      }

      const date = new Date(
        `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`,
      );

      if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
      ) {
        throw new BadRequestException('Data inválida.');
      }

      return date;
    };

    const isValidUuid = (value: string): boolean =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value,
      );

    const start = startDate ? parseDate(startDate, false) : undefined;
    const end = endDate ? parseDate(endDate, true) : undefined;

    if (start && end && start > end) {
      throw new BadRequestException(
        'A data inicial não pode ser posterior à data final.',
      );
    }

    if (storeId && !isValidUuid(storeId)) {
      throw new BadRequestException('ID da loja inválido.');
    }

    if (productId && !isValidUuid(productId)) {
      throw new BadRequestException('ID do produto inválido.');
    }

    const [variants, movements] = await Promise.all([
      this.prisma.uniformVariant.findMany({
        where: {
          ...(productId ? { productId } : {}),
        },
        select: {
          stockNew: true,
          stockUsed: true,
          stockDiscarded: true,
          averageCost: true,
        },
      }),

      this.prisma.uniformStockMovement.findMany({
        where: {
          status: UniformMovementStatus.APPROVED,
          createdAt: {
            ...(start ? { gte: start } : {}),
            ...(end ? { lte: end } : {}),
          },

          // Preserva a loja original de cada movimentacao.
          // Nunca utiliza a loja atual do colaborador.
          ...(storeId ? { storeIdAtMovement: storeId } : {}),

          ...(productId
            ? {
                variant: {
                  is: {
                    productId,
                  },
                },
              }
            : {}),
        },
        select: {
          type: true,
          quantity: true,
          unitCost: true,
          returnCondition: true,
        },
      }),
    ]);

    // =====================================================
    // 1. ESTOQUE ATUAL
    // =====================================================

    let totalNew = 0;
    let totalUsed = 0;
    let totalDiscarded = 0;
    let totalValue = 0;

    for (const variant of variants) {
      const availableQuantity =
        variant.stockNew + variant.stockUsed;

      totalNew += variant.stockNew;
      totalUsed += variant.stockUsed;
      totalDiscarded += variant.stockDiscarded;

      totalValue +=
        availableQuantity * Number(variant.averageCost);
    }

    // =====================================================
    // 2. INDICADORES DE MOVIMENTACOES
    // =====================================================

    const movementSummary = {
      purchases: 0,
      deliveries: 0,
      returns: 0,
      discards: 0,
      adjustments: 0,

      // Indicadores financeiros
      purchaseValue: 0,
      deliveryValue: 0,
      returnValue: 0,
      returnedToStockValue: 0,
      discardValue: 0,

      // Alerta de qualidade dos dados financeiros
      movementsWithoutCost: 0,
    };

    for (const movement of movements) {
      const hasUnitCost = movement.unitCost !== null;

      const movementValue = hasUnitCost
        ? movement.quantity * Number(movement.unitCost)
        : 0;

      // Nao considera ausencia de custo em ajustes,
      // pois ajustes podem nao representar valor financeiro.
      if (
        !hasUnitCost &&
        movement.type !== UniformMovementType.ADJUSTMENT
      ) {
        movementSummary.movementsWithoutCost += 1;
      }

      switch (movement.type) {
        // =================================================
        // COMPRAS
        // =================================================

        case UniformMovementType.PURCHASE:
          movementSummary.purchases += movement.quantity;

          if (hasUnitCost) {
            movementSummary.purchaseValue += movementValue;
          }
          break;

        // =================================================
        // ENTREGAS
        // =================================================

        case UniformMovementType.DELIVERY:
          movementSummary.deliveries += movement.quantity;

          if (hasUnitCost) {
            movementSummary.deliveryValue += movementValue;
          }
          break;

        // =================================================
        // DEVOLUCOES
        // =================================================

        case UniformMovementType.RETURN:
          movementSummary.returns += movement.quantity;

          if (hasUnitCost) {
            // Inclui devolucoes usadas e descartadas.
            movementSummary.returnValue += movementValue;
          }

          if (
            movement.returnCondition ===
            UniformReturnCondition.USED
          ) {
            // Valor dos uniformes que voltaram ao estoque usado.
            if (hasUnitCost) {
              movementSummary.returnedToStockValue +=
                movementValue;
            }
          }

          if (
            movement.returnCondition ===
            UniformReturnCondition.DISCARDED
          ) {
            // Devolucao descartada conta como descarte,
            // mas continua fazendo parte do total devolvido.
            movementSummary.discards += movement.quantity;

            if (hasUnitCost) {
              movementSummary.discardValue += movementValue;
            }
          }
          break;

        // =================================================
        // DESCARTES DIRETOS
        // =================================================

        case UniformMovementType.DISCARD:
          movementSummary.discards += movement.quantity;

          if (hasUnitCost) {
            movementSummary.discardValue += movementValue;
          }
          break;

        // =================================================
        // AJUSTES DE ESTOQUE
        // =================================================

        case UniformMovementType.ADJUSTMENT:
          movementSummary.adjustments += 1;
          break;
      }
    }

    // =====================================================
    // 3. RETORNO DO DASHBOARD
    // =====================================================

    const roundMoney = (value: number): number =>
      Number(value.toFixed(2));

    return {
      // Estoque atual
      totalNew,
      totalUsed,
      totalAvailable: totalNew + totalUsed,
      totalDiscarded,
      totalValue: roundMoney(totalValue),
      totalVariants: variants.length,

      // Movimentacoes aprovadas
      movements: {
        ...movementSummary,

        purchaseValue: roundMoney(
          movementSummary.purchaseValue,
        ),

        deliveryValue: roundMoney(
          movementSummary.deliveryValue,
        ),

        returnValue: roundMoney(
          movementSummary.returnValue,
        ),

        returnedToStockValue: roundMoney(
          movementSummary.returnedToStockValue,
        ),

        discardValue: roundMoney(
          movementSummary.discardValue,
        ),
      },
    };
  }
}
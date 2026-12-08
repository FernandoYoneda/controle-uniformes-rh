import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
  UniformCondition,
  UniformMovementStatus,
  UniformMovementType,
} from '../../generated/prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { CreateUniformPurchaseBatchDto } from './dto/create-uniform-purchase-batch.dto';

@Injectable()
export class UniformPurchaseBatchesService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly includeRelations = {
    movements: {
      include: {
        variant: {
          include: {
            product: true,
            size: true,
          },
        },
      },
    },
  };

  private handleTransactionError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      throw new ConflictException(
        'O estoque foi alterado por outra operação. Consulte os dados e tente novamente.',
      );
    }

    throw error;
  }

  async create(dto: CreateUniformPurchaseBatchDto, userId: string) {
    if (
      !Array.isArray(dto.items) ||
      dto.items.length < 1 ||
      dto.items.length > 30
    ) {
      throw new BadRequestException(
        'Informe entre 1 e 30 itens por solicitação.',
      );
    }

    const ids = dto.items.map((item) => item.variantId);

    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(
        'Não repita o mesmo produto e tamanho na solicitação. Agrupe as quantidades em um único item.',
      );
    }

    if (
      dto.items.some(
        (item) =>
          !Number.isInteger(item.quantity) ||
          item.quantity <= 0 ||
          !Number.isFinite(item.unitCost) ||
          item.unitCost < 0,
      )
    ) {
      throw new BadRequestException(
        'Existem quantidades ou custos unitários inválidos.',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const variants = await tx.uniformVariant.findMany({
            where: { id: { in: ids } },
            include: {
              product: true,
              size: true,
            },
          });

          if (variants.length !== ids.length) {
            throw new NotFoundException(
              'Um ou mais produtos e tamanhos não foram encontrados.',
            );
          }

          for (const variant of variants) {
            if (
              !variant.active ||
              !variant.product.active ||
              !variant.size.active
            ) {
              throw new BadRequestException(
                'A solicitação contém produto ou tamanho inativo.',
              );
            }
          }

          return tx.uniformPurchaseBatch.create({
            data: {
              requestedBy: userId,
              notes: dto.notes?.trim() || null,
              status: UniformMovementStatus.PENDING,
              movements: {
                create: dto.items.map((item) => ({
                  variantId: item.variantId,
                  type: UniformMovementType.PURCHASE,
                  condition: UniformCondition.NEW,
                  quantity: item.quantity,
                  unitCost: new Prisma.Decimal(item.unitCost),
                  requestedBy: userId,
                  status: UniformMovementStatus.PENDING,
                })),
              },
            },
            include: this.includeRelations,
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5000,
          timeout: 20000,
        },
      );
    } catch (error: unknown) {
      this.handleTransactionError(error);
    }
  }

  async findAll() {
    return this.prisma.uniformPurchaseBatch.findMany({
      include: this.includeRelations,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const batch = await this.prisma.uniformPurchaseBatch.findUnique({
      where: { id },
      include: this.includeRelations,
    });

    if (!batch) {
      throw new NotFoundException('Solicitação de compra não encontrada.');
    }

    return batch;
  }

  async approve(id: string, userId: string) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const batch = await tx.uniformPurchaseBatch.findUnique({
            where: { id },
            include: {
              movements: true,
            },
          });

          if (!batch) {
            throw new NotFoundException(
              'Solicitação de compra não encontrada.',
            );
          }

          if (batch.status !== UniformMovementStatus.PENDING) {
            throw new BadRequestException(
              'Esta solicitação já foi aprovada ou rejeitada.',
            );
          }

          if (batch.movements.length === 0) {
            throw new BadRequestException(
              'A solicitação não possui itens.',
            );
          }

          const variantIds = batch.movements.map(
            (movement) => movement.variantId,
          );

          if (new Set(variantIds).size !== variantIds.length) {
            throw new BadRequestException(
              'A solicitação contém produtos e tamanhos duplicados.',
            );
          }

          const changedBatch = await tx.uniformPurchaseBatch.updateMany({
            where: {
              id,
              status: UniformMovementStatus.PENDING,
            },
            data: {
              status: UniformMovementStatus.APPROVED,
              approvedBy: userId,
              approvedAt: new Date(),
            },
          });

          if (changedBatch.count !== 1) {
            throw new ConflictException(
              'A situação da solicitação mudou durante a aprovação.',
            );
          }

          for (const movement of batch.movements) {
            if (
              movement.status !== UniformMovementStatus.PENDING ||
              movement.type !== UniformMovementType.PURCHASE ||
              movement.condition !== UniformCondition.NEW ||
              movement.unitCost === null ||
              movement.quantity <= 0 ||
              movement.employeeId !== null ||
              movement.sourceDeliveryId !== null ||
              movement.deliveryReason !== null ||
              movement.returnCondition !== null ||
              movement.adjustmentDirection !== null
            ) {
              throw new BadRequestException(
                'A solicitação contém uma movimentação inválida ou já processada.',
              );
            }

            const variant = await tx.uniformVariant.findUnique({
              where: { id: movement.variantId },
              include: {
                product: true,
                size: true,
              },
            });

            if (!variant) {
              throw new NotFoundException(
                'Produto e tamanho não encontrados.',
              );
            }

            if (
              !variant.active ||
              !variant.product.active ||
              !variant.size.active
            ) {
              throw new BadRequestException(
                'A solicitação contém produto ou tamanho inativo.',
              );
            }

            const existingQuantity =
              variant.stockNew + variant.stockUsed;

            const incomingQuantity = movement.quantity;

            const totalQuantity =
              existingQuantity + incomingQuantity;

            const existingValue = new Prisma.Decimal(
              variant.averageCost,
            ).mul(existingQuantity);

            const incomingValue = new Prisma.Decimal(
              movement.unitCost,
            ).mul(incomingQuantity);

            const newAverageCost = existingValue
              .add(incomingValue)
              .div(totalQuantity)
              .toDecimalPlaces(2);

            const updatedStock = await tx.uniformVariant.updateMany({
              where: {
                id: movement.variantId,
                stockNew: variant.stockNew,
                stockUsed: variant.stockUsed,
                averageCost: variant.averageCost,
              },
              data: {
                stockNew: {
                  increment: incomingQuantity,
                },
                averageCost: newAverageCost,
              },
            });

            if (updatedStock.count !== 1) {
              throw new ConflictException(
                'O estoque mudou durante a aprovação. Tente novamente.',
              );
            }

            const updatedMovement =
              await tx.uniformStockMovement.updateMany({
                where: {
                  id: movement.id,
                  purchaseBatchId: id,
                  status: UniformMovementStatus.PENDING,
                },
                data: {
                  status: UniformMovementStatus.APPROVED,
                  approvedBy: userId,
                  approvedAt: new Date(),
                },
              });

            if (updatedMovement.count !== 1) {
              throw new ConflictException(
                'Um dos itens já foi processado por outra operação.',
              );
            }
          }

          return tx.uniformPurchaseBatch.findUniqueOrThrow({
            where: { id },
            include: this.includeRelations,
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5000,
          timeout: 20000,
        },
      );
    } catch (error: unknown) {
      this.handleTransactionError(error);
    }
  }

  async reject(id: string, userId: string) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const batch = await tx.uniformPurchaseBatch.findUnique({
            where: { id },
            include: { movements: true },
          });

          if (!batch) {
            throw new NotFoundException(
              'Solicitação de compra não encontrada.',
            );
          }

          if (batch.status !== UniformMovementStatus.PENDING) {
            throw new BadRequestException(
              'Esta solicitação já foi aprovada ou rejeitada.',
            );
          }

          if (
            batch.movements.length === 0 ||
            batch.movements.some(
              (movement) =>
                movement.status !== UniformMovementStatus.PENDING,
            )
          ) {
            throw new BadRequestException(
              'A solicitação contém itens já processados ou está vazia.',
            );
          }

          const rejectedAt = new Date();

          const changedBatch = await tx.uniformPurchaseBatch.updateMany({
            where: {
              id,
              status: UniformMovementStatus.PENDING,
            },
            data: {
              status: UniformMovementStatus.REJECTED,
              rejectedAt,
            },
          });

          if (changedBatch.count !== 1) {
            throw new ConflictException(
              'A situação da solicitação mudou.',
            );
          }

          const changedItems = await tx.uniformStockMovement.updateMany({
            where: {
              purchaseBatchId: id,
              status: UniformMovementStatus.PENDING,
            },
            data: {
              status: UniformMovementStatus.REJECTED,
              rejectedAt,
            },
          });

          if (changedItems.count !== batch.movements.length) {
            throw new ConflictException(
              'Não foi possível rejeitar todos os itens.',
            );
          }

          return tx.uniformPurchaseBatch.findUniqueOrThrow({
            where: { id },
            include: this.includeRelations,
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5000,
          timeout: 20000,
        },
      );
    } catch (error: unknown) {
      this.handleTransactionError(error);
    }
  }
}

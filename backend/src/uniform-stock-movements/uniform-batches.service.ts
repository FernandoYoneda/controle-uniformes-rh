import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import {
  Prisma, UniformCondition, UniformDeliveryReason, UniformMovementStatus,
  UniformMovementType, UniformReturnCondition,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUniformBatchDto } from './dto/create-uniform-batch.dto';

@Injectable()
export class UniformBatchesService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly relations = {
    movements: {
      orderBy: { createdAt: 'asc' as const },
      include: { variant: { include: { product: true, size: true } } },
    },
  };

  async list(employeeId: string) {
    return this.prisma.uniformServiceBatch.findMany({
      where: { employeeId },
      include: this.relations,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async create(dto: CreateUniformBatchDto, userId: string) {
    // A validação da DTO ocorre também no ValidationPipe global.
    if (!Array.isArray(dto.items) || dto.items.length < 1 || dto.items.length > 30) {
      throw new BadRequestException('Informe de 1 a 30 uniformes por atendimento.');
    }
    if (dto.type === 'DELIVERY' && !dto.deliveryReason) {
      throw new BadRequestException('Informe o motivo da entrega.');
    }
    if (dto.type === 'RETURN' && dto.deliveryReason !== undefined) {
      throw new BadRequestException('Motivo de entrega não é permitido em devoluções.');
    }
    for (const item of dto.items) {
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 10000) {
        throw new BadRequestException('Quantidade inválida: informe de 1 a 10.000.');
      }
      if (dto.type === 'DELIVERY') {
        if (!item.condition || item.returnCondition || item.sourceDeliveryId) {
          throw new BadRequestException('Itens da entrega precisam de condição NEW ou USED.');
        }
      } else if (!item.sourceDeliveryId || !item.returnCondition || item.condition) {
        throw new BadRequestException('Itens da devolução precisam de entrega original e destino.');
      }
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const employee = await tx.employee.findUnique({
          where: { id: dto.employeeId }, include: { store: true },
        });
        if (!employee) throw new NotFoundException('Colaborador não encontrado.');
        if (dto.type === 'DELIVERY' && !employee.active) {
          throw new BadRequestException('Colaborador desligado não pode receber uniformes.');
        }
        const batch = await tx.uniformServiceBatch.create({
          data: {
            employeeId: employee.id,
            type: dto.type,
            storeNumber: employee.store.number,
            storeName: employee.store.name,
            requestedBy: userId,
            notes: dto.notes?.trim() || null,
          },
        });
        for (const item of dto.items) {
          const variant = await tx.uniformVariant.findUnique({
            where: { id: item.variantId }, include: { product: true, size: true },
          });
          if (!variant) throw new NotFoundException('Produto / tamanho não encontrado.');
          if (dto.type === 'DELIVERY' && (!variant.active || !variant.product.active || !variant.size.active)) {
            throw new BadRequestException('Produto ou tamanho inativo.');
          }
          if (dto.type === 'DELIVERY') {
            const stockField = item.condition === 'NEW' ? 'stockNew' : 'stockUsed';
            const reserved = await tx.uniformVariant.updateMany({
              where: { id: variant.id, [stockField]: { gte: item.quantity } },
              data: { [stockField]: { decrement: item.quantity } },
            });
            if (reserved.count !== 1) {
              throw new BadRequestException(`Estoque insuficiente: ${variant.product.code}/${variant.size.name}.`);
            }
            await tx.uniformStockMovement.create({
              data: {
                serviceBatchId: batch.id,
                variantId: variant.id,
                employeeId: employee.id,
                storeIdAtMovement: employee.storeId,
                storeNumberAtMovement: employee.store.number,
                storeNameAtMovement: employee.store.name,
                type: UniformMovementType.DELIVERY,
                condition: item.condition === 'NEW' ? UniformCondition.NEW : UniformCondition.USED,
                quantity: item.quantity,
                deliveryReason: dto.deliveryReason === 'ADMISSION'
                  ? UniformDeliveryReason.ADMISSION : UniformDeliveryReason.REPLACEMENT,
                unitCost: variant.averageCost,
                notes: dto.notes?.trim(),
                status: UniformMovementStatus.APPROVED,
                requestedBy: userId, approvedBy: userId, approvedAt: new Date(),
              },
            });
          } else {
            const source = await tx.uniformStockMovement.findUnique({
              where: { id: item.sourceDeliveryId },
            });
            if (!source || source.type !== UniformMovementType.DELIVERY ||
                source.status !== UniformMovementStatus.APPROVED ||
                source.employeeId !== employee.id || source.variantId !== variant.id) {
              throw new BadRequestException('Entrega original inválida para a matrícula/produto.');
            }
            const returned = await tx.uniformStockMovement.aggregate({
              where: {
                sourceDeliveryId: source.id,
                type: UniformMovementType.RETURN,
                status: UniformMovementStatus.APPROVED,
              },
              _sum: { quantity: true },
            });
            if (item.quantity > source.quantity - (returned._sum.quantity ?? 0)) {
              throw new BadRequestException(`Quantidade excedida: ${variant.product.code}/${variant.size.name}.`);
            }
            const stockField = item.returnCondition === 'USED' ? 'stockUsed' : 'stockDiscarded';
            await tx.uniformVariant.update({
              where: { id: variant.id }, data: { [stockField]: { increment: item.quantity } },
            });
            await tx.uniformStockMovement.create({
              data: {
                serviceBatchId: batch.id,
                variantId: variant.id,
                employeeId: employee.id,
                storeIdAtMovement: employee.storeId,
                storeNumberAtMovement: employee.store.number,
                storeNameAtMovement: employee.store.name,
                sourceDeliveryId: source.id,
                type: UniformMovementType.RETURN,
                condition: UniformCondition.USED,
                returnCondition: item.returnCondition === 'USED'
                  ? UniformReturnCondition.USED : UniformReturnCondition.DISCARDED,
                quantity: item.quantity,
                unitCost: source.unitCost,
                notes: dto.notes?.trim(),
                status: UniformMovementStatus.APPROVED,
                requestedBy: userId, approvedBy: userId, approvedAt: new Date(),
              },
            });
          }
        }
        return tx.uniformServiceBatch.findUniqueOrThrow({
          where: { id: batch.id }, include: this.relations,
        });
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5000,
        timeout: 20000,
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('O estoque foi alterado por outra operação. Atualize os dados antes de repetir.');
      }
      throw error;
    }
  }
}

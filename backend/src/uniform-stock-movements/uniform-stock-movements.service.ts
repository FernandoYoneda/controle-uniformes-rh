import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { UserRole } from '../../generated/prisma/enums';

import { PrismaService } from '../prisma/prisma.service';

import {
  Prisma,
  UniformAdjustmentDirection,
  UniformCondition,
  UniformMovementType,
  UniformMovementStatus,
  UniformReturnCondition,
} from '../../generated/prisma/client';

import { CreateUniformStockMovementDto } from './dto/create-uniform-stock-movement.dto';
import { UpdateUniformStockMovementDto } from './dto/update-uniform-stock-movement.dto';

@Injectable()
export class UniformStockMovementsService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly includeRelations = {
    variant: {
      include: {
        product: true,
        size: true,
      },
    },
    employee: {
      include: {
        store: true,
      },
    },
  };

  async create(dto: CreateUniformStockMovementDto, userId: string) {
    const variant = await this.prisma.uniformVariant.findUnique({
      where: { id: dto.variantId },
      include: {
        product: true,
        size: true,
      },
    });

    if (!variant) {
      throw new NotFoundException('Produto e tamanho não encontrados.');
    }

    if (!variant.active || !variant.product.active || !variant.size.active) {
      throw new BadRequestException('O produto ou tamanho está inativo.');
    }

    if (
      dto.type === UniformMovementType.DELIVERY ||
      dto.type === UniformMovementType.RETURN
    ) {
      if (!dto.employeeId) {
        throw new BadRequestException(
          'É obrigatório informar o funcionário para entregas e devoluções.',
        );
      }
    }

    if (dto.employeeId) {
      const employee = await this.prisma.employee.findUnique({
        where: { id: dto.employeeId },
      });

      if (!employee) {
        throw new NotFoundException('Funcionário não encontrado.');
      }

      if (!employee.active && dto.type === UniformMovementType.DELIVERY) {
        throw new BadRequestException(
          'Não é permitido entregar uniformes a funcionários inativos.',
        );
      }
    }

    if (dto.type === UniformMovementType.DELIVERY) {
      if (
        dto.sourceDeliveryId !== undefined ||
        dto.returnCondition !== undefined
      ) {
        throw new BadRequestException(
          'Campos de devolução não são permitidos em entregas.',
        );
      }

      return this.createDelivery(dto, userId);
    }

    if (dto.type === UniformMovementType.RETURN) {
      if (dto.deliveryReason !== undefined) {
        throw new BadRequestException(
          'O motivo de entrega não é permitido em devoluções.',
        );
      }

      return this.createReturn(dto, userId);
    }

    if (dto.type === UniformMovementType.ADJUSTMENT) {
      return this.createAdjustment(dto, userId);
    }

    if (dto.type === UniformMovementType.DISCARD) {
      return this.createDiscard(dto, userId);
    }

    if (dto.adjustmentDirection !== undefined) {
      throw new BadRequestException(
        'A direcao do ajuste e permitida somente para ADJUSTMENT.',
      );
    }

    if (dto.deliveryReason !== undefined) {
      throw new BadRequestException(
        'O motivo da entrega é permitido somente para DELIVERY.',
      );
    }

    if (
      dto.sourceDeliveryId !== undefined ||
      dto.returnCondition !== undefined
    ) {
      throw new BadRequestException(
        'Campos de devolução são permitidos somente para RETURN.',
      );
    }

    if (
      dto.type === UniformMovementType.PURCHASE &&
      dto.unitCost === undefined
    ) {
      throw new BadRequestException(
        'O custo unitário é obrigatório para entradas de compra.',
      );
    }

    if (
      dto.type === UniformMovementType.PURCHASE &&
      dto.condition !== UniformCondition.NEW
    ) {
      throw new BadRequestException(
        'Entradas de compra devem utilizar a condição NEW.',
      );
    }

    return this.prisma.uniformStockMovement.create({
      data: {
        variantId: dto.variantId,
        employeeId: dto.employeeId,
        type: dto.type,
        condition: dto.condition,
        quantity: dto.quantity,
        unitCost: dto.unitCost,
        notes: dto.notes,
        requestedBy: userId,
        status: UniformMovementStatus.PENDING,
      },
      include: this.includeRelations,
    });
  }

  private async createAdjustment(
    dto: CreateUniformStockMovementDto,
    userId: string,
  ) {
    if (
      dto.adjustmentDirection !== UniformAdjustmentDirection.INCREASE &&
      dto.adjustmentDirection !== UniformAdjustmentDirection.DECREASE
    ) {
      throw new BadRequestException(
        'Informe INCREASE ou DECREASE para solicitar o ajuste.',
      );
    }

    if (!dto.notes?.trim()) {
      throw new BadRequestException(
        'A justificativa do ajuste de estoque e obrigatoria.',
      );
    }

    if (dto.employeeId !== undefined) {
      throw new BadRequestException(
        'Ajustes de estoque nao devem informar colaborador.',
      );
    }

    if (dto.unitCost !== undefined) {
      throw new BadRequestException(
        'O custo unitario nao deve ser informado em ajustes.',
      );
    }

    if (
      dto.deliveryReason !== undefined ||
      dto.sourceDeliveryId !== undefined ||
      dto.returnCondition !== undefined
    ) {
      throw new BadRequestException(
        'Campos de entrega ou devolucao nao sao permitidos em ajustes.',
      );
    }

    return this.prisma.uniformStockMovement.create({
      data: {
        variantId: dto.variantId,
        type: UniformMovementType.ADJUSTMENT,
        condition: dto.condition,
        quantity: dto.quantity,
        adjustmentDirection: dto.adjustmentDirection,
        notes: dto.notes.trim(),
        requestedBy: userId,
        status: UniformMovementStatus.PENDING,
      },
      include: this.includeRelations,
    });
  }

  private async createDiscard(
    dto: CreateUniformStockMovementDto,
    userId: string,
  ) {
    if (dto.condition !== UniformCondition.USED) {
      throw new BadRequestException(
        'O descarte avulso deve utilizar a condição USED.',
      );
    }

    if (!dto.notes?.trim()) {
      throw new BadRequestException(
        'A justificativa do descarte é obrigatória.',
      );
    }

    if (
      dto.employeeId !== undefined ||
      dto.unitCost !== undefined ||
      dto.deliveryReason !== undefined ||
      dto.sourceDeliveryId !== undefined ||
      dto.returnCondition !== undefined ||
      dto.adjustmentDirection !== undefined
    ) {
      throw new BadRequestException(
        'O descarte avulso não permite campos de entrega, devolução, ajuste, colaborador ou custo unitário.',
      );
    }

    return this.prisma.uniformStockMovement.create({
      data: {
        variantId: dto.variantId,
        type: UniformMovementType.DISCARD,
        condition: UniformCondition.USED,
        quantity: dto.quantity,
        notes: dto.notes.trim(),
        requestedBy: userId,
        status: UniformMovementStatus.PENDING,
      },
      include: this.includeRelations,
    });
  }

  private async createDelivery(
    dto: CreateUniformStockMovementDto,
    userId: string,
  ) {
    if (!dto.employeeId) {
      throw new BadRequestException(
        'O colaborador é obrigatório para entregas.',
      );
    }

    if (!dto.deliveryReason) {
      throw new BadRequestException('Informe ADMISSION ou REPLACEMENT.');
    }

    if (dto.unitCost !== undefined) {
      throw new BadRequestException('Não informe custo unitário em entregas.');
    }

    return this.prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({
        where: { id: dto.employeeId },
        include: { store: true },
      });

      if (!employee) {
        throw new NotFoundException('Colaborador não encontrado.');
      }

      if (!employee.active) {
        throw new BadRequestException(
          'Não é permitido entregar uniformes a colaboradores inativos.',
        );
      }

      const variant = await tx.uniformVariant.findUnique({
        where: { id: dto.variantId },
        include: {
          product: true,
          size: true,
        },
      });

      if (!variant) {
        throw new NotFoundException('Produto e tamanho não encontrados.');
      }

      if (!variant.active || !variant.product.active || !variant.size.active) {
        throw new BadRequestException('Produto ou tamanho inativo.');
      }

      const stockField =
        dto.condition === UniformCondition.NEW ? 'stockNew' : 'stockUsed';

      const updated = await tx.uniformVariant.updateMany({
        where: {
          id: dto.variantId,
          [stockField]: {
            gte: dto.quantity,
          },
        },
        data: {
          [stockField]: {
            decrement: dto.quantity,
          },
        },
      });

      if (updated.count !== 1) {
        throw new BadRequestException(
          'Estoque insuficiente para realizar a entrega.',
        );
      }

      return tx.uniformStockMovement.create({
        data: {
          variantId: dto.variantId,
          employeeId: dto.employeeId,
          storeIdAtMovement: employee.storeId,
          storeNumberAtMovement: employee.store.number,
          storeNameAtMovement: employee.store.name,
          type: UniformMovementType.DELIVERY,
          condition: dto.condition,
          quantity: dto.quantity,
          deliveryReason: dto.deliveryReason,
          unitCost: variant.averageCost,
          notes: dto.notes,
          requestedBy: userId,
          approvedBy: userId,
          approvedAt: new Date(),
          status: UniformMovementStatus.APPROVED,
        },
        include: this.includeRelations,
      });
    });
  }

  private async createReturn(
    dto: CreateUniformStockMovementDto,
    userId: string,
  ) {
    if (!dto.employeeId) {
      throw new BadRequestException(
        'O colaborador é obrigatório para devoluções.',
      );
    }

    if (!dto.sourceDeliveryId) {
      throw new BadRequestException('Informe a entrega original da devolução.');
    }

    if (!dto.returnCondition) {
      throw new BadRequestException(
        'Informe USED ou DISCARDED para a devolução.',
      );
    }

    if (dto.unitCost !== undefined) {
      throw new BadRequestException(
        'Não informe custo unitário em devoluções.',
      );
    }

    if (dto.condition !== UniformCondition.USED) {
      throw new BadRequestException(
        'Devoluções devem utilizar condition USED. O destino é definido por returnCondition.',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const delivery = await tx.uniformStockMovement.findUnique({
            where: { id: dto.sourceDeliveryId },
          });

          if (!delivery) {
            throw new NotFoundException('Entrega original não encontrada.');
          }

          if (
            delivery.type !== UniformMovementType.DELIVERY ||
            delivery.status !== UniformMovementStatus.APPROVED
          ) {
            throw new BadRequestException(
              'A movimentação informada não é uma entrega aprovada.',
            );
          }

          if (
            delivery.employeeId !== dto.employeeId ||
            delivery.variantId !== dto.variantId
          ) {
            throw new BadRequestException(
              'A entrega não pertence ao colaborador ou produto informado.',
            );
          }

          // A devolucao registra a loja atual do colaborador neste instante;
          // a loja da entrega original permanece preservada no registro dela.
          const employee = await tx.employee.findUnique({
            where: { id: dto.employeeId },
            include: { store: true },
          });

          if (!employee) {
            throw new NotFoundException('Colaborador não encontrado.');
          }

          const totalDevolvido = await tx.uniformStockMovement.aggregate({
            where: {
              sourceDeliveryId: delivery.id,
              type: UniformMovementType.RETURN,
              status: UniformMovementStatus.APPROVED,
            },
            _sum: {
              quantity: true,
            },
          });

          const quantidadeDevolvida = totalDevolvido._sum.quantity ?? 0;

          const quantidadeDisponivel = delivery.quantity - quantidadeDevolvida;

          if (dto.quantity > quantidadeDisponivel) {
            throw new BadRequestException(
              `Quantidade indisponível para devolução. Restam ${quantidadeDisponivel} unidade(s) vinculadas a esta entrega.`,
            );
          }

          const stockField =
            dto.returnCondition === UniformReturnCondition.USED
              ? 'stockUsed'
              : 'stockDiscarded';

          await tx.uniformVariant.update({
            where: { id: dto.variantId },
            data: {
              [stockField]: {
                increment: dto.quantity,
              },
            },
          });

          return tx.uniformStockMovement.create({
            data: {
              variantId: dto.variantId,
              employeeId: dto.employeeId,
              storeIdAtMovement: employee.storeId,
              storeNumberAtMovement: employee.store.number,
              storeNameAtMovement: employee.store.name,
              sourceDeliveryId: delivery.id,
              type: UniformMovementType.RETURN,
              condition: UniformCondition.USED,
              returnCondition: dto.returnCondition,
              quantity: dto.quantity,
              unitCost: delivery.unitCost,
              notes: dto.notes,
              requestedBy: userId,
              approvedBy: userId,
              approvedAt: new Date(),
              status: UniformMovementStatus.APPROVED,
            },
            include: {
              ...this.includeRelations,
              sourceDelivery: true,
            },
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5000,
          timeout: 10000,
        },
      );
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'Outra movimentação alterou o estoque durante a devolução. Consulte o saldo e tente novamente.',
        );
      }

      throw error;
    }
  }

  async findAll() {
    return this.prisma.uniformStockMovement.findMany({
      include: this.includeRelations,
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findOne(id: string) {
    const movement = await this.prisma.uniformStockMovement.findUnique({
      where: { id },
      include: this.includeRelations,
    });

    if (!movement) {
      throw new NotFoundException('Movimentação não encontrada.');
    }

    return movement;
  }

  async update(
    id: string,
    dto: UpdateUniformStockMovementDto,
    userId: string,
    userRole: UserRole,
  ) {
    const movement = await this.findOne(id);

    if (movement.purchaseBatchId !== null) {
      throw new BadRequestException(
        'Este item pertence a uma compra múltipla e não pode ser editado individualmente.',
      );
    }

    if (movement.status !== UniformMovementStatus.PENDING) {
      throw new BadRequestException(
        'Somente movimentações pendentes podem ser editadas.',
      );
    }

    if (userRole !== UserRole.ADMIN && movement.requestedBy !== userId) {
      throw new ForbiddenException(
        'Você só pode editar solicitações pendentes feitas por você.',
      );
    }

    if (
      (movement.type === UniformMovementType.ADJUSTMENT ||
        movement.type === UniformMovementType.DISCARD) &&
      !dto.notes?.trim()
    ) {
      throw new BadRequestException(
        'A justificativa não pode ficar vazia em ajustes ou descartes.',
      );
    }

    const changed = await this.prisma.uniformStockMovement.updateMany({
      where: {
        id,
        status: UniformMovementStatus.PENDING,
        purchaseBatchId: null,
        ...(userRole === UserRole.ADMIN ? {} : { requestedBy: userId }),
      },
      data: {
        notes: dto.notes?.trim(),
      },
    });

    if (changed.count !== 1) {
      throw new ConflictException(
        'A movimentação deixou de estar pendente. Consulte novamente.',
      );
    }

    return this.findOne(id);
  }

  async approve(id: string, userId: string) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Reserva o status dentro da transação: uma mesma solicitação
          // não pode ser aprovada duas vezes.
          const changed = await tx.uniformStockMovement.updateMany({
            where: {
              id,
              status: UniformMovementStatus.PENDING,
              purchaseBatchId: null,
            },
            data: {
              status: UniformMovementStatus.APPROVED,
              approvedBy: userId,
              approvedAt: new Date(),
            },
          });

          if (changed.count !== 1) {
            const existing = await tx.uniformStockMovement.findUnique({
              where: { id },
            });

            if (!existing) {
              throw new NotFoundException('Movimentação não encontrada.');
            }

            if (existing.purchaseBatchId !== null) {
              throw new BadRequestException(
                'Este item pertence a uma compra múltipla. Aprove ou rejeite a solicitação completa.',
              );
            }

            throw new BadRequestException(
              'Esta movimentação já foi aprovada ou rejeitada.',
            );
          }

          const movement = await tx.uniformStockMovement.findUniqueOrThrow({
            where: { id },
          });

          if (
            movement.type !== UniformMovementType.PURCHASE &&
            movement.type !== UniformMovementType.ADJUSTMENT &&
            movement.type !== UniformMovementType.DISCARD
          ) {
            throw new BadRequestException(
              'A aprovação manual está disponível somente para compras, ajustes e descartes.',
            );
          }

          if (movement.quantity <= 0) {
            throw new BadRequestException(
              'A quantidade da movimentação deve ser positiva.',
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
            throw new NotFoundException('Produto e tamanho não encontrados.');
          }

          if (!variant.active || !variant.product.active || !variant.size.active) {
            throw new BadRequestException('O produto ou tamanho está inativo.');
          }

          if (movement.type === UniformMovementType.ADJUSTMENT) {
            if (
              movement.adjustmentDirection !== UniformAdjustmentDirection.INCREASE &&
              movement.adjustmentDirection !== UniformAdjustmentDirection.DECREASE
            ) {
              throw new BadRequestException(
                'O ajuste não possui direção válida (INCREASE ou DECREASE).',
              );
            }

            if (!movement.notes?.trim()) {
              throw new BadRequestException(
                'O ajuste não possui justificativa válida.',
              );
            }

            if (
              movement.employeeId !== null ||
              movement.unitCost !== null ||
              movement.deliveryReason !== null ||
              movement.returnCondition !== null ||
              movement.sourceDeliveryId !== null
            ) {
              throw new BadRequestException(
                'O ajuste contém campos incompatíveis com movimentações de estoque.',
              );
            }

            const isIncrease =
              movement.adjustmentDirection === UniformAdjustmentDirection.INCREASE;
            const stockField: 'stockNew' | 'stockUsed' =
              movement.condition === UniformCondition.NEW ? 'stockNew' : 'stockUsed';

            if (!isIncrease && variant[stockField] < movement.quantity) {
              throw new BadRequestException(
                'Estoque insuficiente para aprovar a saída solicitada.',
              );
            }

            // O custo médio só é recalculado em compras.
            // Ajustes usam o custo médio vigente para preservar o histórico.
            const updated = await tx.uniformVariant.updateMany({
              where: {
                id: movement.variantId,
                stockNew: variant.stockNew,
                stockUsed: variant.stockUsed,
                averageCost: variant.averageCost,
              },
              data: {
                [stockField]: isIncrease
                  ? { increment: movement.quantity }
                  : { decrement: movement.quantity },
              },
            });

            if (updated.count !== 1) {
              throw new ConflictException(
                'O estoque mudou durante a aprovação. Consulte o saldo e tente novamente.',
              );
            }

            await tx.uniformStockMovement.update({
              where: { id },
              data: { unitCost: variant.averageCost },
            });
          } else if (movement.type === UniformMovementType.DISCARD) {
            if (movement.condition !== UniformCondition.USED) {
              throw new BadRequestException(
                'O descarte avulso deve utilizar a condição USED.',
              );
            }

            if (!movement.notes?.trim()) {
              throw new BadRequestException(
                'O descarte não possui justificativa válida.',
              );
            }

            if (
              movement.employeeId !== null ||
              movement.unitCost !== null ||
              movement.deliveryReason !== null ||
              movement.returnCondition !== null ||
              movement.sourceDeliveryId !== null ||
              movement.adjustmentDirection !== null
            ) {
              throw new BadRequestException(
                'O descarte possui campos incompatíveis com a movimentação.',
              );
            }

            if (variant.stockUsed < movement.quantity) {
              throw new BadRequestException(
                'Estoque de usados insuficiente para aprovar o descarte.',
              );
            }

            // A baixa de usados e a entrada em descartados são atômicas.
            // O custo médio não muda: registramos o custo vigente no histórico.
            const updated = await tx.uniformVariant.updateMany({
              where: {
                id: movement.variantId,
                stockNew: variant.stockNew,
                stockUsed: variant.stockUsed,
                stockDiscarded: variant.stockDiscarded,
                averageCost: variant.averageCost,
              },
              data: {
                stockUsed: { decrement: movement.quantity },
                stockDiscarded: { increment: movement.quantity },
              },
            });

            if (updated.count !== 1) {
              throw new ConflictException(
                'O estoque mudou durante a aprovação do descarte. Consulte o saldo e tente novamente.',
              );
            }

            await tx.uniformStockMovement.update({
              where: { id },
              data: { unitCost: variant.averageCost },
            });
          } else {
            // Mantém a regra de compras já existente: entrada de novos
            // uniformes e atualização do custo médio ponderado.
            if (movement.condition !== UniformCondition.NEW) {
              throw new BadRequestException('Compras devem possuir condição NEW.');
            }

            if (movement.unitCost === null) {
              throw new BadRequestException('A compra não possui custo unitário.');
            }

            const currentQuantity = variant.stockNew + variant.stockUsed;
            const incomingQuantity = movement.quantity;
            const finalQuantity = currentQuantity + incomingQuantity;

            const currentValue = new Prisma.Decimal(variant.averageCost).mul(
              currentQuantity,
            );
            const incomingValue = new Prisma.Decimal(movement.unitCost).mul(
              incomingQuantity,
            );
            const newAverageCost = currentValue
              .add(incomingValue)
              .div(finalQuantity)
              .toDecimalPlaces(2);

            const updated = await tx.uniformVariant.updateMany({
              where: {
                id: movement.variantId,
                stockNew: variant.stockNew,
                stockUsed: variant.stockUsed,
                averageCost: variant.averageCost,
              },
              data: {
                stockNew: { increment: incomingQuantity },
                averageCost: newAverageCost,
              },
            });

            if (updated.count !== 1) {
              throw new ConflictException(
                'O estoque mudou durante a aprovação da compra. Tente novamente.',
              );
            }
          }

          // Se qualquer validação falhar, a transação desfaz tanto o
          // status APPROVED quanto qualquer alteração de estoque.
          return tx.uniformStockMovement.findUniqueOrThrow({
            where: { id },
            include: this.includeRelations,
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5000,
          timeout: 10000,
        },
      );
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'Outra movimentação alterou o estoque durante a aprovação. Consulte o saldo e tente novamente.',
        );
      }

      throw error;
    }
  }

  async reject(id: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.uniformStockMovement.updateMany({
        where: {
          id,
          status: UniformMovementStatus.PENDING,
          purchaseBatchId: null,
        },
        data: {
          status: UniformMovementStatus.REJECTED,
          approvedBy: userId,
          rejectedAt: new Date(),
        },
      });

      if (changed.count !== 1) {
        const existing = await tx.uniformStockMovement.findUnique({
          where: { id },
        });

        if (!existing) {
          throw new NotFoundException('Movimentação não encontrada.');
        }

        if (existing.purchaseBatchId !== null) {
          throw new BadRequestException(
            'Este item pertence a uma compra múltipla. Aprove ou rejeite a solicitação completa.',
          );
        }

        throw new BadRequestException(
          'Esta movimentação já foi aprovada ou rejeitada.',
        );
      }

      return tx.uniformStockMovement.findUniqueOrThrow({
        where: { id },
        include: this.includeRelations,
      });
    });
  }

  async remove(id: string) {
    await this.findOne(id);

    throw new BadRequestException(
      'Movimentações não podem ser excluídas. O histórico deve ser preservado.',
    );
  }
}

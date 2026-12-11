import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  UniformMovementStatus,
  UniformMovementType,
} from '../../generated/prisma/enums';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  private parseDate(value: string, field: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException(
        `${field} deve estar no formato YYYY-MM-DD.`,
      );
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException(`${field} inválida.`);
    }

    return date;
  }

  private async validateStore(storeId: string) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
    });

    if (!store) {
      throw new NotFoundException('Loja não encontrada.');
    }

    if (!store.active) {
      throw new BadRequestException(
        'Não é permitido vincular funcionários a lojas inativas.',
      );
    }
  }

  private async validateRegistration(registration: string, currentId?: string) {
    const existing = await this.prisma.employee.findUnique({
      where: { registration },
    });

    if (existing && existing.id !== currentId) {
      throw new ConflictException(
        'Já existe um funcionário com essa matrícula.',
      );
    }
  }

  async create(dto: CreateEmployeeDto) {
    const registration = dto.registration.trim();
    const name = dto.name.trim();

    if (!registration || !name) {
      throw new BadRequestException('Matrícula e nome são obrigatórios.');
    }

    await this.validateRegistration(registration);
    await this.validateStore(dto.storeId);

    return this.prisma.employee.create({
      data: {
        registration,
        name,
        hireDate: this.parseDate(dto.hireDate, 'Data de admissão'),
        storeId: dto.storeId,
      },
      include: { store: true },
    });
  }

  async findAll() {
    return this.prisma.employee.findMany({
      include: { store: true },
      orderBy: { name: 'asc' },
    });
  }

  async findUniformsByRegistration(registration: string) {
    const normalizedRegistration = registration.trim();

    if (!normalizedRegistration) {
      throw new BadRequestException('Informe a matrícula.');
    }

    const employee = await this.prisma.employee.findUnique({
      where: { registration: normalizedRegistration },
      include: { store: true },
    });

    if (!employee) {
      throw new NotFoundException('Funcionário não encontrado.');
    }

    const deliveries = await this.prisma.uniformStockMovement.findMany({
      where: {
        employeeId: employee.id,
        type: UniformMovementType.DELIVERY,
        status: UniformMovementStatus.APPROVED,
      },
      include: {
        variant: {
          include: {
            product: true,
            size: true,
          },
        },
        returns: {
          where: {
            type: UniformMovementType.RETURN,
            status: UniformMovementStatus.APPROVED,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const uniforms = deliveries.map((delivery) => {
      const returnedQuantity = delivery.returns.reduce(
        (total, movement) => total + movement.quantity,
        0,
      );

      return {
        deliveryId: delivery.id,
        deliveryDate: delivery.createdAt,
        deliveryReason: delivery.deliveryReason,
        condition: delivery.condition,
        product: {
          id: delivery.variant.product.id,
          code: delivery.variant.product.code,
          name: delivery.variant.product.name,
          description: delivery.variant.product.description,
        },
        variantId: delivery.variantId,
        size: delivery.variant.size.name,
        deliveredQuantity: delivery.quantity,
        returnedQuantity,
        pendingQuantity: delivery.quantity - returnedQuantity,
        returns: delivery.returns.map((movement) => ({
          id: movement.id,
          date: movement.createdAt,
          quantity: movement.quantity,
          condition: movement.returnCondition,
          notes: movement.notes,
        })),
      };
    });

    return {
      employee: {
        id: employee.id,
        registration: employee.registration,
        name: employee.name,
        active: employee.active,
        dismissalDate: employee.dismissalDate,
        store: employee.store,
      },
      summary: {
        totalDeliveries: uniforms.length,
        totalDelivered: uniforms.reduce(
          (total, item) => total + item.deliveredQuantity,
          0,
        ),
        totalReturned: uniforms.reduce(
          (total, item) => total + item.returnedQuantity,
          0,
        ),
        totalPending: uniforms.reduce(
          (total, item) => total + item.pendingQuantity,
          0,
        ),
      },
      uniforms,
    };
  }

  async findOne(id: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id },
      include: { store: true },
    });

    if (!employee) {
      throw new NotFoundException('Funcionário não encontrado.');
    }

    return employee;
  }

  async update(id: string, dto: UpdateEmployeeDto, performedById?: string) {
    const employee = await this.findOne(id);

    const data: {
      registration?: string;
      name?: string;
      hireDate?: Date;
      storeId?: string;
      dismissalDate?: Date;
    } = {};

    if (dto.registration !== undefined) {
      const registration = dto.registration.trim();

      if (!registration) {
        throw new BadRequestException('A matrícula não pode ficar vazia.');
      }

      await this.validateRegistration(registration, id);
      data.registration = registration;
    }

    if (dto.name !== undefined) {
      const name = dto.name.trim();

      if (!name) {
        throw new BadRequestException('O nome não pode ficar vazio.');
      }

      data.name = name;
    }

    if (dto.hireDate !== undefined) {
      data.hireDate = this.parseDate(dto.hireDate, 'Data de admissão');
    }

    if (dto.storeId !== undefined) {
      if (!employee.active) {
        throw new BadRequestException(
          'Não é permitido transferir funcionário inativo.',
        );
      }

      await this.validateStore(dto.storeId);
      data.storeId = dto.storeId;
    }

    if (dto.dismissalDate !== undefined) {
      if (employee.active) {
        throw new BadRequestException('Utilize a operação de desligamento.');
      }

      data.dismissalDate = this.parseDate(
        dto.dismissalDate,
        'Data de desligamento',
      );
    }

    const hireDate = data.hireDate ?? employee.hireDate;
    const dismissalDate = data.dismissalDate ?? employee.dismissalDate;

    if (dismissalDate && dismissalDate < hireDate) {
      throw new BadRequestException(
        'A data de desligamento não pode ser anterior à admissão.',
      );
    }

    // Edicoes sem transferencia mantem o mesmo comportamento anterior.
    if (data.storeId === undefined || data.storeId === employee.storeId) {
      return this.prisma.employee.update({
        where: { id },
        data,
        include: { store: true },
      });
    }

    if (!performedById) {
      throw new BadRequestException(
        'Nao foi possivel identificar o usuario responsavel pela transferencia.',
      );
    }

    // A loja atual e o registro do historico sao gravados juntos.
    // A releitura dentro da transacao impede registrar uma origem desatualizada.
    return this.prisma.$transaction(
      async (tx) => {
        const current = await tx.employee.findUnique({
          where: { id },
          include: { store: true },
        });

        if (!current) {
          throw new NotFoundException('Funcionario nao encontrado.');
        }

        if (!current.active) {
          throw new BadRequestException(
            'Nao e permitido transferir funcionario inativo.',
          );
        }

        const destination = await tx.store.findUnique({
          where: { id: data.storeId! },
        });

        if (!destination) {
          throw new NotFoundException('Loja de destino nao encontrada.');
        }

        if (!destination.active) {
          throw new BadRequestException(
            'Nao e permitido transferir para uma loja inativa.',
          );
        }

        const responsible = await tx.user.findUnique({
          where: { id: performedById },
        });

        if (!responsible || !responsible.active) {
          throw new BadRequestException(
            'Usuario responsavel pela transferencia invalido ou inativo.',
          );
        }

        const updated = await tx.employee.update({
          where: { id },
          data,
          include: { store: true },
        });

        if (current.storeId !== destination.id) {
          await tx.employeeTransfer.create({
            data: {
              employeeId: id,
              fromStoreId: current.storeId,
              fromStoreNumber: current.store.number,
              fromStoreName: current.store.name,
              toStoreId: destination.id,
              toStoreNumber: destination.number,
              toStoreName: destination.name,
              performedById: responsible.id,
              performedByName: responsible.name,
            },
          });
        }

        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async findTransfers(id: string) {
    await this.findOne(id);

    return this.prisma.employeeTransfer.findMany({
      where: { employeeId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async remove(id: string, dismissalDate: string) {
    const employee = await this.findOne(id);

    if (!employee.active) {
      throw new BadRequestException('Funcionário já está inativo.');
    }

    const date = this.parseDate(dismissalDate, 'Data de desligamento');

    if (date < employee.hireDate) {
      throw new BadRequestException(
        'A data de desligamento não pode ser anterior à admissão.',
      );
    }

    return this.prisma.employee.update({
      where: { id },
      data: {
        active: false,
        dismissalDate: date,
      },
      include: { store: true },
    });
  }

  async activate(id: string) {
    await this.findOne(id);

    return this.prisma.employee.update({
      where: { id },
      data: {
        active: true,
        dismissalDate: null,
      },
      include: { store: true },
    });
  }

  async findUniformPendencies(filters: {
    storeId?: string;
    active?: boolean;
  }) {
    const storeId = filters.storeId?.trim();

    if (filters.storeId !== undefined && !storeId) {
      throw new BadRequestException('Informe um storeId valido.');
    }

    if (
      storeId &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        storeId,
      )
    ) {
      throw new BadRequestException('O storeId deve ser um UUID valido.');
    }

    const deliveries = await this.prisma.uniformStockMovement.findMany({
      where: {
        type: UniformMovementType.DELIVERY,
        status: UniformMovementStatus.APPROVED,
        employee: {
          is: {
            ...(storeId ? { storeId } : {}),
            ...(filters.active !== undefined
              ? { active: filters.active }
              : {}),
          },
        },
      },
      include: {
        employee: {
          include: {
            store: true,
          },
        },
        variant: {
          include: {
            product: true,
            size: true,
          },
        },
        returns: {
          where: {
            type: UniformMovementType.RETURN,
            status: UniformMovementStatus.APPROVED,
          },
          select: {
            quantity: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    const pendencies = deliveries.flatMap((delivery) => {
      if (!delivery.employee) {
        return [];
      }

      const returnedQuantity = delivery.returns.reduce(
        (total, movement) => total + movement.quantity,
        0,
      );

      const pendingQuantity = delivery.quantity - returnedQuantity;

      if (pendingQuantity <= 0) {
        return [];
      }

      return [
        {
          employeeId: delivery.employee.id,
          registration: delivery.employee.registration,
          employeeName: delivery.employee.name,
          active: delivery.employee.active,
          dismissalDate: delivery.employee.dismissalDate,
          store: {
            id: delivery.employee.store.id,
            number: delivery.employee.store.number,
            name: delivery.employee.store.name,
          },
          deliveryId: delivery.id,
          deliveryDate: delivery.createdAt,
          deliveryReason: delivery.deliveryReason,
          condition: delivery.condition,
          variantId: delivery.variantId,
          product: {
            code: delivery.variant.product.code,
            name: delivery.variant.product.name,
            description: delivery.variant.product.description,
          },
          size: delivery.variant.size.name,
          deliveredQuantity: delivery.quantity,
          returnedQuantity,
          pendingQuantity,
        },
      ];
    });

    const employeeIds = new Set(
      pendencies.map((item) => item.employeeId),
    );

    return {
      filters: {
        storeId: storeId ?? null,
        active: filters.active ?? null,
      },
      summary: {
        totalEmployees: employeeIds.size,
        totalDeliveries: pendencies.length,
        totalPending: pendencies.reduce(
          (total, item) => total + item.pendingQuantity,
          0,
        ),
      },
      pendencies,
    };
  }

}

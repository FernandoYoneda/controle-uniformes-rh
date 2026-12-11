import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EmployeesService } from './employees.service';

describe('EmployeesService - historico de transferencias', () => {
  const employeeId = '11111111-1111-4111-8111-111111111111';
  const originId = '22222222-2222-4222-8222-222222222222';
  const destinationId = '33333333-3333-4333-8333-333333333333';
  const userId = '44444444-4444-4444-8444-444444444444';

  const origin = {
    id: originId,
    number: '001',
    name: 'Loja Shopping Iguatemi',
    active: true,
  };
  const destination = {
    id: destinationId,
    number: '002',
    name: 'Loja Centro',
    active: true,
  };
  const employee = {
    id: employeeId,
    registration: 'MAT001',
    name: 'Colaborador Teste',
    hireDate: new Date('2026-01-10T00:00:00.000Z'),
    dismissalDate: null,
    active: true,
    storeId: originId,
    store: origin,
  };
  const responsible = {
    id: userId,
    name: 'Usuario RH',
    active: true,
  };

  let service: EmployeesService;
  let prisma: {
    employee: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    store: { findUnique: jest.Mock };
    user: { findUnique: jest.Mock };
    employeeTransfer: {
      create: jest.Mock;
      findMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(() => {
    prisma = {
      employee: {
        findUnique: jest.fn().mockResolvedValue({ ...employee }),
        update: jest.fn().mockImplementation(async ({ data }) => ({
          ...employee,
          ...data,
          store: data.storeId === destinationId ? destination : origin,
        })),
      },
      store: {
        findUnique: jest.fn().mockImplementation(async ({ where }) => {
          if (where.id === originId) return origin;
          if (where.id === destinationId) return destination;
          return null;
        }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue(responsible),
      },
      employeeTransfer: {
        create: jest.fn().mockResolvedValue({ id: 'transfer-1' }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
    service = new EmployeesService(prisma as unknown as PrismaService);
  });

  it('atualiza a loja e cria um registro com origem, destino e responsavel na mesma transacao', async () => {
    const result = await service.update(
      employeeId,
      { storeId: destinationId },
      userId,
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: 'Serializable' },
    );
    expect(prisma.employee.update).toHaveBeenCalledWith({
      where: { id: employeeId },
      data: { storeId: destinationId },
      include: { store: true },
    });
    expect(prisma.employeeTransfer.create).toHaveBeenCalledWith({
      data: {
        employeeId,
        fromStoreId: originId,
        fromStoreNumber: origin.number,
        fromStoreName: origin.name,
        toStoreId: destinationId,
        toStoreNumber: destination.number,
        toStoreName: destination.name,
        performedById: userId,
        performedByName: responsible.name,
      },
    });
    expect(result.storeId).toBe(destinationId);
  });

  it('nao cria historico quando a loja e a mesma', async () => {
    await service.update(employeeId, { storeId: originId });
    expect(prisma.employee.update).toHaveBeenCalledTimes(1);
    expect(prisma.employeeTransfer.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('permite editar outros dados sem criar transferencia', async () => {
    await service.update(employeeId, { name: 'Novo Nome' });
    expect(prisma.employee.update).toHaveBeenCalledWith({
      where: { id: employeeId },
      data: { name: 'Novo Nome' },
      include: { store: true },
    });
    expect(prisma.employeeTransfer.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('impede transferencia sem usuario autenticado', async () => {
    await expect(
      service.update(employeeId, { storeId: destinationId }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.employee.update).not.toHaveBeenCalled();
    expect(prisma.employeeTransfer.create).not.toHaveBeenCalled();
  });

  it('impede transferencia de colaborador inativo', async () => {
    prisma.employee.findUnique.mockResolvedValue({
      ...employee,
      active: false,
    });
    await expect(
      service.update(employeeId, { storeId: destinationId }, userId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('impede transferencia para loja de destino inativa', async () => {
    prisma.store.findUnique.mockImplementation(async ({ where }) =>
      where.id === destinationId ? { ...destination, active: false } : origin,
    );
    await expect(
      service.update(employeeId, { storeId: destinationId }, userId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.employeeTransfer.create).not.toHaveBeenCalled();
  });

  it('impede transferencia quando o usuario responsavel esta inativo', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...responsible, active: false });
    await expect(
      service.update(employeeId, { storeId: destinationId }, userId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.employee.update).not.toHaveBeenCalled();
    expect(prisma.employeeTransfer.create).not.toHaveBeenCalled();
  });

  it('revalida o colaborador dentro da transacao', async () => {
    prisma.employee.findUnique
      .mockResolvedValueOnce({ ...employee })
      .mockResolvedValueOnce(null);
    await expect(
      service.update(employeeId, { storeId: destinationId }, userId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.employee.update).not.toHaveBeenCalled();
    expect(prisma.employeeTransfer.create).not.toHaveBeenCalled();
  });

  it('propaga falha na gravacao do historico para que a transacao real seja revertida', async () => {
    prisma.employeeTransfer.create.mockRejectedValue(
      new Error('Falha simulada no historico'),
    );
    await expect(
      service.update(employeeId, { storeId: destinationId }, userId),
    ).rejects.toThrow('Falha simulada no historico');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    // Este mock nao simula rollback real do PostgreSQL.
  });

  it('consulta o historico do colaborador em ordem cronologica decrescente', async () => {
    const transfers = [{ id: 'transfer-2' }, { id: 'transfer-1' }];
    prisma.employeeTransfer.findMany.mockResolvedValue(transfers);

    await expect(service.findTransfers(employeeId)).resolves.toEqual(transfers);
    expect(prisma.employeeTransfer.findMany).toHaveBeenCalledWith({
      where: { employeeId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  });

  it('nao consulta historico de colaborador inexistente', async () => {
    prisma.employee.findUnique.mockResolvedValue(null);
    await expect(service.findTransfers(employeeId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.employeeTransfer.findMany).not.toHaveBeenCalled();
  });
});

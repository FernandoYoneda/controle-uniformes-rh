import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UserRole } from '../../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

jest.mock('bcrypt', () => ({ hash: jest.fn() }));

describe('UsersService - gerenciamento administrativo sem banco de dados', () => {
  let service: UsersService;

  const admin = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Administrador',
    email: 'admin@casabella.com.br',
    role: UserRole.ADMIN,
    active: true,
  };
  const other = {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Colaborador RH',
    email: 'rh@casabella.com.br',
    role: UserRole.RH,
    active: true,
  };

  const userMock = {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  };
  const prismaMock = {
    user: userMock,
    $transaction: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new UsersService(prismaMock as unknown as PrismaService);
    prismaMock.$transaction.mockImplementation(
      (callback: (tx: typeof prismaMock) => unknown) => callback(prismaMock),
    );
    userMock.findUnique.mockResolvedValue(other);
    userMock.count.mockResolvedValue(2);
    userMock.update.mockResolvedValue(other);
    userMock.create.mockResolvedValue(other);
    userMock.updateMany.mockResolvedValue({ count: 1 });
    (bcrypt.hash as jest.Mock).mockResolvedValue('hash-simulado');
  });

  it('lista usuarios sem selecionar o hash das senhas', async () => {
    userMock.findMany.mockResolvedValue([admin, other]);
    const result = await service.findAll();
    expect(result).toHaveLength(2);
    const args = userMock.findMany.mock.calls[0][0] as {
      select: Record<string, boolean>;
    };
    expect(args.select.passwordHash).toBeUndefined();
    expect(args.select.email).toBe(true);
  });

  it('rejeita consulta a usuario inexistente', async () => {
    userMock.findUnique.mockResolvedValue(null);
    await expect(service.findOne(other.id)).rejects.toThrow(NotFoundException);
  });

  it('cadastra usuario normalizando nome e e-mail e gerando hash', async () => {
    await service.create({
      name: '  Colaborador RH  ',
      email: '  RH@CASABELLA.COM.BR ',
      password: 'senhaSegura123',
      role: UserRole.RH,
    });
    expect(bcrypt.hash).toHaveBeenCalledWith('senhaSegura123', 12);
    expect(userMock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'Colaborador RH',
          email: 'rh@casabella.com.br',
          role: UserRole.RH,
          passwordHash: 'hash-simulado',
          active: true,
        },
      }),
    );
  });

  it('rejeita senha fraca antes de criar usuario', async () => {
    await expect(
      service.create({
        name: 'Colaborador RH',
        email: 'rh@casabella.com.br',
        password: '123',
        role: UserRole.RH,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(userMock.create).not.toHaveBeenCalled();
  });

  it('rejeita perfil invalido antes de criar usuario', async () => {
    await expect(
      service.create({
        name: 'Colaborador RH',
        email: 'rh@casabella.com.br',
        password: 'senhaSegura123',
        role: 'QUALQUER' as UserRole,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(userMock.create).not.toHaveBeenCalled();
  });

  it('impede administrador de remover o proprio perfil ADMIN', async () => {
    userMock.findUnique.mockResolvedValue(admin);
    await expect(
      service.update(admin.id, { role: UserRole.RH }, admin.id),
    ).rejects.toThrow(ForbiddenException);
    expect(userMock.update).not.toHaveBeenCalled();
  });

  it('impede remocao do perfil do ultimo administrador ativo', async () => {
    userMock.findUnique.mockResolvedValue(admin);
    userMock.count.mockResolvedValue(1);
    await expect(
      service.update(admin.id, { role: UserRole.RH }, other.id),
    ).rejects.toThrow(BadRequestException);
    expect(userMock.update).not.toHaveBeenCalled();
  });

  it('permite alterar perfil quando ha mais de um administrador ativo', async () => {
    userMock.findUnique.mockResolvedValue(admin);
    userMock.count.mockResolvedValue(2);
    await service.update(admin.id, { role: UserRole.RH }, other.id);
    expect(userMock.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: admin.id },
        data: { role: UserRole.RH },
      }),
    );
  });

  it('impede administrador de desativar a propria conta', async () => {
    userMock.findUnique.mockResolvedValue(admin);
    await expect(service.setActive(admin.id, false, admin.id)).rejects.toThrow(
      ForbiddenException,
    );
    expect(userMock.update).not.toHaveBeenCalled();
  });

  it('impede desativar o ultimo administrador ativo', async () => {
    userMock.findUnique.mockResolvedValue(admin);
    userMock.count.mockResolvedValue(1);
    await expect(service.setActive(admin.id, false, other.id)).rejects.toThrow(
      BadRequestException,
    );
    expect(userMock.update).not.toHaveBeenCalled();
  });

  it('permite desativar uma conta RH', async () => {
    await service.setActive(other.id, false, admin.id);
    expect(userMock.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: other.id },
        data: { active: false },
      }),
    );
  });

  it('redefine senha somente com hash e sem devolve-la na resposta', async () => {
    const result = await service.resetPassword(other.id, 'novaSenha123');
    expect(bcrypt.hash).toHaveBeenCalledWith('novaSenha123', 12);
    expect(userMock.updateMany).toHaveBeenCalledWith({
      where: { id: other.id },
      data: { passwordHash: 'hash-simulado' },
    });
    expect(JSON.stringify(result)).not.toContain('novaSenha123');
    expect(JSON.stringify(result)).not.toContain('hash-simulado');
  });

  it('rejeita redefinir senha de usuario inexistente', async () => {
    userMock.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.resetPassword(other.id, 'novaSenha123')).rejects.toThrow(
      NotFoundException,
    );
  });
});

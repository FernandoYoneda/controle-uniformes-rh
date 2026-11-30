import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma, UserRole } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface UpdateUserInput {
  name?: string;
  email?: string;
  role?: UserRole;
}

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  active: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeEmail(email: string): string {
    if (typeof email !== 'string') {
      throw new BadRequestException('E-mail obrigatorio.');
    }
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 254) {
      throw new BadRequestException('E-mail invalido.');
    }
    return normalized;
  }

  private normalizeName(name: string): string {
    if (typeof name !== 'string') {
      throw new BadRequestException('Nome obrigatorio.');
    }
    const normalized = name.trim();
    if (normalized.length < 2 || normalized.length > 150) {
      throw new BadRequestException('Nome deve conter entre 2 e 150 caracteres.');
    }
    return normalized;
  }

  private validateRole(role: UserRole): UserRole {
    if (role !== UserRole.ADMIN && role !== UserRole.RH) {
      throw new BadRequestException('Perfil invalido.');
    }
    return role;
  }

  private validatePassword(password: string): void {
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
      throw new BadRequestException('Senha deve conter entre 8 e 72 caracteres.');
    }
  }

  private handlePrismaError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('Ja existe um usuario com este e-mail.');
    }
    throw error;
  }

  async findAll() {
    return this.prisma.user.findMany({
      select: publicUserSelect,
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
    if (!user) {
      throw new NotFoundException('Usuario nao encontrado.');
    }
    return user;
  }

  async create(input: CreateUserInput) {
    const name = this.normalizeName(input.name);
    const email = this.normalizeEmail(input.email);
    const role = this.validateRole(input.role);
    this.validatePassword(input.password);
    const passwordHash = await bcrypt.hash(input.password, 12);

    try {
      return await this.prisma.user.create({
        data: { name, email, role, passwordHash, active: true },
        select: publicUserSelect,
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async update(id: string, input: UpdateUserInput, actorId: string) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new BadRequestException('Dados invalidos.');
    }
    const data: Prisma.UserUpdateInput = {};
    if (input.name !== undefined) data.name = this.normalizeName(input.name);
    if (input.email !== undefined) data.email = this.normalizeEmail(input.email);
    if (input.role !== undefined) data.role = this.validateRole(input.role);
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Nenhuma alteracao informada.');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.user.findUnique({ where: { id } });
        if (!current) throw new NotFoundException('Usuario nao encontrado.');

        if (id === actorId && data.role !== undefined && data.role !== UserRole.ADMIN) {
          throw new ForbiddenException('Nao e permitido remover seu proprio acesso administrativo.');
        }

        if (current.active && current.role === UserRole.ADMIN && data.role === UserRole.RH) {
          const activeAdmins = await tx.user.count({
            where: { role: UserRole.ADMIN, active: true },
          });
          if (activeAdmins <= 1) {
            throw new BadRequestException('O ultimo administrador ativo nao pode perder seu perfil.');
          }
        }

        return tx.user.update({ where: { id }, data, select: publicUserSelect });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async resetPassword(id: string, password: string) {
    this.validatePassword(password);
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await this.prisma.user.updateMany({
      where: { id },
      data: { passwordHash },
    });
    if (result.count === 0) throw new NotFoundException('Usuario nao encontrado.');
    return { message: 'Senha redefinida com sucesso.' };
  }

  async setActive(id: string, active: boolean, actorId: string) {
    if (typeof active !== 'boolean') {
      throw new BadRequestException('O campo active deve ser booleano.');
    }
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Usuario nao encontrado.');
      if (id === actorId && !active) {
        throw new ForbiddenException('Nao e permitido desativar sua propria conta.');
      }
      if (!active && current.active && current.role === UserRole.ADMIN) {
        const activeAdmins = await tx.user.count({
          where: { role: UserRole.ADMIN, active: true },
        });
        if (activeAdmins <= 1) {
          throw new BadRequestException('O ultimo administrador ativo nao pode ser desativado.');
        }
      }
      return tx.user.update({
        where: { id },
        data: { active },
        select: publicUserSelect,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}

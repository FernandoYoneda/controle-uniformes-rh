import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

import { UserRole } from '../../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));

jest.mock('bcrypt', () => ({
  compare: jest.fn(),
}));

describe('AuthService - autenticacao e seguranca', () => {
  let service: AuthService;

  const prismaMock = {
    user: {
      findUnique: jest.fn(),
    },
  };

  const jwtMock = {
    signAsync: jest.fn(),
  };

  const user = {
    id: 'usuario-1',
    name: 'Usuario de Teste',
    email: 'teste@casabella.com.br',
    role: UserRole.RH,
    active: true,
    passwordHash: 'hash-simulado',
  };

  beforeEach(() => {
    jest.clearAllMocks();

    service = new AuthService(
      prismaMock as unknown as PrismaService,
      jwtMock as unknown as JwtService,
    );

    prismaMock.user.findUnique.mockResolvedValue(user);
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    jwtMock.signAsync.mockResolvedValue('token-simulado');
  });

  it('permite login com credenciais validas', async () => {
    const result = await service.login({
      email: ' TESTE@CASABELLA.COM.BR ',
      password: 'senha-de-teste',
    });

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'teste@casabella.com.br' },
    });

    expect(bcrypt.compare).toHaveBeenCalledWith(
      'senha-de-teste',
      'hash-simulado',
    );

    expect(jwtMock.signAsync).toHaveBeenCalledWith({
      sub: user.id,
      email: user.email,
      role: UserRole.RH,
    });

    expect(result.accessToken).toBe('token-simulado');
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('rejeita login de usuario inexistente', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    await expect(
      service.login({
        email: user.email,
        password: 'senha-de-teste',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(jwtMock.signAsync).not.toHaveBeenCalled();
  });

  it('rejeita login de usuario inativo', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      ...user,
      active: false,
    });

    await expect(
      service.login({
        email: user.email,
        password: 'senha-de-teste',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(jwtMock.signAsync).not.toHaveBeenCalled();
  });

  it('rejeita login com senha incorreta', async () => {
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);

    await expect(
      service.login({
        email: user.email,
        password: 'senha-incorreta',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(jwtMock.signAsync).not.toHaveBeenCalled();
  });

  it('permite validar usuario ativo', async () => {
    const result = await service.validateUser(user.id);

    expect(result).toEqual(user);

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { id: user.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
      },
    });
  });

  it('bloqueia usuario desativado durante validacao', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      ...user,
      active: false,
    });

    await expect(
      service.validateUser(user.id),
    ).rejects.toThrow(UnauthorizedException);
  });
});
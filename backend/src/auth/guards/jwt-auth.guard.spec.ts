import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import { AuthService } from '../auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));

describe('JwtAuthGuard - seguranca JWT', () => {
  let guard: JwtAuthGuard;

  const jwtMock = {
    verifyAsync: jest.fn(),
  };

  const authMock = {
    validateUser: jest.fn(),
  };

  const reflectorMock = {
    getAllAndOverride: jest.fn(),
  };

  const user = {
    id: 'usuario-1',
    name: 'Usuario de Teste',
    email: 'teste@casabella.com.br',
    role: 'RH',
    active: true,
  };

  const requestMock: {
    headers: { authorization?: string };
    user?: typeof user;
  } = {
    headers: {},
  };

  const contextMock = {
    getHandler: jest.fn(),
    getClass: jest.fn(),
    switchToHttp: jest.fn().mockReturnValue({
      getRequest: () => requestMock,
    }),
  } as unknown as ExecutionContext;

  beforeEach(() => {
    jest.clearAllMocks();

    requestMock.headers = {};
    delete requestMock.user;

    reflectorMock.getAllAndOverride.mockReturnValue(false);

    jwtMock.verifyAsync.mockResolvedValue({
      sub: user.id,
      email: user.email,
      role: user.role,
    });

    authMock.validateUser.mockResolvedValue(user);

    guard = new JwtAuthGuard(
      jwtMock as unknown as JwtService,
      authMock as unknown as AuthService,
      reflectorMock as unknown as Reflector,
    );
  });

  it('permite acesso a rota publica sem token', async () => {
    reflectorMock.getAllAndOverride.mockReturnValue(true);

    await expect(guard.canActivate(contextMock)).resolves.toBe(true);

    expect(jwtMock.verifyAsync).not.toHaveBeenCalled();
  });

  it('bloqueia requisicao sem token', async () => {
    await expect(
      guard.canActivate(contextMock),
    ).rejects.toThrow(UnauthorizedException);

    expect(jwtMock.verifyAsync).not.toHaveBeenCalled();
  });

  it('bloqueia token sem prefixo Bearer', async () => {
    requestMock.headers.authorization = 'Basic token-simulado';

    await expect(
      guard.canActivate(contextMock),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('bloqueia token invalido ou expirado', async () => {
    requestMock.headers.authorization = 'Bearer token-invalido';
    jwtMock.verifyAsync.mockRejectedValue(new Error('jwt expired'));

    await expect(
      guard.canActivate(contextMock),
    ).rejects.toThrow(UnauthorizedException);

    expect(authMock.validateUser).not.toHaveBeenCalled();
  });

  it('bloqueia token sem identificador do usuario', async () => {
    requestMock.headers.authorization = 'Bearer token-simulado';

    jwtMock.verifyAsync.mockResolvedValue({
      email: user.email,
      role: user.role,
    });

    await expect(
      guard.canActivate(contextMock),
    ).rejects.toThrow(UnauthorizedException);

    expect(authMock.validateUser).not.toHaveBeenCalled();
  });

  it('bloqueia usuario desativado', async () => {
    requestMock.headers.authorization = 'Bearer token-simulado';

    authMock.validateUser.mockRejectedValue(
      new UnauthorizedException('Usuario inativo'),
    );

    await expect(
      guard.canActivate(contextMock),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('permite token valido e vincula usuario a requisicao', async () => {
    requestMock.headers.authorization = 'Bearer token-valido';

    await expect(guard.canActivate(contextMock)).resolves.toBe(true);

    expect(jwtMock.verifyAsync).toHaveBeenCalledWith('token-valido');
    expect(authMock.validateUser).toHaveBeenCalledWith(user.id);
    expect(requestMock.user).toEqual(user);
  });

  it('bloqueia o mesmo token apos desativacao do usuario', async () => {
    requestMock.headers.authorization = 'Bearer token-valido';

    await expect(guard.canActivate(contextMock)).resolves.toBe(true);

    expect(requestMock.user).toEqual(user);

    // Simula uma nova requisicao com o mesmo JWT.
    delete requestMock.user;

    // A conta foi desativada entre as duas requisicoes.
    authMock.validateUser.mockRejectedValue(
      new UnauthorizedException('Usuario inativo'),
    );

    await expect(
      guard.canActivate(contextMock),
    ).rejects.toThrow(UnauthorizedException);

    expect(jwtMock.verifyAsync).toHaveBeenCalledTimes(2);
    expect(jwtMock.verifyAsync).toHaveBeenNthCalledWith(1, 'token-valido');
    expect(jwtMock.verifyAsync).toHaveBeenNthCalledWith(2, 'token-valido');
    expect(authMock.validateUser).toHaveBeenCalledTimes(2);
    expect(requestMock.user).toBeUndefined();
  });
});

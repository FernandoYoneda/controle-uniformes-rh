import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { UserRole } from '../../../generated/prisma/enums';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RolesGuard } from './roles.guard';

describe('RolesGuard - permissoes ADMIN e RH', () => {
  let guard: RolesGuard;

  const reflectorMock = {
    getAllAndOverride: jest.fn(),
  };

  const requestMock: {
    user?: {
      id: string;
      email: string;
      role: UserRole;
      active: boolean;
    };
  } = {};

  const handlerMock = jest.fn();
  const classMock = jest.fn();

  const contextMock = {
    getHandler: () => handlerMock,
    getClass: () => classMock,
    switchToHttp: () => ({
      getRequest: () => requestMock,
    }),
  } as unknown as ExecutionContext;

  beforeEach(() => {
    jest.clearAllMocks();
    delete requestMock.user;

    reflectorMock.getAllAndOverride.mockReturnValue(undefined);

    guard = new RolesGuard(
      reflectorMock as unknown as Reflector,
    );
  });

  it('permite acesso quando nao ha restricao de perfil', () => {
    expect(guard.canActivate(contextMock)).toBe(true);
  });

  it('permite ADMIN em rota exclusiva de administrador', () => {
    reflectorMock.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);

    requestMock.user = {
      id: 'admin-1',
      email: 'admin@teste.com',
      role: UserRole.ADMIN,
      active: true,
    };

    expect(guard.canActivate(contextMock)).toBe(true);
  });

  it('bloqueia RH em rota exclusiva de administrador', () => {
    reflectorMock.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);

    requestMock.user = {
      id: 'rh-1',
      email: 'rh@teste.com',
      role: UserRole.RH,
      active: true,
    };

    expect(() => guard.canActivate(contextMock)).toThrow(
      ForbiddenException,
    );
  });

  it('permite RH em rota autorizada para ADMIN e RH', () => {
    reflectorMock.getAllAndOverride.mockReturnValue([
      UserRole.ADMIN,
      UserRole.RH,
    ]);

    requestMock.user = {
      id: 'rh-1',
      email: 'rh@teste.com',
      role: UserRole.RH,
      active: true,
    };

    expect(guard.canActivate(contextMock)).toBe(true);
  });

  it('bloqueia acesso sem usuario em rota restrita', () => {
    reflectorMock.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);

    expect(() => guard.canActivate(contextMock)).toThrow(
      ForbiddenException,
    );
  });

  it('consulta as permissoes pelo decorator Roles', () => {
    reflectorMock.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);

    requestMock.user = {
      id: 'admin-1',
      email: 'admin@teste.com',
      role: UserRole.ADMIN,
      active: true,
    };

    expect(guard.canActivate(contextMock)).toBe(true);

    expect(reflectorMock.getAllAndOverride).toHaveBeenCalledWith(
      ROLES_KEY,
      [handlerMock, classMock],
    );
  });
});
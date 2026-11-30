import 'server-only';

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { backendUrl, readJwtClaims } from '@/lib/auth-config';
import { dashboardSessionToken } from '@/lib/dashboard-server';
import { isSameOriginRequest } from '@/lib/same-origin';

type Method = 'GET' | 'POST' | 'PATCH';
type Action = 'password' | 'active';

const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
};

const uuidPattern =
  /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

const maxBody = 8192;

function error(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers },
  );
}

function mapStatus(status: number): number {
  return [400, 401, 403, 404, 409, 422, 429].includes(status)
    ? status
    : 502;
}

function isAllowedOrigin(request: NextRequest): boolean {
  if (!isSameOriginRequest(request)) return false;

  const fetchSite = request.headers.get('sec-fetch-site');

  return (
    !fetchSite ||
    fetchSite === 'same-origin' ||
    fetchSite === 'none'
  );
}

export async function usersRequest(
  request: NextRequest,
  method: Method,
  id?: string,
  action?: Action,
) {
  if (request.nextUrl.searchParams.size) {
    return error('Parametros inesperados na URL.', 400);
  }

  if (id && !uuidPattern.test(id)) {
    return error('Identificador invalido.', 400);
  }

  const allowed =
    (!id && !action && (method === 'GET' || method === 'POST')) ||
    (Boolean(id) && !action && (method === 'GET' || method === 'PATCH')) ||
    (Boolean(id) &&
      (action === 'password' || action === 'active') &&
      method === 'PATCH');

  if (!allowed) {
    return error('Operacao nao permitida.', 405);
  }

  if (method !== 'GET' && !isAllowedOrigin(request)) {
    return error('Origem nao autorizada.', 403);
  }

  const token = await dashboardSessionToken();

  if (!token) {
    return error('Sessao expirada. Entre novamente.', 401);
  }

  // Esta checagem local apenas evita chamadas desnecessarias.
  // A assinatura JWT e o perfil ADMIN sao validados pelo NestJS.
  const claims = readJwtClaims(token);

  if (claims?.role !== 'ADMIN') {
    return error('Acesso restrito ao administrador.', 403);
  }

  let serialized: string | undefined;

  if (method === 'POST' || method === 'PATCH') {
    const contentType =
      request.headers.get('content-type')?.toLowerCase() || '';

    if (!contentType.includes('application/json')) {
      return error('Envie os dados em JSON.', 415);
    }

    try {
      const text = await request.text();

      if (!text || text.length > maxBody) {
        return error('Dados ausentes ou excessivos.', 400);
      }

      const value: unknown = JSON.parse(text);

      if (
        !value ||
        Array.isArray(value) ||
        typeof value !== 'object'
      ) {
        return error('Dados invalidos.', 400);
      }

      serialized = JSON.stringify(value);
    } catch {
      return error('JSON invalido.', 400);
    }
  }

  const path = `/users${id ? `/${id}` : ''}${
    action ? `/${action}` : ''
  }`;

  try {
    const response = await fetch(`${backendUrl()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(serialized
          ? { 'Content-Type': 'application/json' }
          : {}),
      },
      ...(serialized ? { body: serialized } : {}),
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });

    if (response.status === 401) {
      return error('Sessao expirada. Entre novamente.', 401);
    }

    if (response.status === 403) {
      return error('Voce nao tem permissao para esta operacao.', 403);
    }

    const result: unknown = await response
      .json()
      .catch(() => null);

    if (!response.ok) {
      let message = 'A operacao nao pode ser concluida.';

      if (
        result &&
        typeof result === 'object' &&
        'message' in result
      ) {
        const candidate = result.message;

        if (
          typeof candidate === 'string' &&
          candidate.length <= 500
        ) {
          message = candidate;
        } else if (Array.isArray(candidate)) {
          message = candidate
            .filter(
              (entry): entry is string =>
                typeof entry === 'string',
            )
            .slice(0, 4)
            .join(' ');
        }
      }

      return error(message, mapStatus(response.status));
    }

    if (result === null || typeof result !== 'object') {
      return error('Resposta inesperada do servidor.', 502);
    }

    return NextResponse.json(result, { headers });
  } catch {
    return error(
      'Nao foi possivel consultar o NestJS. Verifique a conexao.',
      503,
    );
  }
}

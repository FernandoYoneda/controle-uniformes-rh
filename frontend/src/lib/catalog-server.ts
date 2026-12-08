import 'server-only';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { backendUrl } from '@/lib/auth-config';
import { dashboardSessionToken } from '@/lib/dashboard-server';
import { isSameOriginRequest } from '@/lib/same-origin';

const routes: Record<string, string> = {
  products: 'uniform-products',
  sizes: 'uniform-sizes',
  variants: 'uniform-variants',
  movements: 'uniform-stock-movements',
  'purchase-batches': 'uniform-stock-movements/purchase-batches',
};
const uuidPattern = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };
const maxBody = 8192;

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers });
}

function isSameOrigin(request: NextRequest) {
  // Utiliza o Host publico, nao request.nextUrl.origin, pois o Next.js pode
  // normalizar a URL interna para localhost ao acessar via 127.0.0.1.
  if (!isSameOriginRequest(request)) return false;
  const fetchSite = request.headers.get('sec-fetch-site');
  return !fetchSite || fetchSite === 'same-origin' || fetchSite === 'none';
}

function mapStatus(status: number) {
  return [400, 401, 403, 404, 409, 422, 429].includes(status) ? status : 502;
}

function summarizePurchaseBatch(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null;
  const batch = raw as Record<string, unknown>;
  const movements = Array.isArray(batch.movements) ? batch.movements : [];
  return {
    id: batch.id,
    status: batch.status,
    notes: batch.notes,
    createdAt: batch.createdAt,
    approvedAt: batch.approvedAt,
    rejectedAt: batch.rejectedAt,
    movements: movements.map((rawMovement: unknown) => {
      if (!rawMovement || typeof rawMovement !== 'object') return null;
      const movement = rawMovement as Record<string, unknown>;
      const variant = movement.variant && typeof movement.variant === 'object'
        ? movement.variant as Record<string, unknown> : {};
      const product = variant.product && typeof variant.product === 'object'
        ? variant.product as Record<string, unknown> : {};
      const size = variant.size && typeof variant.size === 'object'
        ? variant.size as Record<string, unknown> : {};
      return {
        id: movement.id,
        variantId: movement.variantId,
        quantity: movement.quantity,
        unitCost: movement.unitCost,
        status: movement.status,
        product: { code: product.code, name: product.name },
        size: { name: size.name },
      };
    }).filter(Boolean),
  };
}

/** Proxy restrito: apenas os recursos e metodos usados nas telas operacionais. */
export async function catalogRequest(
  request: NextRequest,
  resource: string,
  method: Method,
  id?: string,
  action?: string,
) {
  const destination = routes[resource];
  if (!destination) return error('Recurso inexistente.', 404);
  if (request.nextUrl.searchParams.size) return error('Filtros inesperados na URL.', 400);
  if (id && !uuidPattern.test(id)) return error('Identificador inválido.', 400);

  if (action) {
    if (method !== 'PATCH' || !id || !(
      (resource === 'products' && action === 'activate') ||
      (resource === 'sizes' && action === 'activate') ||
      (resource === 'variants' && action === 'activate') ||
      (resource === 'movements' && (action === 'approve' || action === 'reject')) ||
      (resource === 'purchase-batches' && (action === 'approve' || action === 'reject'))
    )) return error('Operação não permitida.', 405);
  } else if (id) {
    if (!(
      (method === 'GET' && resource === 'purchase-batches') ||
      (method === 'PATCH' && ['products', 'sizes', 'variants'].includes(resource)) ||
      (method === 'DELETE' && ['products', 'sizes', 'variants'].includes(resource))
    )) return error('Operação não permitida.', 405);
  } else if (!(method === 'GET' || (method === 'POST' && Object.hasOwn(routes, resource)))) {
    return error('Operação não permitida.', 405);
  }

  if (method !== 'GET' && !isSameOrigin(request)) return error('Origem não autorizada.', 403);
  const token = await dashboardSessionToken();
  if (!token) return error('Sessão expirada. Entre novamente.', 401);

  let serialized: string | undefined;
  if (method === 'POST' || (method === 'PATCH' && !action)) {
    if (!(request.headers.get('content-type') || '').toLowerCase().includes('application/json')) {
      return error('Envie os dados em JSON.', 415);
    }
    try {
      const text = await request.text();
      if (!text || text.length > maxBody) return error('Dados ausentes ou excessivos.', 400);
      const value: unknown = JSON.parse(text);
      if (!value || Array.isArray(value) || typeof value !== 'object') return error('Dados inválidos.', 400);
      serialized = JSON.stringify(value);
    } catch {
      return error('JSON inválido.', 400);
    }
  }
  const path = `/${destination}${id ? `/${id}` : ''}${action ? `/${action}` : ''}`;
  try {
    const response = await fetch(`${backendUrl()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(serialized ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(serialized ? { body: serialized } : {}),
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 401) return error('Sessão expirada. Entre novamente.', 401);
    if (response.status === 403) return error('Você não tem permissão para esta operação.', 403);
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      let message = 'A operação não pôde ser concluída.';
      if (result && typeof result === 'object' && 'message' in result) {
        const candidate = result.message;
        if (typeof candidate === 'string' && candidate.length <= 500) message = candidate;
        else if (Array.isArray(candidate)) {
          message = candidate.filter((entry): entry is string => typeof entry === 'string').slice(0, 4).join(' ');
        }
      }
      return error(message, mapStatus(response.status));
    }
    if (result === null || typeof result !== 'object') return error('Resposta inesperada do servidor.', 502);

    // A tela de estoque nao precisa de dados pessoais de colaboradores ou usuarios.
    if (resource === 'movements' && method === 'GET' && Array.isArray(result)) {
      return NextResponse.json(result.map((entry: unknown) => {
        if (!entry || typeof entry !== 'object') return null;
        const movement = entry as Record<string, unknown>;
        const variant = movement.variant && typeof movement.variant === 'object'
          ? movement.variant as Record<string, unknown> : {};
        const product = variant.product && typeof variant.product === 'object'
          ? variant.product as Record<string, unknown> : {};
        const size = variant.size && typeof variant.size === 'object'
          ? variant.size as Record<string, unknown> : {};
        return {
          id: movement.id, variantId: movement.variantId, type: movement.type,
          condition: movement.condition, quantity: movement.quantity,
          unitCost: movement.unitCost, status: movement.status,
          purchaseBatchId: movement.purchaseBatchId,
          notes: movement.notes, createdAt: movement.createdAt,
          product: { code: product.code, name: product.name },
          size: { name: size.name },
        };
      }).filter(Boolean), { headers });
    }
    if (resource === 'purchase-batches') {
      const safeResult = Array.isArray(result)
        ? result.map(summarizePurchaseBatch).filter(Boolean)
        : summarizePurchaseBatch(result);
      if (!safeResult) return error('Resposta inesperada do servidor.', 502);
      return NextResponse.json(safeResult, { headers });
    }
    return NextResponse.json(result, { headers });
  } catch {
    return error('Não foi possível consultar o NestJS. Verifique a conexão.', 503);
  }
}

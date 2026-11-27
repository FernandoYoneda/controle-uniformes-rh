import 'server-only';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { backendUrl } from '@/lib/auth-config';
import { dashboardSessionToken } from '@/lib/dashboard-server';
import { isSameOriginRequest } from '@/lib/same-origin';

const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers });
}
function mapStatus(status: number): number {
  return [400, 401, 403, 404, 409, 413, 415, 422, 429].includes(status) ? status : 502;
}
function originAllowed(request: NextRequest): boolean {
  const site = request.headers.get('sec-fetch-site');
  return isSameOriginRequest(request) && (!site || site === 'none' || site === 'same-origin');
}
function record(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === 'object' && !Array.isArray(input);
}
function backendMessage(result: unknown): string {
  if (record(result)) {
    if (typeof result.message === 'string') return result.message.slice(0, 600);
    if (Array.isArray(result.message)) {
      return result.message.filter((item): item is string => typeof item === 'string').slice(0, 4).join(' ').slice(0, 600);
    }
  }
  return 'Não foi possível concluir a movimentação no NestJS.';
}

function sanitizedMovement(input: unknown) {
  if (!record(input) || !record(input.variant)) return null;
  const variant = input.variant;
  if (!record(variant.product) || !record(variant.size)) return null;
  const product = variant.product;
  const size = variant.size;
  // Não encaminhar nome, CPF ou demais dados do colaborador nas movimentações.
  return {
    id: input.id, employeeId: input.employeeId, variantId: input.variantId,
    serviceBatchId: input.serviceBatchId ?? null,
    type: input.type, status: input.status, condition: input.condition,
    quantity: input.quantity, deliveryReason: input.deliveryReason ?? null,
    sourceDeliveryId: input.sourceDeliveryId ?? null,
    returnCondition: input.returnCondition ?? null,
    unitCost: input.unitCost ?? null, notes: input.notes ?? null,
    createdAt: input.createdAt,
    storeNumberAtMovement: input.storeNumberAtMovement ?? null,
    storeNameAtMovement: input.storeNameAtMovement ?? null,
    product: { code: product.code, name: product.name, active: product.active },
    size: { name: size.name, active: size.active }, variantActive: variant.active,
  };
}

function validPayload(input: unknown): input is Record<string, unknown> {
  if (!record(input)) return false;
  const keys = Object.keys(input);
  const allowed = new Set([
    'type', 'employeeId', 'variantId', 'condition', 'quantity',
    'deliveryReason', 'sourceDeliveryId', 'returnCondition', 'notes',
  ]);
  if (keys.some((key) => !allowed.has(key))) return false;
  if (!uuid.test(String(input.employeeId ?? '')) || !uuid.test(String(input.variantId ?? ''))) return false;
  if (typeof input.quantity !== 'number' || !Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 1000000) return false;
  if (input.notes !== undefined && (typeof input.notes !== 'string' || input.notes.length > 1000)) return false;
  if (input.type === 'DELIVERY') {
    return (input.condition === 'NEW' || input.condition === 'USED') &&
      (input.deliveryReason === 'ADMISSION' || input.deliveryReason === 'REPLACEMENT') &&
      input.sourceDeliveryId === undefined && input.returnCondition === undefined;
  }
  if (input.type === 'RETURN') {
    return input.condition === 'USED' && uuid.test(String(input.sourceDeliveryId ?? '')) &&
      (input.returnCondition === 'USED' || input.returnCondition === 'DISCARDED') &&
      input.deliveryReason === undefined;
  }
  return false;
}

export async function getWorkflowMovements(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const values = params.getAll('employeeId');
  if ([...params.keys()].some((key) => key !== 'employeeId') || values.length !== 1 || !uuid.test(values[0])) {
    return error('Informe uma matrícula válida para consultar as movimentações.', 400);
  }
  const token = await dashboardSessionToken();
  if (!token) return error('Sessão expirada. Entre novamente.', 401);
  try {
    const response = await fetch(`${backendUrl()}/uniform-stock-movements`, {
      method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    if (response.status === 401 || response.status === 403) return error('Acesso negado ou sessão expirada.', response.status);
    if (!response.ok) return error('Não foi possível consultar as movimentações.', mapStatus(response.status));
    const data: unknown = await response.json();
    if (!Array.isArray(data)) return error('Resposta inesperada do NestJS.', 502);
    return NextResponse.json(data
      .filter((movement: unknown) => record(movement) && movement.employeeId === values[0] && (movement.type === 'DELIVERY' || movement.type === 'RETURN'))
      .map(sanitizedMovement).filter(Boolean), { headers });
  } catch {
    return error('NestJS indisponível para consulta das movimentações.', 503);
  }
}

export async function createWorkflowMovement(request: NextRequest) {
  if (request.nextUrl.searchParams.size) return error('Parâmetros inesperados.', 400);
  if (!originAllowed(request)) return error('Origem não autorizada.', 403);
  const token = await dashboardSessionToken();
  if (!token) return error('Sessão expirada. Entre novamente.', 401);
  if (!(request.headers.get('content-type') || '').toLowerCase().includes('application/json')) return error('Envie dados em JSON.', 415);
  try {
    const text = await request.text();
    if (!text || text.length > 8192) return error('Dados ausentes ou excessivos.', 400);
    const data: unknown = JSON.parse(text);
    if (!validPayload(data)) return error('Dados da entrega ou devolução inválidos.', 400);
    const response = await fetch(`${backendUrl()}/uniform-stock-movements`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(data), cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    if (response.status === 401 || response.status === 403) return error('Acesso negado ou sessão expirada.', response.status);
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) return error(backendMessage(result), mapStatus(response.status));
    const clean = sanitizedMovement(result);
    if (!clean) return error('Movimentação registrada. Consulte o histórico para confirmar os dados.', 502);
    return NextResponse.json(clean, { headers });
  } catch (cause) {
    if (cause instanceof SyntaxError) return error('JSON inválido.', 400);
    return error('Não foi possível confirmar a resposta do NestJS. Consulte o histórico antes de repetir.', 503);
  }
}

export async function getWorkflowReceipt(request: NextRequest, id: string, kind: string) {
  if (request.nextUrl.searchParams.size) return error('Parâmetros inesperados.', 400);
  if (!uuid.test(id) || (kind !== 'delivery' && kind !== 'return')) return error('Comprovante inválido.', 400);
  const token = await dashboardSessionToken();
  if (!token) return error('Sessão expirada. Entre novamente.', 401);
  const route = kind === 'delivery' ? 'delivery-receipt' : 'return-receipt';
  try {
    const response = await fetch(`${backendUrl()}/uniform-stock-movements/${id}/${route}`, {
      method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf' },
      cache: 'no-store', signal: AbortSignal.timeout(18000),
    });
    if (response.status === 401 || response.status === 403) return error('Acesso negado ou sessão expirada.', response.status);
    if (!response.ok) {
      const result: unknown = await response.json().catch(() => null);
      return error(backendMessage(result), mapStatus(response.status));
    }
    if (!(response.headers.get('content-type') || '').includes('application/pdf')) return error('O NestJS não retornou um PDF.', 502);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 8 || bytes.length > 8 * 1024 * 1024 || new TextDecoder().decode(bytes.slice(0, 4)) !== '%PDF') {
      return error('PDF inválido ou muito grande.', 502);
    }
    const label = kind === 'delivery' ? 'entrega' : 'devolucao';
    return new NextResponse(new Blob([bytes], { type: 'application/pdf' }), {
      status: 200,
      headers: {
        ...headers, 'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="comprovante-${label}-${id}.pdf"`,
        'Content-Length': String(bytes.length),
      },
    });
  } catch {
    return error('Não foi possível gerar o comprovante PDF.', 503);
  }
}


function sanitizedBatch(input: unknown) {
  if (!record(input) || !Array.isArray(input.movements)) return null;
  const clean = input.movements.map(sanitizedMovement).filter(Boolean);
  if (clean.length !== input.movements.length || clean.length === 0) return null;
  return {
    id: input.id, type: input.type, employeeId: input.employeeId,
    createdAt: input.createdAt, storeNumber: input.storeNumber ?? null,
    storeName: input.storeName ?? null, notes: input.notes ?? null,
    movements: clean,
  };
}

function validBatch(input: unknown): input is Record<string, unknown> {
  if (!record(input)) return false;
  if (Object.keys(input).some((key) => !['type', 'employeeId', 'deliveryReason', 'notes', 'items'].includes(key))) return false;
  if (!uuid.test(String(input.employeeId ?? ''))) return false;
  if (input.type !== 'DELIVERY' && input.type !== 'RETURN') return false;
  if (input.notes !== undefined && (typeof input.notes !== 'string' || input.notes.length > 1000)) return false;
  if (input.type === 'DELIVERY' && !['ADMISSION', 'REPLACEMENT'].includes(String(input.deliveryReason))) return false;
  if (input.type === 'RETURN' && input.deliveryReason !== undefined) return false;
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 30) return false;
  return input.items.every((item: unknown) => {
    if (!record(item)) return false;
    if (Object.keys(item).some((key) => !['variantId', 'quantity', 'condition', 'returnCondition', 'sourceDeliveryId'].includes(key))) return false;
    if (!uuid.test(String(item.variantId ?? '')) || typeof item.quantity !== 'number' ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 10000) return false;
    if (input.type === 'DELIVERY') return (item.condition === 'NEW' || item.condition === 'USED') &&
      item.returnCondition === undefined && item.sourceDeliveryId === undefined;
    return item.condition === undefined && uuid.test(String(item.sourceDeliveryId ?? '')) &&
      (item.returnCondition === 'USED' || item.returnCondition === 'DISCARDED');
  });
}

export async function getWorkflowBatches(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const values = params.getAll('employeeId');
  if ([...params.keys()].some((key) => key !== 'employeeId') || values.length !== 1 || !uuid.test(values[0])) {
    return error('Informe o identificador do colaborador.', 400);
  }
  const token = await dashboardSessionToken();
  if (!token) return error('Sessão expirada.', 401);
  try {
    const response = await fetch(`${backendUrl()}/uniform-stock-movements/batches/employee/${values[0]}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    if (response.status === 401 || response.status === 403) return error('Acesso negado.', response.status);
    if (!response.ok) return error('Não foi possível consultar os atendimentos.', mapStatus(response.status));
    const data: unknown = await response.json();
    if (!Array.isArray(data)) return error('Resposta inválida.', 502);
    return NextResponse.json(data.map(sanitizedBatch).filter(Boolean), { headers });
  } catch {
    return error('NestJS indisponível ao consultar os atendimentos.', 503);
  }
}

export async function createWorkflowBatch(request: NextRequest) {
  if (request.nextUrl.searchParams.size) return error('Parâmetros inesperados.', 400);
  if (!originAllowed(request)) return error('Origem não autorizada.', 403);
  const token = await dashboardSessionToken();
  if (!token) return error('Sessão expirada.', 401);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return error('Envie JSON.', 415);
  try {
    const raw = await request.text();
    if (!raw || raw.length > 20000) return error('Tamanho inválido.', 400);
    const data: unknown = JSON.parse(raw);
    if (!validBatch(data)) return error('Dados do atendimento inválidos.', 400);
    const response = await fetch(`${backendUrl()}/uniform-stock-movements/batches`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(data), cache: 'no-store', signal: AbortSignal.timeout(30000),
    });
    if (response.status === 401 || response.status === 403) return error('Acesso negado.', response.status);
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) return error(backendMessage(result), mapStatus(response.status));
    const clean = sanitizedBatch(result);
    if (!clean) return error('Atendimento recebido. Consulte o histórico antes de tentar novamente.', 502);
    return NextResponse.json(clean, { headers });
  } catch (cause) {
    if (cause instanceof SyntaxError) return error('JSON inválido.', 400);
    return error('Resposta indisponível. Consulte o histórico antes de repetir o atendimento.', 503);
  }
}

export async function getWorkflowBatchReceipt(request: NextRequest, id: string, kind: string) {
  if (request.nextUrl.searchParams.size) return error('Parâmetros inesperados.', 400);
  if (!uuid.test(id) || !['delivery', 'return'].includes(kind)) return error('Comprovante inválido.', 400);
  const token = await dashboardSessionToken();
  if (!token) return error('Sessão expirada.', 401);
  try {
    const route = kind === 'delivery' ? 'delivery-receipt' : 'return-receipt';
    const response = await fetch(`${backendUrl()}/uniform-stock-movements/batches/${id}/${route}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf' },
      cache: 'no-store', signal: AbortSignal.timeout(20000),
    });
    if (response.status === 401 || response.status === 403) return error('Acesso negado.', response.status);
    if (!response.ok) {
      const data: unknown = await response.json().catch(() => null);
      return error(backendMessage(data), mapStatus(response.status));
    }
    if (!(response.headers.get('content-type') || '').includes('application/pdf')) return error('Resposta não é PDF.', 502);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 8 || bytes.length > 8 * 1024 * 1024 ||
        new TextDecoder().decode(bytes.slice(0, 4)) !== '%PDF') return error('PDF inválido.', 502);
    return new NextResponse(new Blob([bytes], { type: 'application/pdf' }), {
      headers: {
        ...headers,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="termo-${kind === 'delivery' ? 'entrega' : 'devolucao'}-${id}.pdf"`,
        'Content-Length': String(bytes.length),
      },
    });
  } catch {
    return error('Não foi possível gerar o termo único.', 503);
  }
}

import 'server-only';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { backendUrl } from '@/lib/auth-config';
import { dashboardSessionToken } from '@/lib/dashboard-server';
import { isSameOriginRequest } from '@/lib/same-origin';

type Resource = 'stores' | 'employees';
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const responses = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };
const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const jsonLimit = 8192;
const uploadLimit = 5 * 1024 * 1024;

function reply(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: responses });
}

function validResource(resource: string): resource is Resource {
  return resource === 'stores' || resource === 'employees';
}

function allowedOrigin(request: NextRequest): boolean {
  const site = request.headers.get('sec-fetch-site');
  return isSameOriginRequest(request) && (!site || site === 'same-origin' || site === 'none');
}

function statusForBackend(status: number): number {
  return [400, 401, 403, 404, 409, 413, 415, 422, 429].includes(status) ? status : 502;
}

async function resultResponse(response: Response): Promise<NextResponse> {
  if (response.status === 401) return reply('Sessão expirada. Entre novamente.', 401);
  if (response.status === 403) return reply('Você não tem permissão para esta operação.', 403);
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    let message = 'Operação não concluída pelo servidor.';
    if (result && typeof result === 'object' && 'message' in result) {
      const raw = result.message;
      if (typeof raw === 'string' && raw.length <= 600) message = raw;
      if (Array.isArray(raw)) message = raw.filter((entry): entry is string => typeof entry === 'string').slice(0, 4).join(' ');
    }
    return reply(message, statusForBackend(response.status));
  }
  if (result === null) return reply('Resposta inesperada do servidor.', 502);
  return NextResponse.json(result, { headers: responses });
}

async function readBody(request: NextRequest): Promise<string | NextResponse> {
  if (!(request.headers.get('content-type') || '').toLowerCase().includes('application/json')) {
    return reply('Envie os dados em JSON.', 415);
  }
  try {
    const text = await request.text();
    if (!text || text.length > jsonLimit) return reply('Dados ausentes ou excessivos.', 400);
    const value: unknown = JSON.parse(text);
    if (!value || Array.isArray(value) || typeof value !== 'object') return reply('Dados inválidos.', 400);
    return JSON.stringify(value);
  } catch {
    return reply('JSON inválido.', 400);
  }
}

export async function directoryRequest(request: NextRequest, resource: string, method: Method, id?: string, action?: string) {
  if (!validResource(resource)) return reply('Recurso inexistente.', 404);
  if (request.nextUrl.searchParams.size) return reply('Filtros inesperados na URL.', 400);
  if (id && !validUuid.test(id)) return reply('Identificador inválido.', 400);

  const supported = action
    ? !!id && (
      (method === 'PATCH' && action === 'activate') ||
      (method === 'GET' && resource === 'employees' && action === 'transfers')
    )
    : id
      ? method === 'PATCH' || method === 'DELETE'
      : method === 'GET' || method === 'POST';
  if (!supported) return reply('Operação não permitida.', 405);
  if (method !== 'GET' && !allowedOrigin(request)) return reply('Origem não autorizada.', 403);

  const token = await dashboardSessionToken();
  if (!token) return reply('Sessão expirada. Entre novamente.', 401);

  let body: string | undefined;
  if (method === 'POST' || (method === 'PATCH' && !action) || (method === 'DELETE' && resource === 'employees')) {
    const parsed = await readBody(request);
    if (typeof parsed !== 'string') return parsed;
    body = parsed;
  }

  const destination = `/${resource}${id ? `/${id}` : ''}${action ? `/${action}` : ''}`;
  try {
    const response = await fetch(`${backendUrl()}${destination}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body } : {}),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    return await resultResponse(response);
  } catch {
    return reply('Não foi possível consultar o NestJS. Verifique a conexão.', 503);
  }
}

export async function directoryImport(request: NextRequest, resource: string, phase: string) {
  if (!validResource(resource)) return reply('Recurso inexistente.', 404);
  if (phase !== 'preview' && phase !== 'confirm') return reply('Operação inexistente.', 404);
  if (request.nextUrl.searchParams.size) return reply('Parâmetros inesperados.', 400);
  if (!allowedOrigin(request)) return reply('Origem não autorizada.', 403);
  const token = await dashboardSessionToken();
  if (!token) return reply('Sessão expirada. Entre novamente.', 401);

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data;')) return reply('Envie arquivo Excel em formulário.', 415);
  const length = Number(request.headers.get('content-length') || '0');
  if (length > uploadLimit + 65536) return reply('Arquivo excede 5 MB.', 413);

  try {
    const form = await request.formData();
    const upload = form.get('file');
    if (!(upload instanceof File)) return reply('Arquivo Excel obrigatório.', 400);
    if (!upload.name.toLowerCase().endsWith('.xlsx') || upload.size === 0) return reply('Selecione um arquivo .xlsx válido.', 400);
    if (upload.size > uploadLimit) return reply('Arquivo excede 5 MB.', 413);
    const forward = new FormData();
    forward.set('file', upload, upload.name);
    const response = await fetch(`${backendUrl()}/${resource}/import/${phase}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      body: forward,
      cache: 'no-store',
      signal: AbortSignal.timeout(45000),
    });
    return await resultResponse(response);
  } catch {
    return reply('Falha ao processar o arquivo Excel ou conectar ao NestJS.', 503);
  }
}

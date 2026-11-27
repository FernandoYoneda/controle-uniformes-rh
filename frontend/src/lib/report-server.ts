import 'server-only';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { backendUrl } from '@/lib/auth-config';
import { isValidCalendarDate, isValidId } from '@/lib/dashboard-data';
import { dashboardSessionToken } from '@/lib/dashboard-server';

export type ReportType = 'stock' | 'purchases' | 'deliveries' | 'returns' | 'discards';
type FilterField = 'startDate' | 'endDate' | 'storeId' | 'productId';

const reportFilters: Record<ReportType, readonly FilterField[]> = {
  stock: ['productId'],
  purchases: ['startDate', 'endDate', 'productId'],
  deliveries: ['startDate', 'endDate', 'storeId', 'productId'],
  returns: ['startDate', 'endDate', 'storeId', 'productId'],
  discards: ['startDate', 'endDate', 'storeId', 'productId'],
};

const reportFileNames: Record<ReportType, string> = {
  stock: 'estoque',
  purchases: 'compras',
  deliveries: 'entregas',
  returns: 'devolucoes',
  discards: 'descartes',
};

const excelMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const noCache = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };
const maxReportBytes = 50 * 1024 * 1024;

type Validation =
  | { ok: true; search: URLSearchParams }
  | { ok: false; message: string };

function validateFilters(input: URLSearchParams, report: ReportType): Validation {
  const allowed = new Set<string>(reportFilters[report]);
  const search = new URLSearchParams();

  for (const key of new Set(input.keys())) {
    if (!allowed.has(key)) {
      return { ok: false, message: `Filtro não disponível para o relatório solicitado: ${key}.` };
    }
    const values = input.getAll(key);
    if (values.length !== 1) return { ok: false, message: 'Filtro duplicado.' };
    const value = values[0].trim();
    if (!value) continue;

    if ((key === 'startDate' || key === 'endDate') && !isValidCalendarDate(value)) {
      return { ok: false, message: 'Data inválida. Use AAAA-MM-DD.' };
    }
    if ((key === 'storeId' || key === 'productId') && !isValidId(value)) {
      return { ok: false, message: 'Identificador de loja ou produto inválido.' };
    }
    search.set(key, value);
  }

  const start = search.get('startDate');
  const end = search.get('endDate');
  if (start && end && start > end) {
    return { ok: false, message: 'A data inicial não pode ser posterior à data final.' };
  }
  return { ok: true, search };
}

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: noCache });
}

/** O navegador nunca recebe a credencial. O NestJS confirma JWT, usuário ativo e papel. */
export async function serveExcelReport(request: NextRequest, report: ReportType) {
  const token = await dashboardSessionToken();
  if (!token) return jsonError('Sessão expirada. Entre novamente.', 401);

  const validation = validateFilters(request.nextUrl.searchParams, report);
  if (!validation.ok) return jsonError(validation.message, 400);
  const query = validation.search.toString();

  try {
    const response = await fetch(`${backendUrl()}/reports/${report}${query ? `?${query}` : ''}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: excelMime,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(60000),
    });

    if (response.status === 401) return jsonError('Sessão expirada. Entre novamente.', 401);
    if (response.status === 403) return jsonError('Sem permissão para este relatório.', 403);
    if (response.status === 400) return jsonError('Os filtros foram rejeitados pelo servidor.', 400);
    if (!response.ok) return jsonError('O servidor não conseguiu gerar o relatório.', 503);

    const type = (response.headers.get('content-type') || '').toLowerCase();
    if (!type.includes(excelMime)) return jsonError('O servidor não retornou um arquivo Excel.', 502);

    const declaredSize = Number(response.headers.get('content-length') || 0);
    if (declaredSize > maxReportBytes) {
      return jsonError('Relatório muito grande. Selecione um intervalo menor.', 413);
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxReportBytes) {
      return jsonError('Relatório muito grande. Selecione um intervalo menor.', 413);
    }
    // Um arquivo XLSX válido é um pacote ZIP; não enviar mensagens JSON como downloads.
    if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
      return jsonError('O arquivo Excel retornado pelo servidor é inválido.', 502);
    }

    const filename = `relatorio-${reportFileNames[report]}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        ...noCache,
        'Content-Type': excelMime,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(bytes.byteLength),
      },
    });
  } catch {
    return jsonError('Não foi possível conectar ao servidor de relatórios.', 503);
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { parseDashboardData, validateDashboardFilters } from '@/lib/dashboard-data';
import { dashboardBackendRequest, dashboardSessionToken } from '@/lib/dashboard-server';

const noCache = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function GET(request: NextRequest) {
  const token = await dashboardSessionToken();
  if (!token) return NextResponse.json({ error: 'Sessão expirada. Entre novamente.' }, { status: 401, headers: noCache });

  const filters = validateDashboardFilters(request.nextUrl.searchParams);
  if (!filters.ok) return NextResponse.json({ error: filters.message }, { status: 400, headers: noCache });
  const query = filters.params.toString();

  try {
    const response = await dashboardBackendRequest(token, `/dashboard${query ? `?${query}` : ''}`);
    if (response.status === 401 || response.status === 403) {
      return NextResponse.json({ error: 'Sessão expirada ou acesso negado.' }, { status: response.status, headers: noCache });
    }
    if (response.status === 400) {
      return NextResponse.json({ error: 'Filtros não aceitos pela API.' }, { status: 400, headers: noCache });
    }
    if (!response.ok) throw new Error('dashboard indisponível');
    const dashboard = parseDashboardData(await response.json());
    if (!dashboard) throw new Error('estrutura do dashboard inválida');
    return NextResponse.json({ data: dashboard }, { headers: noCache });
  } catch {
    return NextResponse.json({ error: 'Não foi possível atualizar os indicadores.' }, { status: 503, headers: noCache });
  }
}

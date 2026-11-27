import { NextResponse } from 'next/server';
import { parseRecentMovements } from '@/lib/dashboard-data';
import { dashboardBackendRequest, dashboardSessionToken } from '@/lib/dashboard-server';

const noCache = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function GET() {
  const token = await dashboardSessionToken();
  if (!token) return NextResponse.json({ error: 'Sessão expirada.' }, { status: 401, headers: noCache });

  try {
    const response = await dashboardBackendRequest(token, '/uniform-stock-movements');
    if (response.status === 401 || response.status === 403) {
      return NextResponse.json({ error: 'Sessão expirada ou acesso negado.' }, { status: response.status, headers: noCache });
    }
    if (!response.ok) throw new Error('movimentações indisponíveis');
    // Evita devolver dados em excesso ao navegador; o NestJS fornece o histórico.
    const text = await response.text();
    if (text.length > 4_000_000) throw new Error('Histórico excedeu tamanho seguro para consulta');
    const rows = parseRecentMovements(JSON.parse(text));
    if (!rows) throw new Error('Formato do histórico não reconhecido');
    return NextResponse.json({ data: rows }, { headers: noCache });
  } catch {
    return NextResponse.json({ error: 'Não foi possível carregar o histórico recente.' }, { status: 503, headers: noCache });
  }
}

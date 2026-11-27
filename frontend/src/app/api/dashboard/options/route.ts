import { NextResponse } from 'next/server';
import { parseFilterOptions } from '@/lib/dashboard-data';
import { dashboardBackendRequest, dashboardSessionToken } from '@/lib/dashboard-server';

const noCache = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function GET() {
  const token = await dashboardSessionToken();
  if (!token) return NextResponse.json({ error: 'Sessão expirada.' }, { status: 401, headers: noCache });

  try {
    const [storesResponse, productsResponse] = await Promise.all([
      dashboardBackendRequest(token, '/stores'),
      dashboardBackendRequest(token, '/uniform-products'),
    ]);

    if ([storesResponse.status, productsResponse.status].includes(401)) {
      return NextResponse.json({ error: 'Sessão expirada.' }, { status: 401, headers: noCache });
    }

    const stores = storesResponse.ok ? parseFilterOptions(await storesResponse.json(), 'store') : [];
    const products = productsResponse.ok ? parseFilterOptions(await productsResponse.json(), 'product') : [];

    return NextResponse.json({
      stores,
      products,
      storesAvailable: storesResponse.ok,
      productsAvailable: productsResponse.ok,
    }, { headers: noCache });
  } catch {
    return NextResponse.json({
      stores: [], products: [], storesAvailable: false, productsAvailable: false,
    }, { headers: noCache });
  }
}

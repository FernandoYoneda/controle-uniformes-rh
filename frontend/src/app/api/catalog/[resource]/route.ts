import type { NextRequest } from 'next/server';
import { catalogRequest } from '@/lib/catalog-server';

type Context = { params: Promise<{ resource: string }> };

export async function GET(request: NextRequest, context: Context) {
  const { resource } = await context.params;
  return catalogRequest(request, resource, 'GET');
}

export async function POST(request: NextRequest, context: Context) {
  const { resource } = await context.params;
  return catalogRequest(request, resource, 'POST');
}

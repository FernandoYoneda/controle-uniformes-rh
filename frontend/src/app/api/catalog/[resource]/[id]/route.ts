import type { NextRequest } from 'next/server';
import { catalogRequest } from '@/lib/catalog-server';

type Context = { params: Promise<{ resource: string; id: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  const { resource, id } = await context.params;
  return catalogRequest(request, resource, 'PATCH', id);
}

export async function DELETE(request: NextRequest, context: Context) {
  const { resource, id } = await context.params;
  return catalogRequest(request, resource, 'DELETE', id);
}

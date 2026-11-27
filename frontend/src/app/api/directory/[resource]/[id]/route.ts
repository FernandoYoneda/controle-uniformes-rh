import type { NextRequest } from 'next/server';
import { directoryRequest } from '@/lib/directory-server';
type Context = { params: Promise<{ resource: string; id: string }> };
export async function PATCH(request: NextRequest, context: Context) {
  const { resource, id } = await context.params;
  return directoryRequest(request, resource, 'PATCH', id);
}
export async function DELETE(request: NextRequest, context: Context) {
  const { resource, id } = await context.params;
  return directoryRequest(request, resource, 'DELETE', id);
}

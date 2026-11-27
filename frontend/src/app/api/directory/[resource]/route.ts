import type { NextRequest } from 'next/server';
import { directoryRequest } from '@/lib/directory-server';
type Context = { params: Promise<{ resource: string }> };
export async function GET(request: NextRequest, context: Context) {
  const { resource } = await context.params;
  return directoryRequest(request, resource, 'GET');
}
export async function POST(request: NextRequest, context: Context) {
  const { resource } = await context.params;
  return directoryRequest(request, resource, 'POST');
}

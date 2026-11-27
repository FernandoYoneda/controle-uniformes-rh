import type { NextRequest } from 'next/server';
import { directoryImport } from '@/lib/directory-server';
type Context = { params: Promise<{ resource: string; phase: string }> };
export async function POST(request: NextRequest, context: Context) {
  const { resource, phase } = await context.params;
  return directoryImport(request, resource, phase);
}

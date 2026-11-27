import type { NextRequest } from 'next/server';
import { getWorkflowReceipt } from '@/lib/workflow-server';

type Context = { params: Promise<{ id: string; kind: string }> };

export async function GET(request: NextRequest, context: Context) {
  const { id, kind } = await context.params;
  return getWorkflowReceipt(request, id, kind);
}

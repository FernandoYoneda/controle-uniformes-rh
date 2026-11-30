import type { NextRequest } from 'next/server';
import { usersRequest } from '@/lib/users-server';

type Context = {
  params: Promise<{ id: string }>;
};

export async function GET(
  request: NextRequest,
  context: Context,
) {
  const { id } = await context.params;
  return usersRequest(request, 'GET', id);
}

export async function PATCH(
  request: NextRequest,
  context: Context,
) {
  const { id } = await context.params;
  return usersRequest(request, 'PATCH', id);
}

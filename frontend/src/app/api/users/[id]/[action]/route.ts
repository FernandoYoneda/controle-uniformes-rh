import type { NextRequest } from 'next/server';
import { usersRequest } from '@/lib/users-server';

type Context = {
  params: Promise<{
    id: string;
    action: string;
  }>;
};

export async function PATCH(
  request: NextRequest,
  context: Context,
) {
  const { id, action } = await context.params;

  if (action !== 'password' && action !== 'active') {
    return Response.json(
      { error: 'Operacao nao permitida.' },
      { status: 405 },
    );
  }

  return usersRequest(request, 'PATCH', id, action);
}

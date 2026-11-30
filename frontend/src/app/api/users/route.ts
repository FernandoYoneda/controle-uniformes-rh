import type { NextRequest } from 'next/server';
import { usersRequest } from '@/lib/users-server';

export async function GET(request: NextRequest) {
  return usersRequest(request, 'GET');
}

export async function POST(request: NextRequest) {
  return usersRequest(request, 'POST');
}

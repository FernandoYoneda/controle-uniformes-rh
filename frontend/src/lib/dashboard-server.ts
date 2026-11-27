import 'server-only';
import { cookies } from 'next/headers';
import { AUTH_COOKIE, backendUrl, readJwtClaims } from '@/lib/auth-config';

export async function dashboardSessionToken(): Promise<string | null> {
  const token = (await cookies()).get(AUTH_COOKIE)?.value;
  if (!token) return null;
  const claims = readJwtClaims(token);
  if (!claims || typeof claims.exp !== 'number' || claims.exp <= Date.now() / 1000) return null;
  return token;
}

export async function dashboardBackendRequest(token: string, path: string): Promise<Response> {
  return fetch(`${backendUrl()}${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(9000),
  });
}

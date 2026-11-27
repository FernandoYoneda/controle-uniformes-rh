import { connection } from 'next/server';
import { cookies } from 'next/headers';
import {
  AUTH_COOKIE,
  backendUrl,
  readJwtClaims,
  userFromVerifiedClaims,
  type AuthenticatedUser,
} from '@/lib/auth-config';
import { parseDashboardData, type DashboardData } from '@/lib/dashboard-data';

type SessionResult =
  | { kind: 'ok'; user: AuthenticatedUser; dashboard: DashboardData }
  | { kind: 'unauthenticated' }
  | { kind: 'unavailable' };

export async function verifyBrowserSession(): Promise<SessionResult> {
  // A verificacao da sessao deve acontecer durante uma requisicao real.
  // Evita o erro de Date.now() durante o prerender do Next.js 16.
  await connection();

  const token = (await cookies()).get(AUTH_COOKIE)?.value;

  if (!token) {
    return { kind: 'unauthenticated' };
  }

  // O payload nao e confiavel ate o NestJS validar a assinatura
  // e confirmar que o usuario continua ativo.
  const claims = readJwtClaims(token);

  if (
    !claims ||
    (typeof claims.exp === 'number' && claims.exp <= Date.now() / 1000)
  ) {
    return { kind: 'unauthenticated' };
  }

  try {
    // O NestJS valida o token e fornece os indicadores reais.
    // Nenhum JWT e enviado ao componente do navegador.
    const response = await fetch(`${backendUrl()}/dashboard`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(9000),
    });

    if (response.status === 401 || response.status === 403) {
      return { kind: 'unauthenticated' };
    }

    if (!response.ok) {
      return { kind: 'unavailable' };
    }

    const user = userFromVerifiedClaims(token);

    if (!user) {
      return { kind: 'unauthenticated' };
    }

    const dashboard = parseDashboardData(await response.json());

    if (!dashboard) {
      return { kind: 'unavailable' };
    }

    return {
      kind: 'ok',
      user,
      dashboard,
    };
  } catch {
    return { kind: 'unavailable' };
  }
}
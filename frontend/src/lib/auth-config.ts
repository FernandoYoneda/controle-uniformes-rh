// Este arquivo deve ser importado somente pelo servidor Next.js.
export const AUTH_COOKIE = 'casabella_uniformes_session';
export const MAX_SESSION_SECONDS = 8 * 60 * 60;

export type UserRole = 'ADMIN' | 'RH';
export type AuthenticatedUser = {
  email: string;
  role: UserRole;
};

type JwtClaims = {
  exp?: number;
  email?: string;
  role?: string;
};

export function backendUrl(): string {
  const configured = process.env.UNIFORMES_API_URL?.trim();
  return (configured || 'http://127.0.0.1:3001').replace(/\/+$/, '');
}

// Decodificar nao e verificar assinatura. A validade e verificada pelo NestJS.
export function readJwtClaims(token: string): JwtClaims | null {
  try {
    const pieces = token.split('.');
    if (pieces.length !== 3) return null;
    const parsed: unknown = JSON.parse(
      Buffer.from(pieces[1], 'base64url').toString('utf8'),
    );
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as JwtClaims;
  } catch {
    return null;
  }
}

export function userFromVerifiedClaims(token: string): AuthenticatedUser | null {
  const claims = readJwtClaims(token);
  if (!claims || typeof claims.email !== 'string') return null;
  if (claims.role !== 'ADMIN' && claims.role !== 'RH') return null;
  if (!claims.email.trim()) return null;
  return { email: claims.email, role: claims.role };
}

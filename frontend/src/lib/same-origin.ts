
import type { NextRequest } from 'next/server';

/**
 * Valida a origem das requisicoes, incluindo ambientes
 * com proxy reverso HTTPS confiavel.
 */
export function isSameOriginRequest(request: NextRequest): boolean {
  const originHeader = request.headers.get('origin');

  if (originHeader === null) return true;

  const publicHost = request.headers.get('host');

  if (!publicHost) return false;

  try {
    const origin = new URL(originHeader);

    if (origin.protocol !== 'http:' && origin.protocol !== 'https:') {
      return false;
    }

    if (origin.origin !== originHeader) {
      return false;
    }

    const publicUrl = new URL(`${origin.protocol}//${publicHost}`);

    if (origin.host !== publicUrl.host) {
      return false;
    }

    const configuredOrigin = process.env.UNIFORMES_PUBLIC_ORIGIN?.trim();

    if (configuredOrigin) {
      const allowedOrigin = new URL(configuredOrigin);

      return (
        allowedOrigin.protocol === 'https:' &&
        origin.origin === allowedOrigin.origin
      );
    }

    const internalProtocol = new URL(request.url).protocol;

    return origin.protocol === internalProtocol;
  } catch {
    return false;
  }
}

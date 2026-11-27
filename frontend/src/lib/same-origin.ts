import type { NextRequest } from 'next/server';

/**
 * Valida o Origin do navegador contra o Host publico recebido na requisicao.
 *
 * O Next.js pode normalizar request.url para localhost, mesmo quando o acesso
 * externo foi realizado via 127.0.0.1. Por isso, request.url nao deve ser
 * utilizado para comparar o hostname da origem.
 *
 * Requisicoes sem Origin continuam permitidas para compatibilidade com
 * clientes nao-browser (a protecao do cookie permanece SameSite=Lax).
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
    // Origin deve ser serializado sem caminhos, query, hash ou credenciais.
    if (origin.origin !== originHeader) return false;

    // O Host da requisicao reflete o endereco usado pelo navegador.
    const publicUrl = new URL(`${origin.protocol}//${publicHost}`);
    // Manter o protocolo estrito, sem confiar em cabecalhos forwarded
    // que poderiam ser enviados pelo cliente fora de um proxy confiavel.
    const internalProtocol = new URL(request.url).protocol;

    return (
      origin.host === publicUrl.host &&
      origin.protocol === internalProtocol
    );
  } catch {
    return false;
  }
}

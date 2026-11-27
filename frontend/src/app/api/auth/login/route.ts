import { NextRequest, NextResponse } from 'next/server';
import { isSameOriginRequest } from '@/lib/same-origin';
import {
  AUTH_COOKIE,
  MAX_SESSION_SECONDS,
  backendUrl,
  readJwtClaims,
} from '@/lib/auth-config';

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Origem da requisição não autorizada.' }, { status: 403 });
  }

  if (Number(request.headers.get('content-length') || 0) > 8192) {
    return NextResponse.json({ error: 'Requisição muito grande.' }, { status: 413 });
  }

  let credentials: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 8192) {
      return NextResponse.json({ error: 'Requisição muito grande.' }, { status: 413 });
    }
    credentials = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Informe e-mail e senha válidos.' }, { status: 400 });
  }

  if (!credentials || typeof credentials !== 'object') {
    return NextResponse.json({ error: 'Informe e-mail e senha válidos.' }, { status: 400 });
  }

  const { email, password } = credentials as Record<string, unknown>;
  if (
    typeof email !== 'string' ||
    typeof password !== 'string' ||
    !email.trim() || email.length > 254 || !password || password.length > 1024
  ) {
    return NextResponse.json({ error: 'Informe e-mail e senha válidos.' }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${backendUrl()}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
      cache: 'no-store',
      signal: AbortSignal.timeout(9000),
    });

    if (upstream.status === 401 || upstream.status === 400) {
      return NextResponse.json({ error: 'E-mail ou senha inválidos.' }, { status: 401 });
    }
    if (!upstream.ok) {
      return NextResponse.json({ error: 'Não foi possível autenticar. Tente novamente.' }, { status: 503 });
    }

    const result: unknown = await upstream.json();
    if (!result || typeof result !== 'object') {
      return NextResponse.json({ error: 'Resposta de autenticação inválida.' }, { status: 502 });
    }

    const { accessToken, user } = result as Record<string, unknown>;
    if (typeof accessToken !== 'string' || accessToken.length > 3500) {
      return NextResponse.json({ error: 'Token de autenticação inválido.' }, { status: 502 });
    }

    const claims = readJwtClaims(accessToken);
    const account = user && typeof user === 'object'
      ? (user as Record<string, unknown>)
      : null;

    if (
      !claims ||
      (claims.role !== 'ADMIN' && claims.role !== 'RH') ||
      !account || account.active !== true ||
      claims.role !== account.role ||
      typeof account.email !== 'string' ||
      claims.email !== account.email ||
      typeof claims.exp !== 'number'
    ) {
      return NextResponse.json({ error: 'Perfil de usuário inválido.' }, { status: 403 });
    }

    const secondsLeft = Math.floor(claims.exp - Date.now() / 1000);
    if (secondsLeft <= 0) {
      return NextResponse.json({ error: 'Token expirado.' }, { status: 401 });
    }

    const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.set(AUTH_COOKIE, accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: Math.min(MAX_SESSION_SECONDS, secondsLeft),
    });
    return response;
  } catch {
    return NextResponse.json({ error: 'Servidor indisponível. Verifique a API e tente novamente.' }, { status: 503 });
  }
}

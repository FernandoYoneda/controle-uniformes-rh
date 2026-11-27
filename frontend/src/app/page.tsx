import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import DashboardShell from '@/components/dashboard-shell';
import { verifyBrowserSession } from '@/lib/auth-session';

async function SecuredDashboard() {
  const session = await verifyBrowserSession();

  if (session.kind === 'unauthenticated') redirect('/login');
  if (session.kind === 'unavailable') {
    return (
      <main className="auth-failure-shell">
        <div className="auth-failure-card" role="alert">
          <Image
            src="/branding/casabella-horizontal-escuro.png"
            alt="Grupo CASABELLA Fragrâncias"
            width={220}
            height={80}
            priority
          />
          <h1>Não foi possível consultar a sessão</h1>
          <p>O servidor de autenticação está indisponível ou respondeu com erro. Nenhum dado foi carregado.</p>
          <Link href="/">Tentar novamente</Link>
        </div>
      </main>
    );
  }

  return <DashboardShell user={session.user} initialDashboard={session.dashboard} />;
}

export default function Home() {
  return (
    <Suspense fallback={<main className="auth-loading" role="status">Validando sessão com o servidor…</main>}>
      <SecuredDashboard />
    </Suspense>
  );
}

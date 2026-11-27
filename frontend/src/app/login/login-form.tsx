'use client';

import Image from 'next/image';
import { type FormEvent, useEffect, useState } from 'react';
import { AppIcon } from '@/components/app-icon';

type Theme = 'dark' | 'light';

export default function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [theme, setTheme] = useState<Theme>('dark');

  useEffect(() => {
    const selected: Theme = window.localStorage.getItem('casabella-uniformes-theme') === 'light'
      ? 'light'
      : 'dark';
    document.documentElement.dataset.theme = selected;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(selected);
  }, []);

  function toggleTheme() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    window.localStorage.setItem('casabella-uniformes-theme', next);
    document.documentElement.dataset.theme = next;
    setTheme(next);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data: { error?: string } = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Não foi possível entrar.');
      }
      window.location.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao conectar ao servidor.');
      setPending(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-decoration login-decoration-one" />
      <div className="login-decoration login-decoration-two" />
      <div className="login-theme-switch">
        <button
          type="button"
          className="icon-button"
          onClick={toggleTheme}
          aria-label={`Ativar tema ${theme === 'dark' ? 'claro' : 'escuro'}`}
          title={`Ativar tema ${theme === 'dark' ? 'claro' : 'escuro'}`}
        >
          <AppIcon name={theme === 'dark' ? 'sun' : 'moon'} size={21} />
        </button>
      </div>
      <div className="login-grid">
        <section className="login-intro" aria-label="Plataforma CASABELLA">
          <div className="login-brand-images">
            <Image
              className="login-brand-dark"
              src="/branding/casabella-horizontal-escuro.png"
              alt="Grupo CASABELLA Fragrâncias"
              width={275}
              height={98}
              priority
            />
            <Image
              className="login-brand-light"
              src="/branding/casabella-horizontal-claro.png"
              alt="Grupo CASABELLA Fragrâncias"
              width={275}
              height={98}
            />
          </div>
          <div className="login-eyebrow"><span /> AMBIENTE CORPORATIVO</div>
          <h1>Gestão de uniformes, <em>com clareza e controle.</em></h1>
          <p>Um espaço exclusivo do RH para acompanhar o estoque, as movimentações e os indicadores financeiros do Grupo CASABELLA.</p>
          <div className="login-feature-list">
            <span><AppIcon name="shield" size={17} /> Acesso controlado por perfil</span>
            <span><AppIcon name="chart" size={17} /> Indicadores e histórico centralizados</span>
            <span><AppIcon name="file" size={17} /> Relatórios e rastreabilidade</span>
          </div>
        </section>
        <section className="login-card" aria-label="Entrar no sistema">
          <div className="login-card-top">
            <span className="login-symbol"><AppIcon name="shield" size={25} /></span>
            <span className="login-access">ACESSO RESTRITO</span>
          </div>
          <h2>Bem-vindo de volta</h2>
          <p>Entre com suas credenciais de acesso ao Controle de Uniformes RH.</p>
          <form onSubmit={handleSubmit} className="login-form">
            <label htmlFor="login-email">E-mail corporativo</label>
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              inputMode="email"
              required
              maxLength={254}
              placeholder="usuario@empresa.com.br"
              value={email}
              disabled={pending}
              onChange={(event) => setEmail(event.target.value)}
            />
            <label htmlFor="login-password">Senha</label>
            <div className="login-password-field">
              <input
                id="login-password"
                type={visible ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder="Digite sua senha"
                value={password}
                disabled={pending}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                disabled={pending}
                aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
                onClick={() => setVisible(!visible)}
              >
                {visible ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
            {error && <div className="login-error" role="alert">{error}</div>}
            <button className="login-submit" type="submit" disabled={pending}>
              {pending ? 'Validando acesso…' : 'Entrar na plataforma'}
              {!pending && <AppIcon name="arrow" size={19} />}
            </button>
          </form>
          <div className="login-help"><AppIcon name="shield" size={17} /> Acesso destinado aos usuários autorizados de RH e Administração.</div>
        </section>
      </div>
      <footer className="login-footer">
        <span>Grupo CASABELLA Fragrâncias · Controle de Uniformes RH</span>
        <span>Ambiente interno</span>
      </footer>
    </div>
  );
}

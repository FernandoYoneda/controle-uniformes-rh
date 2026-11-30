'use client';

import UsersView from '@/components/users-view';

type Props = {
  isAdmin: boolean;
};

export default function SettingsView({ isAdmin }: Props) {
  if (!isAdmin) {
    return (
      <section className="panel coming-soon">
        <h2>Configurações</h2>
        <p>
          O gerenciamento de usuários está disponível
          exclusivamente para administradores.
        </p>
      </section>
    );
  }

  return <UsersView isAdmin={isAdmin} />;
}

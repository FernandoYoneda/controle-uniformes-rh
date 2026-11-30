'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '@/components/app-icon';
import { useConfirmation } from '@/components/confirmation-dialog';

type UserRole = 'ADMIN' | 'RH';

type ManagedUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

type UserForm = {
  name: string;
  email: string;
  role: UserRole;
  password: string;
};

const blankForm: UserForm = {
  name: '',
  email: '',
  role: 'RH',
  password: '',
};

async function usersFetch<T>(
  path = '',
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(`/api/users${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
  });

  if (response.status === 401) {
    window.location.replace('/login');
    throw new Error('Sessão expirada. Entre novamente.');
  }

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    let message = 'Não foi possível concluir a operação.';

    if (result && typeof result === 'object' && 'error' in result) {
      if (typeof result.error === 'string') {
        message = result.error;
      }
    }

    throw new Error(message);
  }

  return result as T;
}

function jsonRequest(
  method: 'POST' | 'PATCH',
  data: object,
): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  };
}

export default function UsersView({
  isAdmin,
}: {
  isAdmin: boolean;
}) {
  const { askConfirmation, confirmationDialog } = useConfirmation();

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);
  const [form, setForm] = useState<UserForm>({ ...blankForm });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [passwordUser, setPasswordUser] = useState<ManagedUser | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const refresh = useCallback(async () => {
    if (!isAdmin) return;

    const result = await usersFetch<ManagedUser[]>();

    if (!Array.isArray(result)) {
      throw new Error('A API não retornou uma lista de usuários.');
    }

    setUsers(result);
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;

    let mounted = true;

    async function load() {
      try {
        const result = await usersFetch<ManagedUser[]>();

        if (!mounted) return;

        if (!Array.isArray(result)) {
          throw new Error('Resposta de usuários inválida.');
        }

        setUsers(result);
      } catch (cause) {
        if (mounted) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Falha ao carregar usuários.',
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void load();

    return () => {
      mounted = false;
    };
  }, [isAdmin]);

  const activeCount = users.filter((user) => user.active).length;
  const adminCount = users.filter(
    (user) => user.active && user.role === 'ADMIN',
  ).length;

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');

    return users.filter((user) => {
      if (onlyActive && !user.active) return false;

      return `${user.name} ${user.email} ${user.role}`
        .toLocaleLowerCase('pt-BR')
        .includes(term);
    });
  }, [users, search, onlyActive]);

  function clearMessages() {
    setError('');
    setSuccess('');
  }

  function resetForm() {
    setEditingId(null);
    setForm({ ...blankForm });
  }

  function beginEdit(user: ManagedUser) {
    clearMessages();
    setPasswordUser(null);
    setNewPassword('');
    setEditingId(user.id);

    setForm({
      name: user.name,
      email: user.email,
      role: user.role,
      password: '',
    });
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!isAdmin || saving) return;

    clearMessages();

    const name = form.name.trim();
    const email = form.email.trim();

    if (name.length < 2 || name.length > 150) {
      setError('O nome deve conter entre 2 e 150 caracteres.');
      return;
    }

    if (!email || email.length > 254) {
      setError('Informe um e-mail válido.');
      return;
    }

    if (!editingId && (
      form.password.length < 8 ||
      form.password.length > 72
    )) {
      setError('A senha deve conter entre 8 e 72 caracteres.');
      return;
    }

    const wasEditing = Boolean(editingId);

    setSaving(true);

    try {
      if (editingId) {
        await usersFetch(
          `/${editingId}`,
          jsonRequest('PATCH', {
            name,
            email,
            role: form.role,
          }),
        );
      } else {
        await usersFetch(
          '',
          jsonRequest('POST', {
            name,
            email,
            password: form.password,
            role: form.role,
          }),
        );
      }

      await refresh();
      resetForm();

      setSuccess(
        wasEditing
          ? 'Usuário atualizado com sucesso.'
          : 'Usuário cadastrado com sucesso.',
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar o usuário.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(user: ManagedUser) {
    if (!isAdmin || saving) return;

    const confirmed = await askConfirmation({
      title: user.active ? 'Desativar usuário' : 'Reativar usuário',
      message: user.active
        ? 'Este usuário deixará de ter acesso ao sistema.'
        : 'Este usuário poderá voltar a acessar o sistema.',
      confirmLabel: user.active
        ? 'Desativar usuário'
        : 'Reativar usuário',
      tone: user.active ? 'danger' : 'default',
      details: [
        { label: 'Nome', value: user.name },
        { label: 'E-mail', value: user.email },
        {
          label: 'Perfil',
          value: user.role === 'ADMIN'
            ? 'Administrador'
            : 'Recursos Humanos',
        },
      ],
      note: 'O histórico de operações do usuário será preservado.',
    });

    if (!confirmed) return;

    clearMessages();
    setSaving(true);

    try {
      await usersFetch(
        `/${user.id}/active`,
        jsonRequest('PATCH', { active: !user.active }),
      );

      await refresh();

      setSuccess(
        user.active
          ? 'Usuário desativado com sucesso.'
          : 'Usuário reativado com sucesso.',
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível alterar o acesso.',
      );
    } finally {
      setSaving(false);
    }
  }

  function beginPasswordReset(user: ManagedUser) {
    clearMessages();
    resetForm();
    setPasswordUser(user);
    setNewPassword('');
  }

  async function resetPassword(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!isAdmin || saving || !passwordUser) return;

    clearMessages();

    if (newPassword.length < 8 || newPassword.length > 72) {
      setError('A nova senha deve conter entre 8 e 72 caracteres.');
      return;
    }

    const target = passwordUser;

    const confirmed = await askConfirmation({
      title: 'Redefinir senha',
      message: 'A senha de acesso deste usuário será substituída.',
      confirmLabel: 'Redefinir senha',
      tone: 'danger',
      details: [
        { label: 'Usuário', value: target.name },
        { label: 'E-mail', value: target.email },
      ],
      note: 'Compartilhe a nova senha somente por um canal seguro.',
    });

    if (!confirmed) return;

    setSaving(true);

    try {
      await usersFetch(
        `/${target.id}/password`,
        jsonRequest('PATCH', { password: newPassword }),
      );

      setPasswordUser(null);
      setNewPassword('');
      setSuccess('Senha redefinida com sucesso.');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível redefinir a senha.',
      );
    } finally {
      setSaving(false);
    }
  }

  if (!isAdmin) {
    return (
      <section className="panel catalog-form-panel">
        <h2>Acesso restrito</h2>
        <p>Somente administradores podem gerenciar usuários.</p>
      </section>
    );
  }

  return (
    <div className="catalog-layout">
      <div className="catalog-metrics">
        <div className="panel catalog-stat">
          <span>Usuários cadastrados</span>
          <strong>{users.length}</strong>
          <small>Total de contas registradas</small>
        </div>

        <div className="panel catalog-stat">
          <span>Usuários ativos</span>
          <strong>{activeCount}</strong>
          <small>{users.length - activeCount} contas inativas</small>
        </div>

        <div className="panel catalog-stat">
          <span>Administradores ativos</span>
          <strong>{adminCount}</strong>
          <small>Contas com permissões administrativas</small>
        </div>
      </div>

      {error && (
        <div className="catalog-message catalog-error" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="catalog-message catalog-success" role="status">
          {success}
        </div>
      )}

      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header">
          <div>
            <h2>Gerenciamento de usuários</h2>
            <p>
              Controle de acesso dos administradores e da equipe de RH.
            </p>
          </div>

          <button
            className="small-outline-button"
            type="button"
            disabled={loading || saving}
            onClick={() => {
              clearMessages();
              setLoading(true);

              void refresh()
                .catch((cause: unknown) => {
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : 'Falha ao atualizar usuários.',
                  );
                })
                .finally(() => setLoading(false));
            }}
          >
            <AppIcon name="clock" size={16} />
            Atualizar
          </button>
        </div>

        <div className="catalog-toolbar">
          <label className="catalog-search">
            <AppIcon name="search" size={17} />
            <input
              aria-label="Pesquisar usuário"
              placeholder="Nome, e-mail ou perfil..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <label className="catalog-checkbox">
            <input
              type="checkbox"
              checked={onlyActive}
              onChange={(event) => setOnlyActive(event.target.checked)}
            />
            Somente ativos
          </label>
        </div>

        <div className="table-scroller">
          <table className="movement-table catalog-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Perfil</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>

            <tbody>
              {visible.map((user) => (
                <tr key={user.id}>
                  <td><strong>{user.name}</strong></td>
                  <td>{user.email}</td>
                  <td>
                    {user.role === 'ADMIN'
                      ? 'Administrador'
                      : 'Recursos Humanos'}
                  </td>
                  <td>
                    <span
                      className={`catalog-status ${
                        user.active ? 'catalog-on' : 'catalog-off'
                      }`}
                    >
                      {user.active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td>
                    <div className="catalog-row-actions">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => beginEdit(user)}
                      >
                        Editar
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => beginPasswordReset(user)}
                      >
                        Senha
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void changeStatus(user)}
                      >
                        {user.active ? 'Desativar' : 'Reativar'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {!visible.length && (
                <tr>
                  <td colSpan={5} className="empty-table">
                    {loading
                      ? 'Carregando usuários...'
                      : 'Nenhum usuário encontrado.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="catalog-note">
          Os usuários desativados permanecem registrados.
          O backend protege contra a remoção do último
          administrador ativo.
        </p>
      </section>

      <div className="catalog-forms-grid">
        <section className="panel catalog-form-panel">
          <div className="catalog-panel-header">
            <div>
              <h2>
                {editingId ? 'Editar usuário' : 'Cadastrar usuário'}
              </h2>
              <p>
                {editingId
                  ? 'Atualize o cadastro e o perfil de acesso.'
                  : 'Crie uma conta individual para acesso ao sistema.'}
              </p>
            </div>
          </div>

          <form
            className="catalog-form"
            onSubmit={(event) => void save(event)}
          >
            <label>
              Nome completo
              <input
                required
                minLength={2}
                maxLength={150}
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    name: event.target.value,
                  }))
                }
              />
            </label>

            <label>
              E-mail
              <input
                required
                type="email"
                maxLength={254}
                autoComplete="off"
                value={form.email}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
              />
            </label>

            <label>
              Perfil de acesso
              <select
                value={form.role}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    role: event.target.value as UserRole,
                  }))
                }
              >
                <option value="RH">Recursos Humanos</option>
                <option value="ADMIN">Administrador</option>
              </select>
            </label>

            {!editingId && (
              <label>
                Senha inicial
                <input
                  required
                  type="password"
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      password: event.target.value,
                    }))
                  }
                />
              </label>
            )}

            <div className="catalog-form-actions">
              <button
                className="filter-apply"
                type="submit"
                disabled={saving}
              >
                {saving
                  ? 'Salvando...'
                  : editingId
                    ? 'Salvar alterações'
                    : 'Cadastrar usuário'}
              </button>

              {editingId && (
                <button
                  className="filter-clear"
                  type="button"
                  disabled={saving}
                  onClick={resetForm}
                >
                  Cancelar edição
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="panel catalog-form-panel">
          <div className="catalog-panel-header">
            <div>
              <h2>Redefinição de senha</h2>
              <p>
                Selecione um usuário na tabela para alterar sua senha.
              </p>
            </div>
          </div>

          {passwordUser ? (
            <form
              className="catalog-form"
              onSubmit={(event) => void resetPassword(event)}
            >
              <p>
                Usuário: <strong>{passwordUser.name}</strong>
              </p>

              <label>
                Nova senha
                <input
                  required
                  type="password"
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) =>
                    setNewPassword(event.target.value)
                  }
                />
              </label>

              <div className="catalog-form-actions">
                <button
                  className="filter-apply"
                  type="submit"
                  disabled={saving}
                >
                  {saving ? 'Salvando...' : 'Redefinir senha'}
                </button>

                <button
                  className="filter-clear"
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setPasswordUser(null);
                    setNewPassword('');
                  }}
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <p className="catalog-note">
              Clique em Senha na linha do usuário desejado.
            </p>
          )}
        </section>
      </div>

      {confirmationDialog}
    </div>
  );
}

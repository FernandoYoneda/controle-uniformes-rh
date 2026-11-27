'use client';

import { useConfirmation } from '@/components/confirmation-dialog';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '@/components/app-icon';
import DirectoryImport from '@/components/directory-import';
import { directoryFetch, directoryJson, type Store } from '@/lib/directory-types';

type Props = { isAdmin: boolean };
const blank = { number: '', name: '' };

export default function StoresView({ isAdmin }: Props) {
  const { askConfirmation, confirmationDialog } = useConfirmation();
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [onlyActive, setOnlyActive] = useState(true);
  const [form, setForm] = useState({ ...blank });
  const [editingId, setEditingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const result = await directoryFetch<Store[]>('stores');
    if (!Array.isArray(result)) throw new Error('A API não retornou uma lista de lojas.');
    setStores(result);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const found = await directoryFetch<Store[]>('stores');
        if (!mounted) return;
        if (!Array.isArray(found)) throw new Error('Resposta de lojas inválida.');
        setStores(found);
      } catch (cause) {
        if (mounted) setError(cause instanceof Error ? cause.message : 'Falha ao carregar lojas.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => { mounted = false; };
  }, []);

  const activeCount = stores.filter((store) => store.active).length;
  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');
    return stores.filter((store) => (!onlyActive || store.active) && `${store.number} ${store.name}`.toLocaleLowerCase('pt-BR').includes(term));
  }, [stores, search, onlyActive]);

  function clearMessages() { setError(''); setSuccess(''); }
  function beginEdit(store: Store) {
    clearMessages(); setEditingId(store.id); setForm({ number: store.number, name: store.name });
  }
  function resetEdit() { setEditingId(null); setForm({ ...blank }); }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!isAdmin || saving) return;
    clearMessages();
    if (!form.number.trim() || !form.name.trim()) { setError('Número e nome são obrigatórios.'); return; }
    setSaving(true);
    try {
      const payload = { number: form.number.trim(), name: form.name.trim() };
      if (editingId) {
        await directoryFetch(`stores/${editingId}`, directoryJson('PATCH', payload));
      } else {
        await directoryFetch('stores', directoryJson('POST', payload));
      }
      await refresh(); resetEdit();
      setSuccess(editingId ? 'Loja atualizada com sucesso.' : 'Loja cadastrada com sucesso.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a loja.');
    } finally { setSaving(false); }
  }

  async function changeStatus(store: Store) {
    if (!isAdmin || saving) return;
    if (!(await askConfirmation({
      title: store.active ? 'Inativar loja' : 'Reativar loja',
      message: store.active ? 'Esta loja deixará de estar disponível para novos vínculos de colaboradores.' : 'Esta loja voltará a ficar disponível para novos vínculos.',
      confirmLabel: store.active ? 'Inativar loja' : 'Reativar loja',
      tone: store.active ? 'danger' : 'default',
      details: [{ label: 'Loja', value: `${store.number} — ${store.name}` }],
      note: 'O cadastro não será excluído e os vínculos históricos serão preservados.',
    }))) return;
    clearMessages(); setSaving(true);
    try {
      await directoryFetch(`stores/${store.id}${store.active ? '' : '/activate'}`, {
        method: store.active ? 'DELETE' : 'PATCH',
      });
      await refresh();
      setSuccess(`Loja ${store.active ? 'inativada' : 'reativada'} com sucesso.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a situação da loja.');
    } finally { setSaving(false); }
  }

  return (
    <div className="catalog-layout">
      <div className="catalog-metrics">
        <div className="panel catalog-stat"><span>Lojas ativas</span><strong>{activeCount}</strong><small>{stores.length} lojas cadastradas</small></div>
        <div className="panel catalog-stat"><span>Lojas inativas</span><strong>{stores.length - activeCount}</strong><small>Registros mantidos no histórico</small></div>
        <div className="panel catalog-stat"><span>Acesso ao cadastro</span><strong className="directory-stat-word">{isAdmin ? 'ADMIN' : 'Consulta'}</strong><small>Alterações restritas à administração</small></div>
      </div>
      {error && <div className="catalog-message catalog-error" role="alert">{error}</div>}
      {success && <div className="catalog-message catalog-success" role="status">{success}</div>}
      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header">
          <div><h2>Unidades e lojas</h2><p>Cadastro oficial utilizado para vincular colaboradores às lojas.</p></div>
          <button className="small-outline-button" type="button" disabled={loading || saving} onClick={() => { setLoading(true); void refresh().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Falha na atualização.')).finally(() => setLoading(false)); }}><AppIcon name="clock" size={16}/> Atualizar</button>
        </div>
        <div className="catalog-toolbar">
          <label className="catalog-search"><AppIcon name="search" size={17}/><input aria-label="Pesquisar loja" placeholder="Número ou nome da loja..." value={search} onChange={(event) => setSearch(event.target.value)}/></label>
          <label className="catalog-checkbox"><input type="checkbox" checked={onlyActive} onChange={(event) => setOnlyActive(event.target.checked)}/> Somente ativas</label>
        </div>
        <div className="table-scroller">
          <table className="movement-table catalog-table">
            <thead><tr><th>Número</th><th>Nome da loja</th><th>Situação</th><th>Ações</th></tr></thead>
            <tbody>
              {visible.map((store) => <tr key={store.id}>
                <td><strong>{store.number}</strong></td><td><strong>{store.name}</strong></td>
                <td><span className={`catalog-status ${store.active ? 'catalog-on' : 'catalog-off'}`}>{store.active ? 'Ativa' : 'Inativa'}</span></td>
                <td>{isAdmin ? <div className="catalog-row-actions"><button disabled={saving} type="button" onClick={() => beginEdit(store)}>Editar</button><button disabled={saving} type="button" onClick={() => void changeStatus(store)}>{store.active ? 'Inativar' : 'Reativar'}</button></div> : <span className="catalog-muted">Consulta</span>}</td>
              </tr>)}
              {!visible.length && <tr><td colSpan={4} className="empty-table">{loading ? 'Carregando lojas...' : 'Nenhuma loja encontrada.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="catalog-note">A inativação não exclui lojas. O backend impede novas vinculações de colaboradores a lojas inativas.</p>
      </section>
      {isAdmin && <div className="catalog-forms-grid">
        <section className="panel catalog-form-panel">
          <div className="catalog-panel-header"><div><h2>{editingId ? 'Editar loja' : 'Cadastrar loja'}</h2><p>Número único e nome da unidade.</p></div></div>
          <form className="catalog-form" onSubmit={(event) => void save(event)}>
            <label>Número da loja<input required maxLength={20} value={form.number} onChange={(event) => setForm((current) => ({ ...current, number: event.target.value }))} placeholder="Ex.: 001"/></label>
            <label>Nome da loja<input required maxLength={150} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Ex.: Shopping Cidade"/></label>
            <div className="catalog-form-actions"><button className="filter-apply" disabled={saving} type="submit">{saving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Cadastrar loja'}</button>{editingId && <button type="button" className="filter-clear" disabled={saving} onClick={resetEdit}>Cancelar edição</button>}</div>
          </form>
        </section>
        <DirectoryImport resource="stores" canImport={isAdmin} onImported={refresh}/>
      </div>}
      {confirmationDialog}
    </div>
  );
}

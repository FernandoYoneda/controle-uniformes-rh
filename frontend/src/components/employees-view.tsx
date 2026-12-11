'use client';

import { useConfirmation } from '@/components/confirmation-dialog';

import { useCallback, useEffect, useMemo, useState } from 'react';
import EmployeeTransferHistory from '@/components/employee-transfer-history';
import { AppIcon } from '@/components/app-icon';
import DirectoryImport from '@/components/directory-import';
import {
  directoryFetch, directoryJson, formatDate, isoDate, isCalendarDate,
  type Store, type Employee,
} from '@/lib/directory-types';

type Form = { registration: string; name: string; hireDate: string; storeId: string; dismissalDate: string };
const blank: Form = { registration: '', name: '', hireDate: '', storeId: '', dismissalDate: '' };

export default function EmployeesView() {
  const { askConfirmation, confirmationDialog } = useConfirmation();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [query, setQuery] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [onlyActive, setOnlyActive] = useState(true);
  const [form, setForm] = useState<Form>({ ...blank });
  const [editing, setEditing] = useState<Employee | null>(null);
  const [dismissing, setDismissing] = useState<Employee | null>(null);
  const [historyEmployee, setHistoryEmployee] = useState<Employee | null>(null);
  const [dismissalDate, setDismissalDate] = useState('');

  const refresh = useCallback(async () => {
    const [nextEmployees, nextStores] = await Promise.all([
      directoryFetch<Employee[]>('employees'), directoryFetch<Store[]>('stores'),
    ]);
    if (!Array.isArray(nextEmployees) || !Array.isArray(nextStores)) throw new Error('Listas de colaboradores ou lojas inválidas.');
    setEmployees(nextEmployees); setStores(nextStores);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [nextEmployees, nextStores] = await Promise.all([
          directoryFetch<Employee[]>('employees'), directoryFetch<Store[]>('stores'),
        ]);
        if (!mounted) return;
        if (!Array.isArray(nextEmployees) || !Array.isArray(nextStores)) throw new Error('Resposta inesperada da API.');
        setEmployees(nextEmployees); setStores(nextStores);
      } catch (cause) {
        if (mounted) setError(cause instanceof Error ? cause.message : 'Falha ao consultar colaboradores.');
      } finally { if (mounted) setLoading(false); }
    }
    void load();
    return () => { mounted = false; };
  }, []);

  const active = employees.filter((employee) => employee.active).length;
  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR');
    return employees.filter((employee) =>
      (!onlyActive || employee.active) &&
      (!storeFilter || employee.storeId === storeFilter) &&
      `${employee.registration} ${employee.name} ${employee.store?.number || ''} ${employee.store?.name || ''}`
        .toLocaleLowerCase('pt-BR').includes(term),
    );
  }, [employees, onlyActive, storeFilter, query]);

  function clearMessages() { setError(''); setSuccess(''); }
  function resetForm() { setEditing(null); setForm({ ...blank }); }
  function beginEdit(employee: Employee) {
    clearMessages(); setDismissing(null); setEditing(employee);
    setForm({
      registration: employee.registration, name: employee.name,
      hireDate: isoDate(employee.hireDate), storeId: employee.storeId,
      dismissalDate: isoDate(employee.dismissalDate),
    });
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (saving) return;
    clearMessages();
    if (!form.registration.trim() || !form.name.trim()) { setError('Matrícula e nome são obrigatórios.'); return; }
    if (!isCalendarDate(form.hireDate)) { setError('Informe uma data de admissão válida.'); return; }
    if (!editing && !stores.some((store) => store.id === form.storeId && store.active)) {
      setError('Selecione uma loja ativa.'); return;
    }
    if (editing && !editing.active && form.dismissalDate && !isCalendarDate(form.dismissalDate)) {
      setError('Data de desligamento inválida.'); return;
    }
    if (editing && editing.active && editing.storeId !== form.storeId) {
      const destination = stores.find((store) => store.id === form.storeId);
      if (!destination?.active) { setError('A loja de destino precisa estar ativa.'); return; }
      if (!(await askConfirmation({
        title: 'Confirmar transferência',
        message: 'Confira a alteração da loja atual deste colaborador antes de salvar.',
        confirmLabel: 'Confirmar transferência',
        details: [
          { label: 'Colaborador', value: `${editing.name} · Matrícula ${editing.registration}` },
          { label: 'Loja de origem', value: `${editing.store?.number || 'Atual'} — ${editing.store?.name || 'Loja atual'}` },
          { label: 'Loja de destino', value: `${destination.number} — ${destination.name}` },
        ],
        note: 'A lotação atual será atualizada. As lojas históricas das movimentações de uniformes permanecem registradas.',
      }))) return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        registration: form.registration.trim(), name: form.name.trim(), hireDate: form.hireDate,
      };
      if (!editing || (editing.active && editing.storeId !== form.storeId)) payload.storeId = form.storeId;
      if (editing && !editing.active && form.dismissalDate && form.dismissalDate !== isoDate(editing.dismissalDate)) {
        payload.dismissalDate = form.dismissalDate;
      }
      if (editing) {
        await directoryFetch(`employees/${editing.id}`, directoryJson('PATCH', payload));
      } else {
        await directoryFetch('employees', directoryJson('POST', payload));
      }
      await refresh(); resetForm();
      setSuccess(editing ? 'Colaborador atualizado com sucesso.' : 'Colaborador cadastrado com sucesso.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar colaborador.'); }
    finally { setSaving(false); }
  }

  async function dismiss(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dismissing || saving) return;
    clearMessages();
    if (!isCalendarDate(dismissalDate) || dismissalDate < isoDate(dismissing.hireDate)) {
      setError('Informe data de desligamento válida, não anterior à admissão.'); return;
    }
    if (!(await askConfirmation({
      title: 'Confirmar desligamento',
      message: 'O colaborador ficará inativo a partir da data informada.',
      confirmLabel: 'Confirmar desligamento',
      tone: 'danger',
      details: [
        { label: 'Colaborador', value: `${dismissing.name} · Matrícula ${dismissing.registration}` },
        { label: 'Data de desligamento', value: formatDate(dismissalDate) },
      ],
      note: 'O cadastro e as entregas permanecem no histórico. Pendências de devolução não são encerradas automaticamente.',
    }))) return;
    setSaving(true);
    try {
      await directoryFetch(`employees/${dismissing.id}`, directoryJson('DELETE', { dismissalDate }));
      await refresh(); setDismissing(null); setDismissalDate('');
      setSuccess('Colaborador inativado. Verifique pendências de uniformes antes de concluir o processo de RH.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível registrar desligamento.'); }
    finally { setSaving(false); }
  }

  async function activate(employee: Employee) {
    if (saving || employee.active) return;
    if (!(await askConfirmation({
      title: 'Reativar colaborador',
      message: 'Confirme se a loja atual está correta antes de reativar o cadastro.',
      confirmLabel: 'Reativar colaborador',
      details: [
        { label: 'Colaborador', value: `${employee.name} · Matrícula ${employee.registration}` },
        { label: 'Loja atual', value: `${employee.store?.number || '—'} — ${employee.store?.name || 'Não encontrada'}` },
      ],
    }))) return;
    clearMessages(); setSaving(true);
    try {
      await directoryFetch(`employees/${employee.id}/activate`, { method: 'PATCH' });
      await refresh(); setSuccess('Colaborador reativado com sucesso.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível reativar.'); }
    finally { setSaving(false); }
  }

  return (
    <div className="catalog-layout">
      <div className="catalog-metrics">
        <div className="panel catalog-stat"><span>Colaboradores ativos</span><strong>{active}</strong><small>{employees.length} registros totais</small></div>
        <div className="panel catalog-stat"><span>Desligados</span><strong>{employees.length - active}</strong><small>Cadastros preservados para devoluções</small></div>
        <div className="panel catalog-stat"><span>Lojas disponíveis</span><strong>{stores.filter((store) => store.active).length}</strong><small>Unidades ativas para vínculo</small></div>
      </div>
      {error && <div className="catalog-message catalog-error" role="alert">{error}</div>}
      {success && <div className="catalog-message catalog-success" role="status">{success}</div>}
      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header">
          <div><h2>Cadastro de colaboradores</h2><p>Matrícula, loja, admissão e situação. Acesso autorizado a ADMIN e RH.</p></div>
          <button type="button" className="small-outline-button" disabled={loading || saving} onClick={() => { setLoading(true); void refresh().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Falha ao atualizar.')).finally(() => setLoading(false)); }}><AppIcon name="clock" size={16}/> Atualizar</button>
        </div>
        <div className="catalog-toolbar">
          <label className="catalog-search"><AppIcon name="search" size={17}/><input placeholder="Matrícula, nome ou loja..." aria-label="Pesquisar colaborador" value={query} onChange={(event) => setQuery(event.target.value)}/></label>
          <label className="catalog-select-label">Loja
            <select aria-label="Filtrar colaboradores por loja" value={storeFilter} onChange={(event) => setStoreFilter(event.target.value)}>
              <option value="">Todas as lojas</option>
              {stores.map((store) => <option key={store.id} value={store.id}>{store.number} — {store.name}{store.active ? '' : ' (inativa)'}</option>)}
            </select>
          </label>
          <label className="catalog-checkbox"><input type="checkbox" checked={onlyActive} onChange={(event) => setOnlyActive(event.target.checked)}/> Somente ativos</label>
        </div>
        <div className="table-scroller">
          <table className="movement-table catalog-table directory-employees-table">
            <thead><tr><th>Matrícula</th><th>Colaborador</th><th>Loja atual</th><th>Admissão</th><th>Desligamento</th><th>Situação</th><th>Ações</th></tr></thead>
            <tbody>
              {visible.map((employee) => <tr key={employee.id}>
                <td><strong>{employee.registration}</strong></td>
                <td><strong>{employee.name}</strong></td>
                <td>{employee.store ? `${employee.store.number} — ${employee.store.name}` : <span className="catalog-muted">Não encontrada</span>}</td>
                <td>{formatDate(employee.hireDate)}</td>
                <td>{formatDate(employee.dismissalDate)}</td>
                <td><span className={`catalog-status ${employee.active ? 'catalog-on' : 'catalog-off'}`}>{employee.active ? 'Ativo' : 'Desligado'}</span></td>
                <td><div className="catalog-row-actions">
                  <button type="button" disabled={saving} onClick={() => beginEdit(employee)}>Editar</button>
                  <button
                    type="button"
                    aria-label={`Histórico de transferências de ${employee.name}`}
                    aria-haspopup="dialog"
                    onClick={() => setHistoryEmployee(employee)}
                  >
                    Histórico de transferências
                  </button>
                  {employee.active
                    ? <button type="button" disabled={saving} onClick={() => { clearMessages(); resetForm(); setDismissing(employee); setDismissalDate(''); }}>Desligar</button>
                    : <button type="button" disabled={saving} onClick={() => void activate(employee)}>Reativar</button>}
                </div></td>
              </tr>)}
              {!visible.length && <tr><td colSpan={7} className="empty-table">{loading ? 'Carregando colaboradores...' : 'Nenhum colaborador encontrado.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="catalog-note">Uma transferência atualiza a loja atual. O histórico de transferências está disponível nas ações de cada colaborador. As lojas registradas nas entregas e devoluções são preservadas. Desligamentos não apagam pendências de devolução.</p>
      </section>
      {dismissing && <section className="panel catalog-form-panel directory-dismiss-panel">
        <div className="catalog-panel-header"><div><h2>Confirmar desligamento</h2><p>{dismissing.name} · Matrícula {dismissing.registration}</p></div></div>
        <form className="catalog-form" onSubmit={(event) => void dismiss(event)}>
          <label>Data de desligamento<input type="date" required min={isoDate(dismissing.hireDate)} value={dismissalDate} onChange={(event) => setDismissalDate(event.target.value)}/></label>
          <p className="catalog-note">O desligamento inativa o cadastro; não regulariza automaticamente uniformes pendentes.</p>
          <div className="catalog-form-actions"><button className="filter-apply" type="submit" disabled={saving}>Confirmar desligamento</button><button className="filter-clear" type="button" disabled={saving} onClick={() => setDismissing(null)}>Cancelar</button></div>
        </form>
      </section>}
      <div className="catalog-forms-grid">
        <section className="panel catalog-form-panel">
          <div className="catalog-panel-header"><div><h2>{editing ? 'Editar colaborador' : 'Cadastrar colaborador'}</h2><p>Cadastro individual e vínculo com loja ativa.</p></div></div>
          <form className="catalog-form" onSubmit={(event) => void save(event)}>
            <div className="catalog-inline-fields">
              <label>Matrícula<input required maxLength={30} value={form.registration} onChange={(event) => setForm((current) => ({ ...current, registration: event.target.value }))} placeholder="Ex.: 1000123"/></label>
              <label>Data de admissão<input type="date" required value={form.hireDate} onChange={(event) => setForm((current) => ({ ...current, hireDate: event.target.value }))}/></label>
            </div>
            <label>Nome completo<input required maxLength={150} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Nome e sobrenome"/></label>
            <label>Loja atual
              <select required value={form.storeId} disabled={!!editing && !editing.active} onChange={(event) => setForm((current) => ({ ...current, storeId: event.target.value }))}>
                <option value="">Selecione uma loja</option>
                {stores.filter((store) => store.active || store.id === form.storeId).map((store) => <option key={store.id} value={store.id}>{store.number} — {store.name}{store.active ? '' : ' (inativa)'}</option>)}
              </select>
            </label>
            {editing && !editing.active && <label>Data de desligamento<input type="date" value={form.dismissalDate} required onChange={(event) => setForm((current) => ({ ...current, dismissalDate: event.target.value }))}/></label>}
            {editing?.active && <p className="catalog-note">Alterar a loja é uma transferência da lotação atual. A operação pede confirmação antes de salvar.</p>}
            <div className="catalog-form-actions"><button className="filter-apply" type="submit" disabled={saving}>{saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Cadastrar colaborador'}</button>{editing && <button className="filter-clear" type="button" disabled={saving} onClick={resetForm}>Cancelar edição</button>}</div>
          </form>
        </section>
        <DirectoryImport resource="employees" canImport onImported={refresh}/>
      </div>
      {historyEmployee && (
        <EmployeeTransferHistory
          key={historyEmployee.id}
          employeeId={historyEmployee.id}
          employeeName={historyEmployee.name}
          onClose={() => setHistoryEmployee(null)}
        />
      )}
      {confirmationDialog}
    </div>
  );
}

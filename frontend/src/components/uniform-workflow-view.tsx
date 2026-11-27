'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '@/components/app-icon';
import { useConfirmation } from '@/components/confirmation-dialog';
import { catalogFetch, units, type StockVariant } from '@/lib/catalog-types';
import { directoryFetch, type Employee } from '@/lib/directory-types';
import {
  balanceForDelivery, downloadBatchReceipt, downloadMovementReceipt, localMovementDate,
  workflowFetch, type MovementCondition, type MovementReason,
  type MovementReturnCondition, type WorkflowMovement, type WorkflowBatch,
} from '@/lib/workflow-types';

type Props = { mode: 'delivery' | 'return'; onChanged: () => void };
type DraftLine = {
  key: string;
  variantId: string;
  quantity: number;
  condition?: MovementCondition;
  sourceDeliveryId?: string;
  returnCondition?: MovementReturnCondition;
  label: string;
};

export default function UniformWorkflowView({ mode, onChanged }: Props) {
  const { askConfirmation, confirmationDialog } = useConfirmation();
  const isDelivery = mode === 'delivery';
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [variants, setVariants] = useState<StockVariant[]>([]);
  const [movements, setMovements] = useState<WorkflowMovement[]>([]);
  const [batches, setBatches] = useState<WorkflowBatch[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receiptBusy, setReceiptBusy] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [variantId, setVariantId] = useState('');
  const [condition, setCondition] = useState<MovementCondition>('NEW');
  const [reason, setReason] = useState<MovementReason>('ADMISSION');
  const [deliveryId, setDeliveryId] = useState('');
  const [returnCondition, setReturnCondition] = useState<MovementReturnCondition>('USED');
  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');
  const [draft, setDraft] = useState<DraftLine[]>([]);

  const refreshDirectory = useCallback(async () => {
    const [people, stock] = await Promise.all([
      directoryFetch<Employee[]>('employees'),
      catalogFetch<StockVariant[]>('variants'),
    ]);
    if (!Array.isArray(people) || !Array.isArray(stock)) throw new Error('O NestJS retornou dados inesperados.');
    setEmployees(people);
    setVariants(stock);
  }, []);

  const refreshHistory = useCallback(async (id: string) => {
    if (!id) { setMovements([]); setBatches([]); return; }
    const [history, atendimentos] = await Promise.all([
      workflowFetch<WorkflowMovement[]>(`movements?employeeId=${encodeURIComponent(id)}`),
      workflowFetch<WorkflowBatch[]>(`batches?employeeId=${encodeURIComponent(id)}`),
    ]);
    if (!Array.isArray(history) || !Array.isArray(atendimentos)) throw new Error('Histórico inválido.');
    setMovements(history);
    setBatches(atendimentos);
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try { await refreshDirectory(); }
      catch (cause) { if (mounted) setError(cause instanceof Error ? cause.message : 'Falha ao carregar cadastros.'); }
      finally { if (mounted) setLoading(false); }
    })();
    return () => { mounted = false; };
  }, [refreshDirectory]);

  useEffect(() => {
    if (!employeeId) return;
    let mounted = true;
    void (async () => {
      try {
        const [history, atendimentos] = await Promise.all([
          workflowFetch<WorkflowMovement[]>(`movements?employeeId=${encodeURIComponent(employeeId)}`),
          workflowFetch<WorkflowBatch[]>(`batches?employeeId=${encodeURIComponent(employeeId)}`),
        ]);
        if (mounted) {
          if (!Array.isArray(history) || !Array.isArray(atendimentos)) throw new Error('Histórico inválido.');
          setMovements(history); setBatches(atendimentos);
        }
      } catch (cause) {
        if (mounted) setError(cause instanceof Error ? cause.message : 'Falha ao consultar histórico.');
      } finally { if (mounted) setHistoryLoading(false); }
    })();
    return () => { mounted = false; };
  }, [employeeId]);

  const selectedEmployee = employees.find((person) => person.id === employeeId);
  const visibleEmployees = useMemo(() => {
    const term = employeeSearch.trim().toLocaleLowerCase('pt-BR');
    return employees.filter((person) => (!isDelivery || person.active) &&
      `${person.registration} ${person.name} ${person.store?.number ?? ''}`
        .toLocaleLowerCase('pt-BR').includes(term))
      .sort((a, b) => a.registration.localeCompare(b.registration, 'pt-BR'));
  }, [employees, employeeSearch, isDelivery]);

  const selectedVariant = variants.find((item) => item.id === variantId);
  const eligibleVariants = useMemo(() => variants.filter((item) =>
    item.active && item.product.active && item.size.active &&
    (condition === 'NEW' ? item.stockNew > 0 : item.stockUsed > 0),
  ).sort((a, b) => `${a.product.code}-${a.size.name}`.localeCompare(`${b.product.code}-${b.size.name}`, 'pt-BR')),
  [variants, condition]);

  const deliveries = useMemo(() => movements.filter((item) => item.type === 'DELIVERY' && item.status === 'APPROVED'), [movements]);
  const returns = useMemo(() => movements.filter((item) => item.type === 'RETURN' && item.status === 'APPROVED'), [movements]);
  const availableDeliveries = useMemo(() => deliveries.filter((item) =>
    balanceForDelivery(item, movements) > 0,
  ), [deliveries, movements]);
  const selectedSource = availableDeliveries.find((item) => item.id === deliveryId);
  const allocated = draft.filter((item) => isDelivery
    ? item.variantId === variantId && item.condition === condition
    : item.sourceDeliveryId === deliveryId).reduce((sum, item) => sum + item.quantity, 0);
  const available = Math.max(0, (isDelivery
    ? selectedVariant ? (condition === 'NEW' ? selectedVariant.stockNew : selectedVariant.stockUsed) : 0
    : selectedSource ? balanceForDelivery(selectedSource, movements) : 0) - allocated);
  const outstandingUnits = deliveries.reduce((sum, item) => sum + balanceForDelivery(item, movements), 0);
  const returnedUnits = returns.reduce((sum, item) => sum + item.quantity, 0);
  const draftUnits = draft.reduce((sum, item) => sum + item.quantity, 0);
  const currentBatches = batches.filter((item) => item.type === (isDelivery ? 'DELIVERY' : 'RETURN'));
  const legacy = (isDelivery ? deliveries : returns).filter((item) => !item.serviceBatchId);

  function selectEmployee(value: string) {
    if (draft.length && value !== employeeId) {
      setError('A lista de uniformes foi limpa porque o colaborador foi alterado.');
    } else setError('');
    setEmployeeId(value); setSuccess(''); setDraft([]);
    setVariantId(''); setDeliveryId(''); setQuantity('1');
    setMovements([]); setBatches([]);
    setHistoryLoading(Boolean(value));
  }

  async function manualRefresh() {
    if (busy) return;
    setError(''); setLoading(true);
    try { await refreshDirectory(); if (employeeId) await refreshHistory(employeeId); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha ao atualizar.'); }
    finally { setLoading(false); }
  }

  function addLine(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setSuccess('');
    if (busy || loading || historyLoading) return;
    if (!selectedEmployee || (isDelivery && !selectedEmployee.active)) {
      setError('Selecione um colaborador válido.'); return;
    }
    if (draft.length >= 30) { setError('Limite de 30 itens por atendimento.'); return; }
    const count = Number(quantity);
    if (!Number.isSafeInteger(count) || count < 1 || count > available) {
      setError(`Informe uma quantidade inteira de 1 a ${available}.`); return;
    }
    if (isDelivery && (!selectedVariant || !eligibleVariants.some((item) => item.id === variantId))) {
      setError('Selecione um uniforme ativo com estoque.'); return;
    }
    if (!isDelivery && !selectedSource) {
      setError('Selecione uma entrega original com saldo.'); return;
    }
    const variant = isDelivery ? selectedVariant : selectedSource;
    if (!variant) return;
    const product = isDelivery ? selectedVariant?.product : selectedSource?.product;
    const size = isDelivery ? selectedVariant?.size : selectedSource?.size;
    const label = `${product?.code ?? '-'} · ${product?.name ?? '-'} · ${size?.name ?? '-'} · ${isDelivery
      ? condition === 'NEW' ? 'Novo' : 'Usado'
      : returnCondition === 'USED' ? 'Retorno usado' : 'Descarte'}`;
    setDraft((previous) => [...previous, {
      key: crypto.randomUUID(), variantId: isDelivery ? selectedVariant!.id : selectedSource!.variantId,
      quantity: count,
      ...(isDelivery ? { condition } : { sourceDeliveryId: selectedSource?.id, returnCondition }),
      label,
    }]);
    setVariantId(''); setDeliveryId(''); setQuantity('1');
  }

  async function confirmBatch() {
    if (busy || loading || historyLoading || !selectedEmployee || !draft.length) return;
    setError(''); setSuccess('');
    if (notes.length > 1000) { setError('Observações limitadas a 1.000 caracteres.'); return; }
    const confirmed = await askConfirmation({
      title: isDelivery ? 'Confirmar entrega agrupada' : 'Confirmar devolução agrupada',
      message: 'Todos os itens serão registrados numa única transação. Se algum item não tiver saldo, nenhuma movimentação será gravada.',
      confirmLabel: isDelivery ? 'Confirmar entrega' : 'Confirmar devolução',
      details: [
        { label: 'Colaborador', value: `${selectedEmployee.registration} — ${selectedEmployee.name}` },
        { label: 'Loja', value: `${selectedEmployee.store?.number ?? '—'} — ${selectedEmployee.store?.name ?? '—'}` },
        { label: 'Itens / unidades', value: `${draft.length} item(ns) / ${draftUnits} unidade(s)` },
        ...(isDelivery ? [{ label: 'Motivo', value: reason === 'ADMISSION' ? 'Admissão' : 'Reposição' }] : []),
        ...draft.slice(0, 8).map((item) => ({ label: item.label, value: `${item.quantity} un.` })),
        ...(draft.length > 8 ? [{ label: 'Outros itens', value: `+ ${draft.length - 8} item(ns)` }] : []),
      ],
      note: 'O termo PDF único ficará disponível após a confirmação. O banco preserva uma movimentação auditável por item.',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const payload = {
        type: isDelivery ? 'DELIVERY' : 'RETURN', employeeId,
        ...(isDelivery ? { deliveryReason: reason } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        items: draft.map((item) => ({
          variantId: item.variantId, quantity: item.quantity,
          ...(isDelivery ? { condition: item.condition } : {
            sourceDeliveryId: item.sourceDeliveryId, returnCondition: item.returnCondition,
          }),
        })),
      };
      const created = await workflowFetch<WorkflowBatch>('batches', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!created.id || created.movements.length !== draft.length) {
        throw new Error('Resposta inesperada. Confira o histórico antes de repetir o atendimento.');
      }
      setSuccess(`Atendimento ${created.id} concluído: ${draft.length} item(ns). Termo único disponível no histórico.`);
      setDraft([]); setNotes(''); setVariantId(''); setDeliveryId(''); setQuantity('1');
      try { await Promise.all([refreshDirectory(), refreshHistory(employeeId)]); onChanged(); }
      catch { setError('Atendimento concluído, mas a atualização falhou. Clique em Atualizar; não repita a operação.'); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha. Confira o histórico antes de repetir.');
    } finally { setBusy(false); }
  }

  async function receipt(id: string, kind: 'delivery' | 'return', batch: boolean) {
    if (receiptBusy) return;
    setError(''); setReceiptBusy(id);
    try {
      if (batch) await downloadBatchReceipt(id, kind);
      else await downloadMovementReceipt(id, kind);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Erro ao gerar PDF.'); }
    finally { setReceiptBusy(''); }
  }

  return (
    <div className="catalog-layout workflow-layout">
      <div className="catalog-metrics">
        <div className="panel catalog-stat"><span>{isDelivery ? 'Colaboradores disponíveis' : 'Colaboradores cadastrados'}</span><strong>{units.format(employees.filter((person) => !isDelivery || person.active).length)}</strong><small>{isDelivery ? 'Ativos para receber' : 'Inclui desligados'}</small></div>
        <div className="panel catalog-stat"><span>{isDelivery ? 'Entregas registradas' : 'Unidades pendentes'}</span><strong>{employeeId ? units.format(isDelivery ? deliveries.length : outstandingUnits) : '—'}</strong><small>Selecione o colaborador</small></div>
        <div className="panel catalog-stat"><span>{isDelivery ? 'Itens para devolução' : 'Unidades devolvidas'}</span><strong>{employeeId ? units.format(isDelivery ? outstandingUnits : returnedUnits) : '—'}</strong><small>Histórico real do NestJS</small></div>
      </div>
      {error && <div className="catalog-message catalog-error" role="alert">{error}</div>}
      {success && <div className="catalog-message catalog-success" role="status">{success}</div>}

      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header">
          <div><h2>{isDelivery ? 'Selecionar colaborador para entrega' : 'Selecionar colaborador para devolução'}</h2><p>Selecione uma matrícula. Cada atendimento pode conter vários uniformes e gerar um termo PDF único.</p></div>
          <button className="small-outline-button" type="button" disabled={loading || busy} onClick={() => { void manualRefresh(); }}><AppIcon name="clock" size={16}/> Atualizar</button>
        </div>
        <div className="workflow-employee-grid">
          <label className="catalog-form workflow-search-field">Buscar matrícula ou nome
            <input value={employeeSearch} onChange={(event) => setEmployeeSearch(event.target.value)} placeholder="Digite a matrícula para localizar" disabled={busy}/>
          </label>
          <label className="catalog-form workflow-search-field">Colaborador
            <select value={employeeId} onChange={(event) => selectEmployee(event.target.value)} disabled={loading || busy}>
              <option value="">Selecione um colaborador</option>
              {visibleEmployees.map((person) => <option key={person.id} value={person.id}>{person.registration} — {person.name}{person.active ? '' : ' (Desligado)'}</option>)}
            </select>
          </label>
        </div>
        {selectedEmployee && <div className="workflow-employee-summary">
          <span><strong>Matrícula:</strong> {selectedEmployee.registration}</span>
          <span><strong>Loja atual:</strong> {selectedEmployee.store?.number} — {selectedEmployee.store?.name}</span>
          <span className={`catalog-status ${selectedEmployee.active ? 'catalog-on' : 'catalog-off'}`}>{selectedEmployee.active ? 'Ativo' : 'Desligado'}</span>
        </div>}
      </section>

      <div className="catalog-forms-grid">
        <section className="panel catalog-form-panel">
          <div className="catalog-panel-header"><div><h2>{isDelivery ? 'Adicionar uniformes à entrega' : 'Adicionar uniformes à devolução'}</h2><p>Monte a lista de peças. Nada será gravado até confirmar o atendimento.</p></div></div>
          <form className="catalog-form" onSubmit={addLine}>
            {isDelivery ? <>
              <label>Condição do uniforme
                <select value={condition} disabled={busy} onChange={(event) => { setCondition(event.target.value as MovementCondition); setVariantId(''); }}><option value="NEW">Novo</option><option value="USED">Usado (reaproveitado)</option></select>
              </label>
              <label>Produto / numeração com estoque disponível
                <select value={variantId} disabled={busy || !selectedEmployee} onChange={(event) => setVariantId(event.target.value)} required>
                  <option value="">Selecione produto e tamanho</option>
                  {eligibleVariants.map((item) => <option key={item.id} value={item.id}>{item.product.code} — {item.product.name} · {item.size.name} ({condition === 'NEW' ? item.stockNew : item.stockUsed} un.)</option>)}
                </select>
              </label>
              <label>Motivo do atendimento
                <select value={reason} disabled={busy || draft.length > 0} onChange={(event) => setReason(event.target.value as MovementReason)}><option value="ADMISSION">Admissão</option><option value="REPLACEMENT">Reposição</option></select>
              </label>
            </> : <>
              <label>Entrega original com unidades pendentes de devolução
                <select value={deliveryId} disabled={busy || !selectedEmployee || historyLoading} onChange={(event) => { setDeliveryId(event.target.value); setQuantity('1'); }} required>
                  <option value="">Selecione uma entrega original</option>
                  {availableDeliveries.map((item) => <option value={item.id} key={item.id}>{localMovementDate(item.createdAt)} · {item.product.code}/{item.size.name} · {balanceForDelivery(item, movements)} un. restantes</option>)}
                </select>
              </label>
              <label>Condição de retorno
                <select value={returnCondition} disabled={busy} onChange={(event) => setReturnCondition(event.target.value as MovementReturnCondition)}><option value="USED">Usado — estoque de usados</option><option value="DISCARDED">Descartado — fora do estoque disponível</option></select>
              </label>
              {selectedEmployee && availableDeliveries.length === 0 && !historyLoading && <p className="catalog-note">Não há entregas aprovadas com saldo elegível para devolução.</p>}
            </>}
            <div className="catalog-inline-fields">
              <label>Quantidade
                <input type="number" min="1" max={available || undefined} step="1" value={quantity} disabled={busy || !selectedEmployee} onChange={(event) => setQuantity(event.target.value)} required/>
              </label>
              <div className="workflow-available"><span>Saldo ainda disponível</span><strong>{units.format(available)} un.</strong></div>
            </div>
            <div className="catalog-form-actions"><button className="filter-apply" type="submit" disabled={busy || loading || historyLoading || !selectedEmployee || available < 1 || draft.length >= 30}>Adicionar à lista</button></div>
          </form>
        </section>

        <section className="panel catalog-form-panel">
          <div className="catalog-panel-header"><div><h2>Itens deste atendimento</h2><p>Revise as peças antes de confirmar. Um único termo PDF reunirá todos os itens.</p></div></div>
          <div className="table-scroller">
            <table className="catalog-table workflow-table">
              <thead><tr><th>Uniforme e destino</th><th>Qtd.</th><th>Ação</th></tr></thead>
              <tbody>{draft.length ? draft.map((line) => <tr key={line.key}>
                <td>{line.label}</td><td>{line.quantity}</td>
                <td><button className="small-outline-button" type="button" disabled={busy} onClick={() => setDraft((previous) => previous.filter((item) => item.key !== line.key))}>Remover</button></td>
              </tr>) : <tr><td colSpan={3} className="empty-table">Nenhum uniforme na lista.</td></tr>}</tbody>
            </table>
          </div>
          <p className="catalog-note"><strong>{draft.length} item(ns) · {draftUnits} unidade(s)</strong> — um atendimento e duas assinaturas.</p>
          <label className="catalog-form">Observações do atendimento (opcional)
            <textarea rows={3} maxLength={1000} value={notes} disabled={busy} onChange={(event) => setNotes(event.target.value)} placeholder="Observações impressas no termo único" />
          </label>
          <div className="catalog-form-actions">
            <button className="filter-apply" type="button" disabled={busy || loading || historyLoading || !selectedEmployee || draft.length === 0} onClick={() => { void confirmBatch(); }}>
              {busy ? 'Confirmando...' : isDelivery ? 'Confirmar entrega de todos os itens' : 'Confirmar devolução de todos os itens'}
            </button>
          </div>
          <p className="catalog-note">A confirmação aprova todas as movimentações de uma vez. Se algum item falhar, nenhuma alteração de estoque será realizada.</p>
        </section>
      </div>

      {!isDelivery && <section className="panel catalog-table-panel">
        <div className="catalog-panel-header"><div><h2>Pendências de devolução</h2><p>Saldo de cada entrega original, incluindo o que já foi adicionado à lista atual.</p></div></div>
        <div className="table-scroller"><table className="catalog-table workflow-table">
          <thead><tr><th>Data da entrega</th><th>Produto / tamanho</th><th>Entregue</th><th>Já devolvido</th><th>Restante</th></tr></thead>
          <tbody>{selectedEmployee && deliveries.length ? deliveries.slice(0, 30).map((item) => <tr key={item.id}>
            <td>{localMovementDate(item.createdAt)}</td>
            <td>{item.product.code} · {item.size.name}</td>
            <td>{item.quantity}</td>
            <td>{item.quantity - balanceForDelivery(item, movements)}</td>
            <td>{Math.max(0, balanceForDelivery(item, movements) - draft.filter((line) => line.sourceDeliveryId === item.id).reduce((sum, line) => sum + line.quantity, 0))}</td>
          </tr>) : <tr><td colSpan={5} className="empty-table">Selecione um colaborador com entregas.</td></tr>}</tbody>
        </table></div>
      </section>}

      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header"><div><h2>Atendimentos com termo único</h2><p>Um comprovante PDF por atendimento, incluindo todos os uniformes registrados naquele momento.</p></div></div>
        <div className="table-scroller"><table className="catalog-table workflow-history-table">
          <thead><tr><th>Data</th><th>Itens</th><th>Unidades</th><th>Loja histórica</th><th>Comprovante</th></tr></thead>
          <tbody>{selectedEmployee && !historyLoading && currentBatches.length ? currentBatches.map((batch) => <tr key={batch.id}>
            <td>{localMovementDate(batch.createdAt)}</td>
            <td>{batch.movements.map((item) => `${item.product.code}/${item.size.name} (${item.quantity})`).join(' · ')}</td>
            <td>{batch.movements.reduce((sum, item) => sum + item.quantity, 0)}</td>
            <td>{batch.storeNumber ?? '—'} — {batch.storeName ?? '—'}</td>
            <td><button className="small-outline-button workflow-receipt-button" type="button" disabled={!!receiptBusy} onClick={() => { void receipt(batch.id, mode, true); }}><AppIcon name="file" size={14}/>{receiptBusy === batch.id ? 'Gerando...' : 'Baixar termo único'}</button></td>
          </tr>) : <tr><td colSpan={5} className="empty-table">{historyLoading ? 'Carregando...' : 'Nenhum atendimento agrupado registrado.'}</td></tr>}</tbody>
        </table></div>
      </section>

      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header"><div><h2>Histórico individual e comprovantes antigos</h2><p>As movimentações anteriores permanecem disponíveis com seus comprovantes individuais. As novas movimentações continuam auditáveis por item.</p></div></div>
        <div className="table-scroller"><table className="catalog-table workflow-history-table">
          <thead><tr><th>Data</th><th>Uniforme</th><th>Qtd.</th><th>Condição / motivo</th><th>Loja histórica</th><th>Comprovante</th></tr></thead>
          <tbody>{selectedEmployee && !historyLoading && legacy.length ? legacy.slice(0, 30).map((item) => <tr key={item.id}>
            <td>{localMovementDate(item.createdAt)}</td>
            <td><strong>{item.product.code} · {item.size.name}</strong><span className="catalog-secondary">{item.product.name}</span></td>
            <td>{item.quantity}</td>
            <td>{isDelivery ? `${item.condition === 'NEW' ? 'Novo' : 'Usado'} · ${item.deliveryReason === 'ADMISSION' ? 'Admissão' : 'Reposição'}` : item.returnCondition === 'DISCARDED' ? 'Descartado' : 'Usado'}</td>
            <td>{item.storeNumberAtMovement ? `${item.storeNumberAtMovement} — ${item.storeNameAtMovement ?? ''}` : 'Não registrado'}</td>
            <td><button className="small-outline-button workflow-receipt-button" type="button" disabled={!!receiptBusy} onClick={() => { void receipt(item.id, mode, false); }}><AppIcon name="file" size={14}/>{receiptBusy === item.id ? 'Gerando...' : 'PDF individual'}</button></td>
          </tr>) : <tr><td colSpan={6} className="empty-table">{historyLoading ? 'Carregando...' : 'Nenhuma movimentação anterior neste formato.'}</td></tr>}</tbody>
        </table></div>
      </section>
      {confirmationDialog}
    </div>
  );
}

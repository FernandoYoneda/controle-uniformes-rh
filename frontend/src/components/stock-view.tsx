'use client';

import { useConfirmation } from '@/components/confirmation-dialog';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '@/components/app-icon';
import {
  catalogFetch, jsonBody, money, units,
  type StockMovement, type StockVariant,
} from '@/lib/catalog-types';

type Props = { isAdmin: boolean; onChanged: () => void };
type StockConditionFilter = 'ALL' | 'NEW' | 'USED' | 'EMPTY';
type PurchaseMovement = StockMovement & { purchaseBatchId?: string | null };
type PurchaseBatchItem = {
  id: string;
  variantId: string;
  quantity: number;
  unitCost: string | number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  product: { code: string; name: string };
  size: { name: string };
};
type PurchaseBatch = {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  notes: string | null;
  createdAt: string;
  movements: PurchaseBatchItem[];
};
type DraftItem = { variantId: string; quantity: string; unitCost: string };
const emptyDraft = (): DraftItem => ({ variantId: '', quantity: '1', unitCost: '' });
function parseCost(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(trimmed)) return null;
  const result = Number(trimmed.replace(',', '.'));
  return Number.isFinite(result) && result >= 0 && result <= 100000000 ? result : null;
}
function purchaseBatchTotal(batch: PurchaseBatch): number {
  return batch.movements.reduce((sum, item) => sum + item.quantity * Number(item.unitCost), 0);
}

const dateTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});

export default function StockView({ isAdmin, onChanged }: Props) {
  const { askConfirmation, confirmationDialog } = useConfirmation();
  const [variants, setVariants] = useState<StockVariant[]>([]);
  const [movements, setMovements] = useState<PurchaseMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [query, setQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [conditionFilter, setConditionFilter] = useState<StockConditionFilter>('ALL');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [notes, setNotes] = useState('');
  const [purchaseBatches, setPurchaseBatches] = useState<PurchaseBatch[]>([]);
  const [draftItems, setDraftItems] = useState<DraftItem[]>([emptyDraft()]);
  const [batchNotes, setBatchNotes] = useState('');

  const refresh = useCallback(async () => {
    const [foundVariants, foundMovements, foundBatches] = await Promise.all([
      catalogFetch<StockVariant[]>('variants'),
      catalogFetch<PurchaseMovement[]>('movements'),
      catalogFetch<PurchaseBatch[]>('purchase-batches'),
    ]);
    if (!Array.isArray(foundVariants) || !Array.isArray(foundMovements) || !Array.isArray(foundBatches)) {
      throw new Error('O servidor retornou uma lista inesperada.');
    }
    setVariants(foundVariants);
    setMovements(foundMovements);
    setPurchaseBatches(foundBatches);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function initialLoad() {
      try {
        const [foundVariants, foundMovements, foundBatches] = await Promise.all([
          catalogFetch<StockVariant[]>('variants'), catalogFetch<PurchaseMovement[]>('movements'),
      catalogFetch<PurchaseBatch[]>('purchase-batches'),
        ]);
        if (!mounted) return;
        if (!Array.isArray(foundVariants) || !Array.isArray(foundMovements) || !Array.isArray(foundBatches)) {
          throw new Error('O servidor retornou uma lista inesperada.');
        }
        setVariants(foundVariants); setMovements(foundMovements); setPurchaseBatches(foundBatches);
      } catch (cause) {
        if (mounted) setError(cause instanceof Error ? cause.message : 'Falha ao carregar o estoque.');
      } finally { if (mounted) setLoading(false); }
    }
    void initialLoad();
    return () => { mounted = false; };
  }, []);

  const products = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    variants.forEach((variant) => {
      map.set(variant.product.id, variant.product);
    });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [variants]);

  const activeVariants = useMemo(() => variants.filter((variant) =>
    variant.active && variant.product.active && variant.size.active,
  ), [variants]);

  const availableSizes = useMemo(() => {
    const names = new Set<string>();
    variants.forEach((variant) => {
      if ((includeInactive || (variant.active && variant.product.active && variant.size.active)) &&
          (!selectedProduct || variant.product.id === selectedProduct)) {
        names.add(variant.size.name);
      }
    });
    return [...names].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [variants, includeInactive, selectedProduct]);

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR');
    return variants.filter((variant) =>
      (includeInactive || (variant.active && variant.product.active && variant.size.active)) &&
      (!selectedProduct || variant.product.id === selectedProduct) &&
      (!selectedSize || variant.size.name === selectedSize) &&
      (conditionFilter === 'ALL' ||
        (conditionFilter === 'NEW' && variant.stockNew > 0) ||
        (conditionFilter === 'USED' && variant.stockUsed > 0) ||
        (conditionFilter === 'EMPTY' && variant.stockNew + variant.stockUsed === 0)) &&
      [variant.product.code, variant.product.name, variant.size.name]
        .join(' ').toLocaleLowerCase('pt-BR').includes(term),
    );
  }, [variants, includeInactive, selectedProduct, selectedSize, conditionFilter, query]);

  const totalNew = filtered.reduce((sum, row) => sum + row.stockNew, 0);
  const totalUsed = filtered.reduce((sum, row) => sum + row.stockUsed, 0);
  const totalDiscarded = filtered.reduce((sum, row) => sum + row.stockDiscarded, 0);
  const totalValue = filtered.reduce((sum, row) =>
    sum + (row.stockNew + row.stockUsed) * Number(row.averageCost), 0);
  const pendingPurchases = useMemo(() => movements.filter((entry) =>
    entry.type === 'PURCHASE' && entry.status === 'PENDING' && !entry.purchaseBatchId,
  ), [movements]);
  const recentPurchases = useMemo(() => movements.filter((entry) =>
    entry.type === 'PURCHASE' && !entry.purchaseBatchId,
  ).slice(0, 15), [movements]);

  const pendingBatches = useMemo(() => purchaseBatches.filter((batch) => batch.status === 'PENDING'), [purchaseBatches]);
  const draftTotal = draftItems.reduce((sum, item) => {
    const cost = parseCost(item.unitCost);
    const quantity = Number(item.quantity);
    return sum + (cost !== null && Number.isSafeInteger(quantity) && quantity > 0 ? quantity * cost : 0);
  }, 0);

  function updateDraft(index: number, key: keyof DraftItem, value: string) {
    setDraftItems((current) => current.map((item, i) => i === index ? { ...item, [key]: value } : item));
  }

  async function submitPurchaseBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    clearMessage();
    const seen = new Set<string>();
    const items: { variantId: string; quantity: number; unitCost: number }[] = [];
    for (const draft of draftItems) {
      if (!activeVariants.some((variant) => variant.id === draft.variantId)) {
        setError('Escolha um produto e tamanho ativo em todos os itens.'); return;
      }
      if (seen.has(draft.variantId)) {
        setError('Produto e tamanho repetidos. Agrupe as quantidades em uma linha.'); return;
      }
      seen.add(draft.variantId);
      const count = Number(draft.quantity);
      const cost = parseCost(draft.unitCost);
      if (!Number.isSafeInteger(count) || count < 1 || count > 1000000 || cost === null) {
        setError('Verifique as quantidades e os custos unitários (até 2 casas decimais).'); return;
      }
      items.push({ variantId: draft.variantId, quantity: count, unitCost: cost });
    }
    if (items.length === 0 || items.length > 30 || batchNotes.length > 1000) {
      setError('Informe de 1 a 30 itens e uma observação de até 1.000 caracteres.'); return;
    }
    const total = items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
    const accepted = await askConfirmation({
      title: 'Registrar compra múltipla',
      message: 'Todos os itens serão enviados na mesma solicitação, pendentes de aprovação.',
      confirmLabel: 'Registrar compra múltipla',
      details: [
        { label: 'Itens distintos', value: units.format(items.length) },
        { label: 'Unidades', value: units.format(items.reduce((sum, item) => sum + item.quantity, 0)) },
        { label: 'Valor total', value: money.format(total) },
      ],
      note: 'A criação não altera o estoque. O ADMIN aprovará ou rejeitará todos os itens juntos.',
    });
    if (!accepted) return;
    setSaving(true);
    try {
      await catalogFetch('purchase-batches', jsonBody({ items, ...(batchNotes.trim() ? { notes: batchNotes.trim() } : {}) }));
      await refresh();
      setDraftItems([emptyDraft()]);
      setBatchNotes('');
      setSuccess('Compra múltipla registrada como PENDENTE. Nenhuma quantidade foi adicionada ao estoque.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar a compra múltipla.');
    } finally { setSaving(false); }
  }

  async function decidePurchaseBatch(batch: PurchaseBatch, action: 'approve' | 'reject') {
    if (!isAdmin || saving || batch.status !== 'PENDING') return;
    const accepted = await askConfirmation({
      title: action === 'approve' ? 'Aprovar compra múltipla' : 'Rejeitar compra múltipla',
      message: action === 'approve'
        ? 'Todos os itens serão incorporados ao estoque em uma única operação.'
        : 'Todos os itens serão rejeitados, sem alterar o estoque.',
      confirmLabel: action === 'approve' ? 'Aprovar lote inteiro' : 'Rejeitar lote inteiro',
      tone: action === 'reject' ? 'danger' : 'default',
      details: [
        { label: 'Itens distintos', value: units.format(batch.movements.length) },
        { label: 'Unidades', value: units.format(batch.movements.reduce((sum, item) => sum + item.quantity, 0)) },
        { label: 'Valor total', value: money.format(purchaseBatchTotal(batch)) },
      ],
      note: action === 'approve' ? 'Estoque e custo médio serão atualizados em conjunto.' : 'A rejeição é definitiva.',
    });
    if (!accepted) return;
    clearMessage(); setSaving(true);
    try {
      await catalogFetch(`purchase-batches/${batch.id}/${action}`, { method: 'PATCH' });
      await refresh(); onChanged();
      setSuccess(action === 'approve' ? 'Compra múltipla aprovada por completo.' : 'Compra múltipla rejeitada por completo.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao processar a compra múltipla.');
    } finally { setSaving(false); }
  }

  function clearMessage() { setError(''); setSuccess(''); }

  async function submitPurchase(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    clearMessage();
    const count = Number(quantity);
    const cost = Number(unitCost.trim().replace(',', '.'));
    if (!activeVariants.some((v) => v.id === variantId)) {
      setError('Selecione uma variação ativa.'); return;
    }
    if (!Number.isSafeInteger(count) || count <= 0 || count > 1000000) {
      setError('Informe uma quantidade inteira de 1 a 1.000.000.'); return;
    }
    if (!Number.isFinite(cost) || cost < 0 || cost > 100000000 || !/^\d{1,9}([.,]\d{1,2})?$/.test(unitCost.trim())) {
      setError('Informe um custo unitário válido, com até duas casas decimais.'); return;
    }
    if (notes.length > 1000) { setError('Observação muito longa.'); return; }
    const chosen = activeVariants.find((v) => v.id === variantId);
    if (!(await askConfirmation({
      title: 'Registrar solicitação de compra',
      message: 'Revise os dados desta entrada antes de enviá-la para aprovação.',
      confirmLabel: 'Registrar solicitação',
      details: [
        { label: 'Produto e tamanho', value: `${chosen?.product.code} · ${chosen?.size.name}` },
        { label: 'Quantidade', value: `${units.format(count)} unidade(s)` },
        { label: 'Custo unitário', value: money.format(cost) },
        { label: 'Valor total', value: money.format(count * cost) },
      ],
      note: 'A solicitação ficará PENDENTE. O estoque e o custo médio só mudarão após aprovação do ADMIN.',
    }))) return;
    setSaving(true);
    try {
      await catalogFetch('movements', jsonBody({
        variantId, type: 'PURCHASE', condition: 'NEW', quantity: count,
        unitCost: cost, ...(notes.trim() ? { notes: notes.trim() } : {}),
      }));
      await refresh();
      setQuantity('1'); setUnitCost(''); setNotes('');
      setSuccess('Solicitação de compra registrada como PENDENTE. O saldo ainda não foi alterado.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível solicitar a entrada.');
    } finally { setSaving(false); }
  }

  async function decideMovement(movement: StockMovement, action: 'approve' | 'reject') {
    if (!isAdmin || saving || movement.status !== 'PENDING') return;
    if (!(await askConfirmation({
      title: action === 'approve' ? 'Aprovar entrada de compra' : 'Rejeitar solicitação de compra',
      message: action === 'approve' ? 'A aprovação aplicará esta movimentação ao estoque.' : 'A rejeição encerrará esta solicitação sem entrada no estoque.',
      confirmLabel: action === 'approve' ? 'Aprovar compra' : 'Rejeitar compra',
      tone: action === 'reject' ? 'danger' : 'default',
      details: [
        { label: 'Produto e tamanho', value: `${movement.product.code} · ${movement.size.name}` },
        { label: 'Quantidade', value: `${units.format(movement.quantity)} unidade(s)` },
        { label: 'Custo unitário', value: money.format(Number(movement.unitCost)) },
      ],
      note: action === 'approve' ? 'O estoque e o custo médio serão atualizados imediatamente.' : 'Nenhuma quantidade será incorporada ao estoque.',
    }))) return;
    clearMessage(); setSaving(true);
    try {
      await catalogFetch(`movements/${movement.id}/${action}`, { method: 'PATCH' });
      await refresh(); onChanged();
      setSuccess(action === 'approve' ? 'Compra aprovada. Estoque e custo médio atualizados.' : 'Solicitação rejeitada. Nenhuma quantidade foi adicionada ao estoque.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a solicitação.');
    } finally { setSaving(false); }
  }

  return (
    <div className="catalog-layout">
      <div className="catalog-metrics stock-metrics">
        <div className="panel catalog-stat"><span>Novos disponíveis</span><strong>{units.format(totalNew)}</strong><small>unidades em estoque</small></div>
        <div className="panel catalog-stat"><span>Usados disponíveis</span><strong>{units.format(totalUsed)}</strong><small>uniformes reaproveitáveis</small></div>
        <div className="panel catalog-stat"><span>Descartados</span><strong>{units.format(totalDiscarded)}</strong><small>fora do saldo disponível</small></div>
        <div className="panel catalog-stat catalog-stat-financial"><span>Valor em estoque</span><strong>{money.format(totalValue)}</strong><small>{units.format(totalNew + totalUsed)} unidades disponíveis</small></div>
      </div>
      {error && <div className="catalog-message catalog-error" role="alert">{error}</div>}
      {success && <div className="catalog-message catalog-success" role="status">{success}</div>}

      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header"><div><h2>Estoque por produto e numeração</h2><p>Saldos reais, separados por novo, usado e descartado, com custo médio por variação.</p></div><button className="small-outline-button" type="button" onClick={() => { setLoading(true); void refresh().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Erro ao consultar estoque.')).finally(() => setLoading(false)); }}><AppIcon name="clock" size={16}/> Atualizar</button></div>
        <div className="catalog-toolbar">
          <label className="catalog-search"><AppIcon name="search" size={17}/><input aria-label="Buscar em estoque" placeholder="Buscar código, produto ou tamanho" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <label className="catalog-select-label">Produto<select aria-label="Filtrar estoque por produto" value={selectedProduct} onChange={(event) => { setSelectedProduct(event.target.value); setSelectedSize(''); }}><option value="">Todos os produtos</option>{products.map((product) => <option key={product.id} value={product.id}>{product.code} · {product.name}</option>)}</select></label>
          <label className="catalog-select-label">Tamanho/Numeração<select aria-label="Filtrar estoque por tamanho" value={availableSizes.includes(selectedSize) ? selectedSize : ''} onChange={(event) => setSelectedSize(event.target.value)}><option value="">Todos os tamanhos</option>{availableSizes.map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
          <label className="catalog-select-label">Condição do estoque
            <select aria-label="Filtrar estoque por condição" value={conditionFilter} onChange={(event) => setConditionFilter(event.target.value as StockConditionFilter)}>
              <option value="ALL">Todos</option>
              <option value="NEW">Novos disponíveis</option>
              <option value="USED">Usados disponíveis</option>
              <option value="EMPTY">Sem estoque disponível</option>
            </select>
          </label>
          <label className="catalog-checkbox"><input type="checkbox" checked={includeInactive} onChange={(event) => setIncludeInactive(event.target.checked)}/> Incluir inativos</label>
        </div>
        <div className="table-scroller">
          <table className="movement-table catalog-table">
            <thead><tr><th>Código</th><th>Produto</th><th>Tamanho</th><th>Novos</th><th>Usados</th><th>Descartados</th><th>Disponível</th><th>Custo médio</th><th>Valor estoque</th></tr></thead>
            <tbody>
              {filtered.map((variant) => <tr key={variant.id}>
                <td><strong>{variant.product.code}</strong></td>
                <td><strong>{variant.product.name}</strong>{(!variant.active || !variant.product.active || !variant.size.active) && <span className="catalog-secondary">Inativo</span>}</td>
                <td><span className="catalog-size-chip">{variant.size.name}</span></td>
                <td>{units.format(variant.stockNew)}</td><td>{units.format(variant.stockUsed)}</td><td>{units.format(variant.stockDiscarded)}</td>
                <td><strong>{units.format(variant.stockNew + variant.stockUsed)}</strong></td>
                <td>{money.format(Number(variant.averageCost))}</td>
                <td><strong>{money.format((variant.stockNew + variant.stockUsed) * Number(variant.averageCost))}</strong></td>
              </tr>)}
              {filtered.length === 0 && <tr><td className="empty-table" colSpan={9}>{loading ? 'Consultando estoque...' : 'Nenhuma variação encontrada.'}</td></tr>}
            </tbody>
            {filtered.length > 0 && <tfoot><tr><td colSpan={3}><strong>TOTAL FILTRADO</strong></td><td>{units.format(totalNew)}</td><td>{units.format(totalUsed)}</td><td>{units.format(totalDiscarded)}</td><td><strong>{units.format(totalNew + totalUsed)}</strong></td><td>—</td><td><strong>{money.format(totalValue)}</strong></td></tr></tfoot>}
          </table>
        </div>
        <p className="catalog-note">Os totais acima refletem os filtros desta tela, inclusive a condição do estoque. O custo médio ponderado é calculado pelo NestJS após aprovação de compras. Estoque de produto/tamanho inativo é mostrado somente quando solicitado.</p>
      </section>

      <section className="panel catalog-form-panel">
        <div className="catalog-panel-header"><div><h2>Solicitar compra múltipla</h2><p>Inclua até 30 produtos e tamanhos na mesma solicitação. A entrada no estoque depende da aprovação do ADMIN.</p></div><span className="catalog-status catalog-pending">Aprovação necessária</span></div>
        <form className="catalog-form" onSubmit={(event) => void submitPurchaseBatch(event)}>
          {draftItems.map((item, index) => (
            <div className="catalog-pending-card" key={index}>
              <label>Produto / numeração — item {index + 1}
                <select required value={item.variantId} onChange={(event) => updateDraft(index, 'variantId', event.target.value)}>
                  <option value="">Selecione produto e tamanho</option>
                  {activeVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.product.code} · {variant.product.name} · {variant.size.name}</option>)}
                </select>
              </label>
              <div className="catalog-inline-fields">
                <label>Quantidade<input required type="number" min="1" max="1000000" step="1" value={item.quantity} onChange={(event) => updateDraft(index, 'quantity', event.target.value)} /></label>
                <label>Custo unitário (R$)<input required inputMode="decimal" placeholder="Ex.: 40,60" value={item.unitCost} onChange={(event) => updateDraft(index, 'unitCost', event.target.value)} /></label>
              </div>
              <div className="catalog-form-actions">
                <span>Subtotal: <strong>{money.format(Number(item.quantity) > 0 && parseCost(item.unitCost) !== null ? Number(item.quantity) * (parseCost(item.unitCost) ?? 0) : 0)}</strong></span>
                <button type="button" className="small-outline-button" disabled={saving || draftItems.length === 1} onClick={() => setDraftItems((current) => current.filter((_, i) => i !== index))}>Remover item</button>
              </div>
            </div>
          ))}
          <div className="catalog-form-actions"><button type="button" className="small-outline-button" disabled={saving || draftItems.length >= 30} onClick={() => setDraftItems((current) => [...current, emptyDraft()])}>Adicionar outro item</button></div>
          <label>Observação do lote (opcional)<textarea rows={3} maxLength={1000} value={batchNotes} onChange={(event) => setBatchNotes(event.target.value)} placeholder="Ex.: fornecedor, nota fiscal, pedido..." /></label>
          <p className="catalog-note">Total da compra múltipla: <strong>{money.format(draftTotal)}</strong> · {draftItems.length} item(ns)</p>
          <div className="catalog-form-actions"><button type="submit" className="filter-apply" disabled={saving || activeVariants.length === 0}>{saving ? 'Registrando...' : 'Registrar compra múltipla'}</button></div>
        </form>
      </section>

      <section className="panel catalog-form-panel">
        <div className="catalog-panel-header"><div><h2>Compras múltiplas aguardando aprovação</h2><p>{units.format(pendingBatches.length)} lote(s) pendente(s).</p></div></div>
        <div className="catalog-pending-list">
          {pendingBatches.slice(0, 20).map((batch) => (
            <article className="catalog-pending-card" key={batch.id}>
              <div>
                <strong>Compra múltipla · {batch.movements.length} itens · {money.format(purchaseBatchTotal(batch))}</strong>
                <small>{Number.isNaN(new Date(batch.createdAt).getTime()) ? 'Data indisponível' : dateTime.format(new Date(batch.createdAt))}</small>
                {batch.movements.map((item) => <small key={item.id}>{item.product.code} · {item.product.name} · {item.size.name} — {units.format(item.quantity)} un. × {money.format(Number(item.unitCost))}</small>)}
                {batch.notes && <small>Observação: {batch.notes}</small>}
              </div>
              {isAdmin ? <div className="catalog-pending-actions"><button type="button" disabled={saving} onClick={() => void decidePurchaseBatch(batch, 'approve')}>Aprovar lote</button><button type="button" disabled={saving} onClick={() => void decidePurchaseBatch(batch, 'reject')}>Rejeitar lote</button></div> : <span className="catalog-status catalog-pending">Pendente</span>}
            </article>
          ))}
          {pendingBatches.length === 0 && <p className="catalog-muted">{loading ? 'Carregando solicitações...' : 'Nenhuma compra múltipla aguardando aprovação.'}</p>}
        </div>
      </section>

      <div className="catalog-forms-grid">
        <section className="panel catalog-form-panel">
          <div className="catalog-panel-header"><div><h2>Solicitar entrada de compra</h2><p>Uma variação por solicitação. A entrada só altera o estoque após aprovação do ADMIN.</p></div><span className="catalog-status catalog-pending">Aprovação necessária</span></div>
          <form className="catalog-form" onSubmit={(event) => void submitPurchase(event)}>
            <label>Produto / numeração<select required value={variantId} onChange={(event) => setVariantId(event.target.value)}><option value="">Selecione o produto e tamanho</option>{activeVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.product.code} · {variant.product.name} · {variant.size.name}</option>)}</select></label>
            <div className="catalog-inline-fields"><label>Quantidade<input required type="number" min="1" max="1000000" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)}/></label><label>Custo unitário (R$)<input required inputMode="decimal" placeholder="Ex.: 40,60" value={unitCost} onChange={(event) => setUnitCost(event.target.value)} /></label></div>
            <label>Observação (opcional)<textarea rows={3} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Ex.: nota fiscal, fornecedor..."/></label>
            <p className="catalog-note">Valor solicitado: <strong>{money.format(Number(quantity) > 0 && Number.isFinite(Number(unitCost.replace(',', '.'))) ? Number(quantity) * Number(unitCost.replace(',', '.')) : 0)}</strong></p>
            <div className="catalog-form-actions"><button type="submit" className="filter-apply" disabled={saving || activeVariants.length === 0}>{saving ? 'Registrando...' : 'Registrar solicitação'}</button></div>
          </form>
        </section>

        <section className="panel catalog-form-panel">
          <div className="catalog-panel-header"><div><h2>Compras individuais aguardando aprovação</h2><p>{units.format(pendingPurchases.length)} solicitação(ões) pendente(s).</p></div></div>
          <div className="catalog-pending-list">
            {pendingPurchases.slice(0, 20).map((entry) => <article className="catalog-pending-card" key={entry.id}>
              <div><strong>{entry.product.code} · {entry.product.name} · {entry.size.name}</strong><small>{entry.quantity} un. · {money.format(Number(entry.unitCost || 0))}/un. · {money.format(entry.quantity * Number(entry.unitCost || 0))}</small><small>{new Date(entry.createdAt).toString() === 'Invalid Date' ? 'Data indisponível' : dateTime.format(new Date(entry.createdAt))}</small></div>
              {isAdmin ? <div className="catalog-pending-actions"><button type="button" disabled={saving} onClick={() => void decideMovement(entry, 'approve')}>Aprovar</button><button type="button" disabled={saving} onClick={() => void decideMovement(entry, 'reject')}>Rejeitar</button></div> : <span className="catalog-status catalog-pending">Pendente</span>}
            </article>)}
            {pendingPurchases.length === 0 && <p className="catalog-muted">{loading ? 'Carregando solicitações...' : 'Nenhuma compra aguardando aprovação.'}</p>}
            {pendingPurchases.length > 20 && <p className="catalog-note">Mostrando as 20 solicitações mais recentes. Consulte a API para o histórico completo.</p>}
          </div>
        </section>
      </div>

      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header"><div><h2>Histórico recente de compras individuais</h2><p>Compras pendentes, aprovadas e rejeitadas. Entradas de compra não são aplicadas duas vezes.</p></div></div>
        <div className="table-scroller"><table className="movement-table catalog-table"><thead><tr><th>Data</th><th>Produto</th><th>Tamanho</th><th>Quantidade</th><th>Custo unitário</th><th>Total</th><th>Status</th></tr></thead><tbody>
          {recentPurchases.map((movement) => <tr key={movement.id}><td>{Number.isNaN(new Date(movement.createdAt).getTime()) ? '—' : dateTime.format(new Date(movement.createdAt))}</td><td>{movement.product.code} · {movement.product.name}</td><td>{movement.size.name}</td><td>{movement.quantity}</td><td>{money.format(Number(movement.unitCost || 0))}</td><td>{money.format(movement.quantity * Number(movement.unitCost || 0))}</td><td><span className={`catalog-status ${movement.status === 'APPROVED' ? 'catalog-on' : movement.status === 'REJECTED' ? 'catalog-off' : 'catalog-pending'}`}>{movement.status === 'APPROVED' ? 'Aprovada' : movement.status === 'REJECTED' ? 'Rejeitada' : 'Pendente'}</span></td></tr>)}
          {recentPurchases.length === 0 && <tr><td colSpan={7} className="empty-table">Sem compras registradas.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header"><div><h2>Histórico de compras múltiplas</h2><p>Solicitações por lote, com todos os itens e seu status.</p></div></div>
        <div className="catalog-pending-list">
          {purchaseBatches.slice(0, 25).map((batch) => <article className="catalog-pending-card" key={batch.id}>
            <div>
              <strong>{Number.isNaN(new Date(batch.createdAt).getTime()) ? '—' : dateTime.format(new Date(batch.createdAt))} · {money.format(purchaseBatchTotal(batch))}</strong>
              <small>{batch.movements.length} item(ns) · {batch.movements.reduce((sum, item) => sum + item.quantity, 0)} unidade(s)</small>
              {batch.movements.map((item) => <small key={item.id}>{item.product.code} · {item.product.name} · {item.size.name} — {item.quantity} × {money.format(Number(item.unitCost))}</small>)}
            </div>
            <span className={`catalog-status ${batch.status === 'APPROVED' ? 'catalog-on' : batch.status === 'REJECTED' ? 'catalog-off' : 'catalog-pending'}`}>{batch.status === 'APPROVED' ? 'Aprovada' : batch.status === 'REJECTED' ? 'Rejeitada' : 'Pendente'}</span>
          </article>)}
          {purchaseBatches.length === 0 && <p className="catalog-muted">Nenhuma compra múltipla registrada.</p>}
        </div>
      </section>
      {confirmationDialog}
    </div>
  );
}

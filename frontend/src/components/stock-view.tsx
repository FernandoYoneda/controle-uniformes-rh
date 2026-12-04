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

const dateTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});

export default function StockView({ isAdmin, onChanged }: Props) {
  const { askConfirmation, confirmationDialog } = useConfirmation();
  const [variants, setVariants] = useState<StockVariant[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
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

  const refresh = useCallback(async () => {
    const [foundVariants, foundMovements] = await Promise.all([
      catalogFetch<StockVariant[]>('variants'),
      catalogFetch<StockMovement[]>('movements'),
    ]);
    if (!Array.isArray(foundVariants) || !Array.isArray(foundMovements)) {
      throw new Error('O servidor retornou uma lista inesperada.');
    }
    setVariants(foundVariants);
    setMovements(foundMovements);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function initialLoad() {
      try {
        const [foundVariants, foundMovements] = await Promise.all([
          catalogFetch<StockVariant[]>('variants'), catalogFetch<StockMovement[]>('movements'),
        ]);
        if (!mounted) return;
        if (!Array.isArray(foundVariants) || !Array.isArray(foundMovements)) {
          throw new Error('O servidor retornou uma lista inesperada.');
        }
        setVariants(foundVariants); setMovements(foundMovements);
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
    entry.type === 'PURCHASE' && entry.status === 'PENDING',
  ), [movements]);
  const recentPurchases = useMemo(() => movements.filter((entry) =>
    entry.type === 'PURCHASE',
  ).slice(0, 15), [movements]);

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
          <div className="catalog-panel-header"><div><h2>Compras aguardando aprovação</h2><p>{units.format(pendingPurchases.length)} solicitação(ões) pendente(s).</p></div></div>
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
        <div className="catalog-panel-header"><div><h2>Histórico recente de compras</h2><p>Compras pendentes, aprovadas e rejeitadas. Entradas de compra não são aplicadas duas vezes.</p></div></div>
        <div className="table-scroller"><table className="movement-table catalog-table"><thead><tr><th>Data</th><th>Produto</th><th>Tamanho</th><th>Quantidade</th><th>Custo unitário</th><th>Total</th><th>Status</th></tr></thead><tbody>
          {recentPurchases.map((movement) => <tr key={movement.id}><td>{Number.isNaN(new Date(movement.createdAt).getTime()) ? '—' : dateTime.format(new Date(movement.createdAt))}</td><td>{movement.product.code} · {movement.product.name}</td><td>{movement.size.name}</td><td>{movement.quantity}</td><td>{money.format(Number(movement.unitCost || 0))}</td><td>{money.format(movement.quantity * Number(movement.unitCost || 0))}</td><td><span className={`catalog-status ${movement.status === 'APPROVED' ? 'catalog-on' : movement.status === 'REJECTED' ? 'catalog-off' : 'catalog-pending'}`}>{movement.status === 'APPROVED' ? 'Aprovada' : movement.status === 'REJECTED' ? 'Rejeitada' : 'Pendente'}</span></td></tr>)}
          {recentPurchases.length === 0 && <tr><td colSpan={7} className="empty-table">Sem compras registradas.</td></tr>}
        </tbody></table></div>
      </section>
      {confirmationDialog}
    </div>
  );
}
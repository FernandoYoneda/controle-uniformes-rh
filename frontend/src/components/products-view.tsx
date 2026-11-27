'use client';

import { useConfirmation } from '@/components/confirmation-dialog';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '@/components/app-icon';
import { catalogFetch, jsonBody, money, units, type Product, type Size } from '@/lib/catalog-types';

type Props = { isAdmin: boolean; onChanged: () => void };
type ProductForm = { code: string; name: string; description: string };
const emptyForm: ProductForm = { code: '', name: '', description: '' };

export default function ProductsView({ isAdmin, onChanged }: Props) {
  const { askConfirmation, confirmationDialog } = useConfirmation();
  const [products, setProducts] = useState<Product[]>([]);
  const [sizes, setSizes] = useState<Size[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [filter, setFilter] = useState('');
  const [onlyActive, setOnlyActive] = useState(true);
  const [form, setForm] = useState<ProductForm>({ ...emptyForm });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sizeName, setSizeName] = useState('');
  const [sizeOrder, setSizeOrder] = useState('0');
  const [selectedProduct, setSelectedProduct] = useState('');
  const [selectedSize, setSelectedSize] = useState('');

  const refresh = useCallback(async () => {
    const [foundProducts, foundSizes] = await Promise.all([
      catalogFetch<Product[]>('products'),
      catalogFetch<Size[]>('sizes'),
    ]);
    if (!Array.isArray(foundProducts) || !Array.isArray(foundSizes)) {
      throw new Error('Resposta de cadastros inválida.');
    }
    setProducts(foundProducts);
    setSizes(foundSizes);
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [foundProducts, foundSizes] = await Promise.all([
          catalogFetch<Product[]>('products'), catalogFetch<Size[]>('sizes'),
        ]);
        if (!active) return;
        if (!Array.isArray(foundProducts) || !Array.isArray(foundSizes)) throw new Error('Resposta inválida.');
        setProducts(foundProducts); setSizes(foundSizes);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Falha ao carregar produtos.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const visible = useMemo(() => {
    const query = filter.trim().toLocaleLowerCase('pt-BR');
    return products.filter((product) =>
      (!onlyActive || product.active) &&
      [product.code, product.name, product.description || '', ...(product.variants || []).map((v) => v.size?.name || '')]
        .join(' ').toLocaleLowerCase('pt-BR').includes(query),
    );
  }, [products, filter, onlyActive]);

  const activeCount = products.filter((p) => p.active).length;
  const variantsCount = products.filter((p) => p.active).reduce((total, p) => total + (p.variants || []).filter((v) => v.active && v.size?.active).length, 0);

  function clearMessage() { setError(''); setSuccess(''); }
  function startEdit(product: Product) {
    clearMessage(); setEditingId(product.id);
    setForm({ code: product.code, name: product.name, description: product.description || '' });
  }

  async function submitProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAdmin || saving) return;
    clearMessage();
    if (!form.code.trim() || !form.name.trim()) { setError('Código e nome são obrigatórios.'); return; }
    setSaving(true);
    try {
      const payload = { code: form.code.trim(), name: form.name.trim(), description: form.description.trim() };
      if (editingId) {
        await catalogFetch(`products/${editingId}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
      } else {
        await catalogFetch('products', jsonBody(payload));
      }
      await refresh(); onChanged();
      setSuccess(editingId ? 'Produto atualizado com sucesso.' : 'Produto cadastrado com sucesso.');
      setEditingId(null); setForm({ ...emptyForm });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Erro ao salvar produto.');
    } finally { setSaving(false); }
  }

  async function changeStatus(product: Product) {
    if (!isAdmin || saving) return;
    if (!(await askConfirmation({
      title: product.active ? 'Inativar produto' : 'Reativar produto',
      message: product.active ? 'O produto deixará de aparecer entre as opções disponíveis para novas compras.' : 'O produto voltará a aparecer entre os produtos ativos.',
      confirmLabel: product.active ? 'Inativar produto' : 'Reativar produto',
      tone: product.active ? 'danger' : 'default',
      details: [
        { label: 'Código', value: product.code },
        { label: 'Produto', value: product.name },
      ],
      note: 'O histórico de movimentações e os saldos registrados não serão apagados.',
    }))) return;
    clearMessage(); setSaving(true);
    try {
      await catalogFetch(`products/${product.id}${product.active ? '' : '/activate'}`, {
        method: product.active ? 'DELETE' : 'PATCH',
      });
      await refresh(); onChanged();
      setSuccess(`Produto ${product.active ? 'inativado' : 'reativado'} com sucesso.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o status.');
    } finally { setSaving(false); }
  }

  async function createSize(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!isAdmin || saving) return;
    clearMessage();
    if (!sizeName.trim()) { setError('Informe a numeração.'); return; }
    if (!/^\d+$/.test(sizeOrder) || Number(sizeOrder) > 100000) { setError('A ordem deve ser um número inteiro não negativo.'); return; }
    setSaving(true);
    try {
      await catalogFetch('sizes', jsonBody({ name: sizeName.trim(), sortOrder: Number(sizeOrder) }));
      await refresh(); setSizeName(''); setSizeOrder('0');
      setSuccess('Numeração cadastrada com sucesso.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Erro ao cadastrar numeração.');
    } finally { setSaving(false); }
  }

  async function associateSize(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!isAdmin || saving) return;
    clearMessage();
    if (!selectedProduct || !selectedSize) { setError('Selecione produto e numeração.'); return; }
    const product = products.find((entry) => entry.id === selectedProduct);
    const existing = product?.variants.find((variant) => variant.sizeId === selectedSize);
    if (existing?.active) { setError('Esta numeração já está vinculada ao produto.'); return; }
    setSaving(true);
    try {
      if (existing) {
        await catalogFetch(`variants/${existing.id}/activate`, { method: 'PATCH' });
      } else {
        await catalogFetch('variants', jsonBody({ productId: selectedProduct, sizeId: selectedSize }));
      }
      await refresh(); onChanged(); setSelectedSize('');
      setSuccess('Numeração associada ao produto.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Erro ao associar numeração.');
    } finally { setSaving(false); }
  }

  return (
    <div className="catalog-layout">
      <div className="catalog-metrics">
        <div className="panel catalog-stat"><span>Produtos ativos</span><strong>{units.format(activeCount)}</strong><small>{units.format(products.length)} cadastrados</small></div>
        <div className="panel catalog-stat"><span>Variações ativas</span><strong>{units.format(variantsCount)}</strong><small>Combinações de produto e tamanho</small></div>
        <div className="panel catalog-stat"><span>Numerações ativas</span><strong>{units.format(sizes.filter((size) => size.active).length)}</strong><small>Cadastro compartilhado de tamanhos</small></div>
      </div>

      {error && <div className="catalog-message catalog-error" role="alert">{error}</div>}
      {success && <div className="catalog-message catalog-success" role="status">{success}</div>}

      <section className="panel catalog-table-panel">
        <div className="catalog-panel-header">
          <div><h2>Catálogo de uniformes</h2><p>Produtos reais cadastrados no NestJS e suas numerações associadas.</p></div>
          <button className="small-outline-button" type="button" onClick={() => { setLoading(true); void refresh().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Erro ao atualizar.')).finally(() => setLoading(false)); }}><AppIcon name="clock" size={16}/> Atualizar</button>
        </div>
        <div className="catalog-toolbar">
          <label className="catalog-search"><AppIcon name="search" size={17}/><input aria-label="Buscar produto por código, nome ou numeração" placeholder="Código, descrição ou numeração..." value={filter} onChange={(event) => setFilter(event.target.value)}/></label>
          <label className="catalog-checkbox"><input type="checkbox" checked={onlyActive} onChange={(event) => setOnlyActive(event.target.checked)}/> Somente ativos</label>
        </div>
        <div className="table-scroller">
          <table className="movement-table catalog-table">
            <thead><tr><th>Código</th><th>Produto / descrição</th><th>Numerações</th><th>Custo médio*</th><th>Situação</th><th>Ações</th></tr></thead>
            <tbody>
              {visible.map((product) => {
                const allVariants = product.variants || [];
                const activeVariants = allVariants.filter((v) => v.active);
                return (
                  <tr key={product.id}>
                    <td><strong>{product.code}</strong></td>
                    <td><strong>{product.name}</strong>{product.description && <span className="catalog-secondary">{product.description}</span>}</td>
                    <td><div className="catalog-size-chips">{activeVariants.length ? activeVariants.map((variant) => <span key={variant.id} className="catalog-size-chip" title={`Custo médio: ${money.format(Number(variant.averageCost) || 0)}`}>{variant.size?.name || '—'}</span>) : <span className="catalog-muted">Sem tamanhos ativos</span>}</div></td>
                    <td className="catalog-muted">{activeVariants.length ? 'Por numeração' : '—'}</td>
                    <td><span className={`catalog-status ${product.active ? 'catalog-on' : 'catalog-off'}`}>{product.active ? 'Ativo' : 'Inativo'}</span></td>
                    <td>{isAdmin ? <div className="catalog-row-actions"><button type="button" disabled={saving} onClick={() => startEdit(product)}>Editar</button><button type="button" disabled={saving} onClick={() => void changeStatus(product)}>{product.active ? 'Inativar' : 'Reativar'}</button></div> : <span className="catalog-muted">Consulta</span>}</td>
                  </tr>
                );
              })}
              {visible.length === 0 && <tr><td colSpan={6} className="empty-table">{loading ? 'Carregando produtos...' : 'Nenhum produto encontrado.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="catalog-note">* O custo médio é calculado por produto e numeração após aprovação das compras; não é um preço editável no cadastro.</p>
      </section>

      {isAdmin ? <div className="catalog-forms-grid">
        <section className="panel catalog-form-panel">
          <div className="catalog-panel-header"><div><h2>{editingId ? 'Editar produto' : 'Cadastrar produto'}</h2><p>Código único, nome e descrição.</p></div></div>
          <form className="catalog-form" onSubmit={(event) => void submitProduct(event)}>
            <label>Código do produto<input maxLength={50} required value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))} placeholder="Ex.: UNI002"/></label>
            <label>Nome / descrição curta<input maxLength={150} required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Ex.: Camiseta social"/></label>
            <label>Detalhes (opcional)<textarea maxLength={500} rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} placeholder="Modelo, tecido, observações..."/></label>
            <div className="catalog-form-actions"><button className="filter-apply" type="submit" disabled={saving}>{saving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Cadastrar produto'}</button>{editingId && <button className="filter-clear" type="button" onClick={() => { setEditingId(null); setForm({ ...emptyForm }); }}>Cancelar edição</button>}</div>
          </form>
        </section>
        <div className="catalog-side-forms">
          <section className="panel catalog-form-panel">
            <div className="catalog-panel-header"><div><h2>Cadastrar numeração</h2><p>Ex.: P, M, G, GG, 38, 40.</p></div></div>
            <form className="catalog-form" onSubmit={(event) => void createSize(event)}>
              <div className="catalog-inline-fields"><label>Numeração<input maxLength={30} required value={sizeName} onChange={(event) => setSizeName(event.target.value)} placeholder="Ex.: GG"/></label><label>Ordem<input type="number" min="0" max="100000" step="1" value={sizeOrder} onChange={(event) => setSizeOrder(event.target.value)}/></label></div>
              <button className="filter-apply" type="submit" disabled={saving}>Adicionar numeração</button>
            </form>
          </section>
          <section className="panel catalog-form-panel">
            <div className="catalog-panel-header"><div><h2>Vincular numeração</h2><p>Cria ou reativa a variação de estoque.</p></div></div>
            <form className="catalog-form" onSubmit={(event) => void associateSize(event)}>
              <label>Produto<select required value={selectedProduct} onChange={(event) => setSelectedProduct(event.target.value)}><option value="">Selecione o produto</option>{products.filter((product) => product.active).map((product) => <option key={product.id} value={product.id}>{product.code} · {product.name}</option>)}</select></label>
              <label>Numeração<select required value={selectedSize} onChange={(event) => setSelectedSize(event.target.value)}><option value="">Selecione a numeração</option>{sizes.filter((size) => size.active).map((size) => <option key={size.id} value={size.id}>{size.name}</option>)}</select></label>
              <button className="filter-apply" type="submit" disabled={saving}>Vincular ao produto</button>
            </form>
          </section>
        </div>
      </div> : <div className="catalog-message catalog-tip">Perfil RH: consulta habilitada. Criação e edição de produtos e numerações são exclusivas do administrador.</div>}
      {confirmationDialog}
    </div>
  );
}

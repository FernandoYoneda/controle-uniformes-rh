export type Product = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  active: boolean;
  variants: ProductVariant[];
};

export type Size = {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
};

export type ProductVariant = {
  id: string;
  productId: string;
  sizeId: string;
  active: boolean;
  stockNew: number;
  stockUsed: number;
  stockDiscarded: number;
  averageCost: string | number;
  size: Size;
};

export type StockVariant = ProductVariant & {
  product: Pick<Product, 'id' | 'code' | 'name' | 'active'>;
};

export type StockMovement = {
  id: string;
  variantId: string;
  type: 'PURCHASE' | 'DELIVERY' | 'RETURN' | 'DISCARD' | 'ADJUSTMENT';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  condition: 'NEW' | 'USED';
  quantity: number;
  unitCost: string | number | null;
  notes: string | null;
  createdAt: string;
  product: { code: string; name: string };
  size: { name: string };
};

export const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const units = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export async function catalogFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/catalog/${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
  });
  if (response.status === 401) {
    window.location.replace('/login');
    throw new Error('Sessão encerrada. Faça login novamente.');
  }
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
      ? result.error : 'Não foi possível concluir a solicitação.';
    throw new Error(error);
  }
  return result as T;
}

export function jsonBody(value: Record<string, unknown>): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) };
}

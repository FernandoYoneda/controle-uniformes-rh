/** Contrato dos dados devolvidos por GET /dashboard no NestJS. */
export type DashboardMovements = {
  purchases: number;
  deliveries: number;
  returns: number;
  discards: number;
  adjustments: number;
  purchaseValue: number;
  deliveryValue: number;
  returnValue: number;
  returnedToStockValue: number;
  discardValue: number;
  movementsWithoutCost: number;
};

export type DashboardData = {
  totalNew: number;
  totalUsed: number;
  totalAvailable: number;
  totalDiscarded: number;
  totalValue: number;
  totalVariants: number;
  movements: DashboardMovements;
};

export type DashboardFilter = {
  startDate: string;
  endDate: string;
  storeId: string;
  productId: string;
};

export const EMPTY_FILTERS: DashboardFilter = {
  startDate: '',
  endDate: '',
  storeId: '',
  productId: '',
};

export type FilterOption = { id: string; label: string };

export type RecentMovement = {
  id: string;
  type: 'PURCHASE' | 'DELIVERY' | 'RETURN' | 'DISCARD' | 'ADJUSTMENT';
  quantity: number;
  product: string;
  store: string;
  date: string;
  status: 'APPROVED' | 'REJECTED' | 'PENDING' | 'OTHER';
  returnCondition: 'USED' | 'DISCARDED' | null;
};

const movementKeys: (keyof DashboardMovements)[] = [
  'purchases',
  'deliveries',
  'returns',
  'discards',
  'adjustments',
  'purchaseValue',
  'deliveryValue',
  'returnValue',
  'returnedToStockValue',
  'discardValue',
  'movementsWithoutCost',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Nunca exibe zeros inventados se a API retornar estrutura incompleta ou inválida. */
export function parseDashboardData(payload: unknown): DashboardData | null {
  if (!isRecord(payload) || !isRecord(payload.movements)) return null;

  const stockKeys = [
    'totalNew',
    'totalUsed',
    'totalAvailable',
    'totalDiscarded',
    'totalValue',
    'totalVariants',
  ] as const;

  for (const key of stockKeys) {
    if (typeof payload[key] !== 'number' || !Number.isFinite(payload[key]) || payload[key] < 0) {
      return null;
    }
  }

  for (const key of movementKeys) {
    const value = payload.movements[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      return null;
    }
  }

  return payload as DashboardData;
}

export function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isValidId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function validateDashboardFilters(query: URLSearchParams):
  | { ok: true; params: URLSearchParams }
  | { ok: false; message: string } {
  const known = ['startDate', 'endDate', 'storeId', 'productId'];
  const params = new URLSearchParams();

  for (const key of known) {
    const values = query.getAll(key);
    if (values.length > 1) return { ok: false, message: 'Filtro duplicado.' };
    const value = (values[0] ?? '').trim();
    if (!value) continue;
    if (key.endsWith('Date') && !isValidCalendarDate(value)) {
      return { ok: false, message: 'Data inválida. Use AAAA-MM-DD.' };
    }
    if (key.endsWith('Id') && !isValidId(value)) {
      return { ok: false, message: 'Identificador de filtro inválido.' };
    }
    params.set(key, value);
  }

  const start = params.get('startDate');
  const end = params.get('endDate');
  if (start && end && start > end) {
    return { ok: false, message: 'A data inicial não pode ser posterior à data final.' };
  }

  return { ok: true, params };
}

/** Lida com listas simples ou envelopes de paginação usados pela API. */
export function findArray(input: unknown): unknown[] | null {
  if (Array.isArray(input)) return input;
  if (!isRecord(input)) return null;
  for (const key of ['items', 'data', 'results', 'movements', 'products', 'stores']) {
    const result = input[key];
    if (Array.isArray(result)) return result;
    if (isRecord(result)) {
      for (const inner of ['items', 'data', 'results']) {
        if (Array.isArray(result[inner])) return result[inner];
      }
    }
  }
  return null;
}

export function parseFilterOptions(input: unknown, kind: 'store' | 'product'): FilterOption[] {
  const items = findArray(input);
  if (!items) return [];
  const result: FilterOption[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!isRecord(item) || typeof item.id !== 'string' || !isValidId(item.id) || seen.has(item.id)) continue;
    const name = typeof item.name === 'string' ? item.name.trim() :
      typeof item.description === 'string' ? item.description.trim() : '';
    const code = kind === 'product'
      ? (typeof item.code === 'string' ? item.code.trim() : '')
      : (typeof item.number === 'string' || typeof item.number === 'number' ? String(item.number).trim() : '');
    const label = [code, name].filter(Boolean).join(' · ') || (kind === 'store' ? 'Loja' : 'Produto');
    result.push({ id: item.id, label });
    seen.add(item.id);
  }
  return result.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

export function parseRecentMovements(input: unknown): RecentMovement[] | null {
  const items = findArray(input);
  if (!items) return null;
  const result: RecentMovement[] = [];
  for (const item of items) {
    if (!isRecord(item) || typeof item.id !== 'string' || !isValidId(item.id)) continue;
    const types = ['PURCHASE', 'DELIVERY', 'RETURN', 'DISCARD', 'ADJUSTMENT'];
    if (typeof item.type !== 'string' || !types.includes(item.type)) continue;
    const type = item.type as RecentMovement['type'];
    const variant = isRecord(item.variant) ? item.variant : null;
    const product = variant && isRecord(variant.product) ? variant.product : null;
    const productCode = product && typeof product.code === 'string' ? product.code.trim() : '';
    const productName = product && typeof product.name === 'string' ? product.name.trim() : '';
    const size = variant && isRecord(variant.size) && typeof variant.size.name === 'string'
      ? variant.size.name.trim() : '';
    const productLabel = [productCode, productName, size ? `(${size})` : ''].filter(Boolean).join(' · ');
    const store = type === 'PURCHASE' || type === 'DISCARD'
      ? 'Estoque central'
      : typeof item.storeNameAtMovement === 'string' && item.storeNameAtMovement.trim()
        ? item.storeNameAtMovement.trim()
        : 'Histórico não registrado';
    const status = item.status === 'APPROVED' || item.status === 'REJECTED' || item.status === 'PENDING'
      ? item.status : 'OTHER';
    result.push({
      id: item.id,
      type,
      quantity: typeof item.quantity === 'number' && Number.isFinite(item.quantity) ? item.quantity : 0,
      product: productLabel || 'Produto não informado',
      store,
      date: typeof item.createdAt === 'string' ? item.createdAt : '',
      status,
      returnCondition: item.returnCondition === 'USED' || item.returnCondition === 'DISCARDED'
        ? item.returnCondition : null,
    });
  }
  return result.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
}

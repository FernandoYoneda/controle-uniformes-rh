export type MovementCondition = 'NEW' | 'USED';
export type MovementReturnCondition = 'USED' | 'DISCARDED';
export type MovementReason = 'ADMISSION' | 'REPLACEMENT';

export type WorkflowMovement = {
  id: string;
  employeeId: string | null;
  variantId: string;
  serviceBatchId: string | null;
  type: 'DELIVERY' | 'RETURN';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  condition: MovementCondition;
  quantity: number;
  deliveryReason: MovementReason | null;
  sourceDeliveryId: string | null;
  returnCondition: MovementReturnCondition | null;
  unitCost: string | number | null;
  notes: string | null;
  createdAt: string;
  storeNumberAtMovement: string | null;
  storeNameAtMovement: string | null;
  product: { code: string; name: string; active: boolean };
  size: { name: string; active: boolean };
  variantActive: boolean;
};

export type WorkflowBatch = {
  id: string;
  type: 'DELIVERY' | 'RETURN';
  employeeId: string;
  createdAt: string;
  storeNumber: string | null;
  storeName: string | null;
  notes: string | null;
  movements: WorkflowMovement[];
};

export function balanceForDelivery(delivery: WorkflowMovement, movements: WorkflowMovement[]): number {
  if (delivery.type !== 'DELIVERY' || delivery.status !== 'APPROVED') return 0;
  const returned = movements
    .filter((movement) => movement.type === 'RETURN' && movement.status === 'APPROVED' && movement.sourceDeliveryId === delivery.id)
    .reduce((sum, movement) => sum + movement.quantity, 0);
  return Math.max(0, delivery.quantity - returned);
}

export function localMovementDate(date: string): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  }).format(parsed);
}

export async function workflowFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/workflow/${path}`, {
    credentials: 'same-origin', cache: 'no-store', ...init,
  });
  if (response.status === 401) {
    window.location.replace('/login');
    throw new Error('Sua sessão expirou. Entre novamente.');
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
      ? body.error : 'Não foi possível concluir a operação.';
    throw new Error(message);
  }
  return body as T;
}

export async function downloadMovementReceipt(id: string, kind: 'delivery' | 'return'): Promise<void> {
  const response = await fetch(`/api/workflow/receipts/${encodeURIComponent(id)}/${kind}`, {
    credentials: 'same-origin', cache: 'no-store',
  });
  if (response.status === 401) {
    window.location.replace('/login');
    throw new Error('Sua sessão expirou. Entre novamente.');
  }
  if (!response.ok || !(response.headers.get('content-type') || '').includes('application/pdf')) {
    const result: unknown = await response.json().catch(() => null);
    const message = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
      ? result.error : 'Não foi possível gerar o comprovante PDF.';
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `comprovante-${kind === 'delivery' ? 'entrega' : 'devolucao'}-${id}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function downloadBatchReceipt(id: string, kind: 'delivery' | 'return'): Promise<void> {
  const response = await fetch(`/api/workflow/batches/${encodeURIComponent(id)}/${kind}`, {
    credentials: 'same-origin', cache: 'no-store',
  });
  if (response.status === 401) {
    window.location.replace('/login');
    throw new Error('Sua sessão expirou. Entre novamente.');
  }
  if (!response.ok || !(response.headers.get('content-type') || '').includes('application/pdf')) {
    const result: unknown = await response.json().catch(() => null);
    const message = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
      ? result.error : 'Não foi possível gerar o termo único.';
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `termo-${kind === 'delivery' ? 'entrega' : 'devolucao'}-${id}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

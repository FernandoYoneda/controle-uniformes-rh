export type Store = {
  id: string;
  number: string;
  name: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Employee = {
  id: string;
  registration: string;
  name: string;
  hireDate: string;
  dismissalDate: string | null;
  storeId: string;
  store: Store;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ImportRow = {
  row: number;
  errors: string[];
  number?: string;
  name?: string;
  registration?: string;
  hireDate?: string;
  storeNumber?: string;
};

export type ImportPreview = {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: ImportRow[];
};

export type ImportConfirmation = {
  message: string;
  totalRows: number;
  imported: number;
  rejected: number;
};

export type DirectoryResource = 'stores' | 'employees';

function errorMessage(result: unknown): string {
  if (result && typeof result === 'object' && 'error' in result && typeof result.error === 'string') {
    return result.error;
  }
  return 'Não foi possível concluir a solicitação.';
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 401) {
    window.location.replace('/login');
    throw new Error('Sua sessão expirou. Entre novamente.');
  }
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorMessage(result));
  if (result === null) throw new Error('Resposta vazia do servidor.');
  return result as T;
}

export async function directoryFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/directory/${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
  });
  return parseResponse<T>(response);
}

export function directoryJson(method: 'POST' | 'PATCH' | 'DELETE', data: Record<string, unknown>): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
}

export async function directoryUpload<T>(resource: DirectoryResource, phase: 'preview' | 'confirm', file: File): Promise<T> {
  const form = new FormData();
  form.append('file', file, file.name);
  const response = await fetch(`/api/directory/${resource}/import/${phase}`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    body: form,
  });
  return parseResponse<T>(response);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const iso = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function isoDate(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : '';
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

import { useEffect, useRef, useState } from 'react';
import { directoryFetch } from '@/lib/directory-types';

type Transfer = {
  id: string;
  fromStoreNumber: string;
  fromStoreName: string;
  toStoreNumber: string;
  toStoreName: string;
  performedByName: string;
  createdAt: string;
};

type HistoryState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; transfers: Transfer[] };

const transferDateTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function formatTransferDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : transferDateTime.format(date);
}

export default function EmployeeTransferHistory({
  employeeId,
  employeeName,
  onClose,
}: {
  employeeId: string;
  employeeName: string;
  onClose: () => void;
}) {
  const [history, setHistory] = useState<HistoryState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const request = new AbortController();

    async function load() {
      try {
        const transfers = await directoryFetch<Transfer[]>(
          `employees/${encodeURIComponent(employeeId)}/transfers`,
          { signal: request.signal },
        );
        if (!Array.isArray(transfers)) throw new Error('A API não retornou uma lista de transferências.');
        if (!request.signal.aborted) setHistory({ status: 'ready', transfers });
      } catch (cause) {
        if (!request.signal.aborted) {
          setHistory({
            status: 'error',
            message: cause instanceof Error ? cause.message : 'Não foi possível carregar o histórico.',
          });
        }
      }
    }

    void load();
    return () => request.abort();
  }, [employeeId, attempt]);

  const panelId = `employee-transfers-${employeeId}`;

  return (
    <dialog
      ref={dialogRef}
      className="cb-confirm"
      aria-labelledby={`${panelId}-title`}
      onClose={onClose}
    >
      <div className="cb-confirm-header">
        <span className="cb-confirm-brand">CASABELLA <span>· Colaboradores</span></span>
        <button
          className="cb-confirm-cancel"
          type="button"
          autoFocus
          onClick={() => dialogRef.current?.close()}
        >
          Fechar
        </button>
      </div>
      <div className="cb-confirm-body max-h-[60vh] overflow-y-auto">
        <h2 id={`${panelId}-title`}>Histórico de transferências</h2>
        <p>{employeeName}</p>
      {history.status === 'loading' && <p className="catalog-muted mt-2" role="status">Carregando histórico...</p>}
      {history.status === 'error' && (
        <div className="mt-2">
          <p role="alert">{history.message}</p>
          <button
            type="button"
            className="small-outline-button mt-2"
            onClick={() => {
              setHistory({ status: 'loading' });
              setAttempt((current) => current + 1);
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}
      {history.status === 'ready' && (history.transfers.length === 0 ? (
        <p className="catalog-muted mt-2" role="status">Nenhuma transferência registrada.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {history.transfers.map((transfer) => (
            <li key={transfer.id} className="rounded-lg border border-[var(--border-strong)] p-3">
              <dl className="grid grid-cols-2 gap-3 break-words">
                <div><dt className="catalog-muted">Data e hora (Brasília)</dt><dd>{formatTransferDate(transfer.createdAt)}</dd></div>
                <div><dt className="catalog-muted">Loja de origem</dt><dd>{transfer.fromStoreNumber} — {transfer.fromStoreName}</dd></div>
                <div><dt className="catalog-muted">Loja de destino</dt><dd>{transfer.toStoreNumber} — {transfer.toStoreName}</dd></div>
                <div><dt className="catalog-muted">Responsável</dt><dd>{transfer.performedByName}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      ))}
      </div>
    </dialog>
  );
}

'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AppIcon } from '@/components/app-icon';

export type ConfirmationOptions = {
  title: string;
  message: string;
  note?: string;
  confirmLabel: string;
  tone?: 'default' | 'danger';
  details?: ReadonlyArray<{ label: string; value: string }>;
};

/**
 * Confirmacao visual compartilhada. Uma acao so continua apos a confirmacao explicita.
 * Usa dialog.showModal para bloquear interacoes fora do modal e respeitar o foco do teclado.
 */
export function useConfirmation() {
  const [options, setOptions] = useState<ConfirmationOptions | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resolveRef = useRef<((approved: boolean) => void) | null>(null);
  const titleId = useId();
  const messageId = useId();

  const finish = useCallback((approved: boolean) => {
    const resolve = resolveRef.current;
    if (!resolve) return;
    resolveRef.current = null;
    dialogRef.current?.close();
    setOptions(null);
    resolve(approved);
  }, []);

  const askConfirmation = useCallback((request: ConfirmationOptions): Promise<boolean> => {
    if (resolveRef.current) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
      setOptions(request);
    });
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (options && dialog && !dialog.open) dialog.showModal();
  }, [options]);

  useEffect(() => () => {
    const pending = resolveRef.current;
    resolveRef.current = null;
    pending?.(false);
  }, []);

  const confirmationDialog = (
    <dialog
      ref={dialogRef}
      className={`cb-confirm ${options?.tone === 'danger' ? 'cb-confirm-danger' : ''}`}
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={(event) => { event.preventDefault(); finish(false); }}
      onClose={() => finish(false)}
    >
      {options && (
        <div className="cb-confirm-content">
          <div className="cb-confirm-header">
            <span className="cb-confirm-brand"><AppIcon name="shield" size={14}/> CASABELLA <span>· Confirmação</span></span>
            <button type="button" className="cb-confirm-close" aria-label="Fechar confirmação" onClick={() => finish(false)}><AppIcon name="close" size={18}/></button>
          </div>
          <div className="cb-confirm-body">
            <span className="cb-confirm-symbol"><AppIcon name={options.tone === 'danger' ? 'trash' : 'shield'} size={24}/></span>
            <h2 id={titleId}>{options.title}</h2>
            <p id={messageId}>{options.message}</p>
            {options.details && options.details.length > 0 && (
              <dl className="cb-confirm-facts">
                {options.details.map((detail, index) => (
                  <div className="cb-confirm-fact" key={`${detail.label}-${index}`}>
                    <dt>{detail.label}</dt><dd>{detail.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {options.note && <div className="cb-confirm-note"><AppIcon name="shield" size={16}/><span>{options.note}</span></div>}
          </div>
          <div className="cb-confirm-footer">
            <button type="button" className="cb-confirm-cancel" autoFocus onClick={() => finish(false)}>Cancelar</button>
            <button type="button" className="cb-confirm-accept" onClick={() => finish(true)}><AppIcon name="check" size={16}/>{options.confirmLabel}</button>
          </div>
        </div>
      )}
    </dialog>
  );

  return { askConfirmation, confirmationDialog };
}

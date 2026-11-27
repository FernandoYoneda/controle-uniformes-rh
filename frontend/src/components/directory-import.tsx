'use client';

import { useConfirmation } from '@/components/confirmation-dialog';

import { useState } from 'react';
import { directoryUpload, type DirectoryResource, type ImportConfirmation, type ImportPreview } from '@/lib/directory-types';

type Props = {
  resource: DirectoryResource;
  canImport: boolean;
  onImported: () => Promise<void>;
};

export default function DirectoryImport({ resource, canImport, onImported }: Props) {
  const { askConfirmation, confirmationDialog } = useConfirmation();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const stores = resource === 'stores';

  function chooseFile(next: File | null) {
    setFile(next);
    setPreview(null);
    setError('');
    setSuccess('');
  }

  async function runPreview() {
    if (!file || busy || !canImport) return;
    if (!file.name.toLowerCase().endsWith('.xlsx') || !file.size || file.size > 5 * 1024 * 1024) {
      setError('Selecione um arquivo .xlsx de até 5 MB.');
      return;
    }
    setBusy(true); setError(''); setSuccess(''); setPreview(null);
    try {
      const result = await directoryUpload<ImportPreview>(resource, 'preview', file);
      if (!Array.isArray(result.rows) || !Number.isInteger(result.totalRows)) throw new Error('Prévia inválida retornada pelo backend.');
      setPreview(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível validar a planilha.');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!canImport || !file || !preview || busy || preview.totalRows < 1 || preview.invalidRows > 0) return;
    if (!(await askConfirmation({
      title: 'Confirmar importação Excel',
      message: 'Todos os registros da prévia serão enviados para cadastro no sistema.',
      confirmLabel: 'Importar registros',
      details: [
        { label: 'Tipo', value: stores ? 'Lojas' : 'Colaboradores' },
        { label: 'Arquivo', value: file.name },
        { label: 'Registros válidos', value: String(preview.validRows) },
        { label: 'Registros com erros', value: String(preview.invalidRows) },
      ],
      note: 'A importação criará registros no PostgreSQL. Confirme apenas se os dados estiverem corretos.',
    }))) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      const result = await directoryUpload<ImportConfirmation>(resource, 'confirm', file);
      setSuccess(`${result.imported} registro(s) importado(s) com sucesso.`);
      setPreview(null); setFile(null);
      await onImported();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Importação não realizada.');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  if (!canImport) return null;

  return (
    <>
    <section className="panel catalog-form-panel directory-import-panel">
      <div className="catalog-panel-header">
        <div>
          <h2>Importação Excel com prévia</h2>
          <p>Valide todos os registros antes de importar. A prévia não altera o banco de dados.</p>
        </div>
      </div>
      <p className="catalog-note">
        Primeira linha obrigatória: {stores ? <strong>Número da Loja · Nome da Loja</strong> : <strong>Matrícula · Nome · Data de Admissão · Número da Loja</strong>}.
        {!stores && ' Datas em DD/MM/AAAA ou AAAA-MM-DD. Cadastre as lojas antes dos colaboradores.'}
        {' '}Identificadores com zeros à esquerda devem ser células de texto no Excel.
      </p>
      <div className="catalog-form">
        <label>Arquivo Excel (.xlsx, até 5 MB)
          <input type="file" accept=".xlsx" disabled={busy} onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} />
        </label>
        <div className="catalog-form-actions">
          <button className="filter-apply" type="button" disabled={!file || busy} onClick={() => void runPreview()}>
            {busy ? 'Processando...' : 'Validar planilha'}
          </button>
          {file && <button className="filter-clear" type="button" disabled={busy} onClick={() => chooseFile(null)}>Limpar seleção</button>}
        </div>
      </div>
      {error && <div className="catalog-message catalog-error" role="alert">{error}</div>}
      {success && <div className="catalog-message catalog-success" role="status">{success}</div>}
      {preview && (
        <div className="directory-import-preview">
          <div className="directory-import-counts">
            <span>Linhas: <b>{preview.totalRows}</b></span>
            <span>Válidas: <b>{preview.validRows}</b></span>
            <span>Com erros: <b>{preview.invalidRows}</b></span>
          </div>
          {preview.invalidRows > 0 && <p className="catalog-message catalog-error" role="alert">Corrija os erros e valide novamente. A importação completa foi bloqueada.</p>}
          <div className="table-scroller">
            <table className="movement-table catalog-table directory-preview-table">
              <thead><tr><th>Linha</th><th>{stores ? 'Número' : 'Matrícula'}</th><th>Nome</th><th>{stores ? 'Situação' : 'Loja'}</th><th>Validação</th></tr></thead>
              <tbody>
                {preview.rows.slice(0, 30).map((row) => (
                  <tr key={row.row}>
                    <td>{row.row}</td>
                    <td>{stores ? row.number : row.registration}</td>
                    <td>{row.name}</td>
                    <td>{stores ? 'Cadastro' : row.storeNumber}</td>
                    <td className={row.errors.length ? 'directory-error-text' : 'directory-ok-text'}>{row.errors.length ? row.errors.join(' ') : 'Válida'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.rows.length > 30 && <p className="catalog-note">Prévia limitada a 30 linhas nesta tela; todas as {preview.totalRows} linhas foram verificadas pelo servidor.</p>}
          <div className="catalog-form-actions">
            <button className="filter-apply" type="button" onClick={() => void confirm()}
              disabled={busy || preview.invalidRows !== 0 || preview.totalRows === 0}>
              Confirmar importação de {preview.validRows} registro(s)
            </button>
          </div>
        </div>
      )}
    </section>
    {confirmationDialog}
    </>
  );
}

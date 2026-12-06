import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../services/apiFetch';
import { Button } from '../ui';

interface ImportSection { created: number; skipped: string[] }
interface ImportReport {
  dryRun: boolean;
  tasks: ImportSection; rewards: ImportSection; punishments: ImportSection; categories: ImportSection;
}

const LABELS: Array<[keyof Omit<ImportReport, 'dryRun'>, string]> = [
  ['tasks', 'Tareas'], ['rewards', 'Recompensas'], ['punishments', 'Castigos'], ['categories', 'Categorías'],
];
const MAX_FILE_BYTES = 1_000_000;

/** Exportar la configuración a un JSON y volver a importarla (sin ids ni historial; nunca pisa lo existente). */
export function TemplatesPanel() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [payload, setPayload] = useState<unknown>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ImportReport | null>(null);
  const [done, setDone] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setPayload(null); setPreview(null); setFileName('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleExport = async () => {
    setError(null); setBusy(true);
    try {
      const data = await apiFetch<unknown>('/api/templates/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'chichirutinas-configuracion.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('No pudimos exportar la configuración. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (file: File | undefined) => {
    setError(null); setDone(null); setPreview(null); setPayload(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setError('El archivo es demasiado grande (máximo 1 MB).'); return; }
    let json: unknown;
    try {
      json = JSON.parse(await file.text());
    } catch {
      setError('El archivo no es un JSON válido.');
      return;
    }
    setBusy(true);
    try {
      const report = await apiFetch<ImportReport>('/api/templates/import?dryRun=1', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json),
      });
      setPayload(json); setFileName(file.name); setPreview(report);
    } catch {
      setError('Ese archivo no es una configuración válida de ChichiRutinas.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!payload) return;
    setError(null); setBusy(true);
    try {
      const report = await apiFetch<ImportReport>('/api/templates/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      setDone(report);
      reset();
      await queryClient.invalidateQueries();
    } catch {
      setError('No pudimos importar la configuración. No se cambió nada.');
    } finally {
      setBusy(false);
    }
  };

  const summary = (r: ImportReport) => (
    <ul className="text-sm text-gray-700 space-y-1">
      {LABELS.map(([key, label]) => (
        <li key={key}>
          <strong>{label}:</strong> {r[key].created} {r.dryRun ? 'nuevas' : 'creadas'}
          {r[key].skipped.length > 0 && (
            <span className="text-gray-500"> · {r[key].skipped.length} ya existían y se omiten ({r[key].skipped.slice(0, 5).join(', ')}{r[key].skipped.length > 5 ? '…' : ''})</span>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-labelledby="templates-title" className="bg-white rounded-2xl border border-gray-200 p-4 space-y-4">
      <div>
        <h2 id="templates-title" className="text-base font-semibold text-gray-800">Exportar e importar configuración</h2>
        <p className="text-sm text-gray-600">
          El archivo incluye tareas, recompensas, castigos y categorías. No lleva monedas, historial ni datos personales.
          Al importar, lo que ya existe (mismo nombre) se conserva tal cual.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => void handleExport()} disabled={busy}>Exportar mi configuración</Button>
        <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>Importar…</Button>
        <input
          ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1}
          aria-label="Archivo de configuración a importar"
          onChange={e => void handleFile(e.target.files?.[0])}
        />
      </div>

      {error && <p role="alert" className="text-sm text-amber-800 bg-amber-50 rounded-xl p-3">{error}</p>}

      {preview && (
        <div className="bg-indigo-50 rounded-xl p-3 space-y-3" aria-live="polite">
          <p className="text-sm font-semibold text-indigo-900">Vista previa de «{fileName}»</p>
          {summary(preview)}
          <div className="flex gap-3">
            <Button onClick={() => void handleConfirm()} loading={busy}>Confirmar importación</Button>
            <Button variant="ghost" onClick={reset} disabled={busy}>Cancelar</Button>
          </div>
        </div>
      )}

      {done && (
        <div className="bg-green-50 rounded-xl p-3 space-y-2" role="status">
          <p className="text-sm font-semibold text-green-900">Importación lista</p>
          {summary(done)}
        </div>
      )}
    </section>
  );
}

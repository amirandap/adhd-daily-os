import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { motion } from 'framer-motion';
import { useModalA11y } from '../hooks/useModalA11y';
import { Button, IconButton } from './ui';
import { Calendar, Save, X, AlertCircle, CheckCircle, Upload } from 'lucide-react';
import { useICSCalendar } from '../hooks/useICSCalendar';
import { MAX_ICS_BYTES } from '../services/icsCalendar.service';

interface CalendarConfigProps { isOpen: boolean; onClose: () => void }

export function CalendarConfig({ isOpen, onClose }: CalendarConfigProps) {
  const { setFeedUrl, disconnectCalendar, importCalendar, sourceMode, isConfigured } = useICSCalendar();
  const [inputUrl, setInputUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) setInputUrl('');
  }, [isOpen]);
  useEffect(() => {
    setError(null); setSuccess(null);
  }, [isOpen]);

  const connect = async (load: () => Promise<void>, message: string) => {
    setSaving(true); setError(null); setSuccess(null);
    try { await load(); setSuccess(message); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo conectar el calendario.'); }
    finally { setSaving(false); }
  };
  const handleSave = () => {
    if (!inputUrl.trim()) { setError('Ingresa una URL HTTPS o webcal.'); return; }
    void connect(() => setFeedUrl(inputUrl.trim()), 'Calendario conectado y cargado correctamente.');
  };
  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_ICS_BYTES) { setError('El archivo supera el límite de 2 MB.'); return; }
    await connect(async () => importCalendar(await file.text()), 'Archivo importado y guardado para este perfil.');
  };

  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen, onClose: saving ? undefined : onClose });
  if (!isOpen) return null;
  return <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
    className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-modal p-4">
    <motion.div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="calendar-config-title"
      initial={{ scale: 0.95 }} animate={{ scale: 1 }}
      className="bg-white rounded-3xl shadow-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-6">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <Calendar size={26} className="text-purple-600" />
          <h2 id="calendar-config-title" className="text-xl font-bold text-gray-900">Conectar calendario</h2>
        </div>
        <IconButton label="Cerrar configuración" onClick={onClose} disabled={saving}>
          <X size={20} aria-hidden="true" />
        </IconButton>
      </div>
      <p className="text-sm text-gray-600 mb-5">Conecta el calendario de este perfil para usar sus eventos en los bloques de rutina. El servidor lee la dirección y la actualiza solo; si cancelas un evento en el calendario, la rutina lo refleja.</p>
      <label htmlFor="calendar-feed-url" className="block text-sm font-medium text-gray-700 mb-2">URL iCalendar</label>
      <input id="calendar-feed-url" type="text" autoComplete="off" spellCheck={false}
        value={inputUrl} onChange={event => setInputUrl(event.target.value)} disabled={saving}
        placeholder="https://… o webcal://…"
        className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-hidden" />
      <p className="text-xs text-gray-500 mt-2">La dirección se guarda en el servidor y no se muestra de nuevo. Una dirección secreta da acceso a todo el calendario: compártela solo con personas de confianza.</p>
      <Button fullWidth className="mt-4" onClick={handleSave} disabled={saving} leftIcon={<Save size={18} aria-hidden="true" />}>
        {saving ? 'Cargando…' : 'Conectar URL'}
      </Button>
      <div className="my-5 border-t border-gray-100" />
      <p className="text-sm font-medium text-gray-800">También puedes importar un archivo .ics</p>
      <p className="text-xs text-gray-500 mt-1">Úsalo si el proveedor bloquea la conexión (CORS). Es una copia local de hasta 2 MB; vuelve a importarla cuando cambie el calendario.</p>
      <input ref={fileInput} type="file" accept=".ics,text/calendar" onChange={handleFile} disabled={saving} className="hidden" />
      <Button variant="secondary" fullWidth className="mt-3" onClick={() => fileInput.current?.click()} disabled={saving} leftIcon={<Upload size={18} aria-hidden="true" />}>
        Importar archivo .ics
      </Button>
      {isConfigured && !success && <p className="mt-4 text-sm text-gray-600">Fuente actual: {sourceMode === 'file' ? 'archivo importado' : 'URL conectada en el servidor'}. Se conserva si una nueva conexión falla.</p>}
      {sourceMode === 'server' && <Button variant="secondary" fullWidth className="mt-3 text-red-700!" onClick={() => void connect(disconnectCalendar, 'Calendario desconectado.')} disabled={saving}>Desconectar calendario</Button>}
      {error && <div role="alert" className="mt-4 flex items-start gap-2 p-3 bg-red-50 text-red-800 rounded-xl text-sm"><AlertCircle size={18} className="shrink-0" />{error}</div>}
      {success && <div role="status" className="mt-4 flex items-start gap-2 p-3 bg-green-50 text-green-800 rounded-xl text-sm"><CheckCircle size={18} className="shrink-0" />{success}</div>}
      <Button variant="ghost" fullWidth className="mt-5" onClick={onClose} disabled={saving}>Listo</Button>
    </motion.div>
  </motion.div>;
}

/**
 * SupermercadoAdminView
 * Pantalla de administración de pedidos (ciclos de supermercado).
 * Permite ver todos los ciclos y hacer snooze/unsnooze de recordatorios.
 */
import { useEffect, useId, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, BellOff, Bell, RefreshCw, Clock, ShoppingCart, Package, CheckCircle, AlarmClock } from 'lucide-react';
import { apiFetch } from './supermercado/api';
import { useModalA11y } from '../hooks/useModalA11y';
import { LoadingState, EmptyState, ErrorState } from './ui';
import { Logger } from '../utils/logger';
import { mutationErrorToast } from '../services/mutationErrorToast.service';

// ─── Types ──────────────────────────────────────────────────
type CycleStatus = 'DRAFT' | 'PENDING_ORDER' | 'ORDERED' | 'RECEIVING' | 'CLOSED';

interface Cycle {
  id: number;
  status: CycleStatus;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  statusChangedAt: string | null;
  lastReminderAt: string | null;
  snoozedUntil: string | null;
}

// ─── API helpers ─────────────────────────────────────────────

// ─── Status config ────────────────────────────────────────────
const STATUS_INFO: Record<CycleStatus, { label: string; color: string; icon: React.ReactNode; bg: string }> = {
  DRAFT: {
    label: 'Borrador',
    color: 'text-yellow-700',
    bg: 'bg-yellow-50 border-yellow-200',
    icon: <ShoppingCart size={16} />,
  },
  PENDING_ORDER: {
    label: 'Pendiente de pedido',
    color: 'text-orange-700',
    bg: 'bg-orange-50 border-orange-200',
    icon: <Clock size={16} />,
  },
  ORDERED: {
    label: 'Pedido realizado',
    color: 'text-blue-700',
    bg: 'bg-blue-50 border-blue-200',
    icon: <Package size={16} />,
  },
  RECEIVING: {
    label: 'Recibiendo',
    color: 'text-purple-700',
    bg: 'bg-purple-50 border-purple-200',
    icon: <Package size={16} />,
  },
  CLOSED: {
    label: 'Cerrado',
    color: 'text-gray-500',
    bg: 'bg-gray-50 border-gray-200',
    icon: <CheckCircle size={16} />,
  },
};

// ─── Helpers ──────────────────────────────────────────────────
function formatDate(val: string | null): string {
  if (!val) return '—';
  return new Date(val + (val.endsWith('Z') ? '' : 'Z')).toLocaleString('es-DO', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
    timeZone: 'America/Santo_Domingo',
  });
}

function isSnoozed(cycle: Cycle): boolean {
  if (!cycle.snoozedUntil) return false;
  return new Date(cycle.snoozedUntil + (cycle.snoozedUntil.endsWith('Z') ? '' : 'Z')) > new Date();
}

function snoozeRemainingLabel(cycle: Cycle): string {
  if (!cycle.snoozedUntil) return '';
  const end = new Date(cycle.snoozedUntil + (cycle.snoozedUntil.endsWith('Z') ? '' : 'Z'));
  const diff = end.getTime() - Date.now();
  if (diff <= 0) return 'Finalizado';
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  if (h > 0) return `${h}h ${m}m restantes`;
  return `${m}m restantes`;
}

// ─── Snooze Modal ──────────────────────────────────────────────
interface SnoozeModalProps {
  cycle: Cycle;
  onClose: () => void;
  onSnoozed: (updated: Cycle) => void;
}

function SnoozeModal({ cycle, onClose, onSnoozed }: SnoozeModalProps) {
  const [days, setDays] = useState(0);
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(30);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titleId = useId();
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: true, onClose });
  const totalMinutes = days * 1440 + hours * 60 + minutes;

  async function handleSnooze() {
    if (totalMinutes <= 0) { setError('Ingresa un tiempo mayor a 0'); return; }
    setSaving(true);
    setError(null);
    try {
      const updated = await apiFetch(`/cycle/${cycle.id}/snooze`, {
        method: 'POST',
        body: JSON.stringify({ minutes: totalMinutes }),
      });
      onSnoozed(updated);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div
      className="fixed inset-0 z-modal flex items-center justify-center bg-slate-900/50 p-4"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 max-h-[90dvh] overflow-y-auto"
        initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 mb-5">
          <div className="text-3xl">😴</div>
          <div>
            <h2 id={titleId} className="text-lg font-bold text-gray-800">Pausar recordatorios</h2>
            <p className="text-sm text-gray-500">Ciclo #{cycle.id} · {STATUS_INFO[cycle.status].label}</p>
          </div>
        </div>

        <p className="text-sm text-gray-600 mb-4">
          No se enviarán recordatorios de WhatsApp durante el tiempo especificado.
        </p>

        {/* Time inputs */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            { label: 'Días', val: days, set: setDays, max: 30 },
            { label: 'Horas', val: hours, set: setHours, max: 23 },
            { label: 'Minutos', val: minutes, set: setMinutes, max: 59 },
          ].map(({ label, val, set, max }) => (
            <div key={label} className="flex flex-col items-center gap-1">
              <label htmlFor={`sm-admin-timer-${label}`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</label>
              <input
                id={`sm-admin-timer-${label}`}
                type="number"
                min={0}
                max={max}
                value={val}
                onChange={e => set(Math.max(0, Math.min(max, parseInt(e.target.value) || 0)))}
                className="w-full text-center text-2xl font-bold border-2 border-gray-200 rounded-xl py-2
                           focus:border-indigo-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              />
            </div>
          ))}
        </div>

        {/* Preset buttons */}
        <div className="flex gap-2 flex-wrap mb-5">
          {[
            { label: '30 min', d: 0, h: 0, m: 30 },
            { label: '1 hora', d: 0, h: 1, m: 0 },
            { label: '3 horas', d: 0, h: 3, m: 0 },
            { label: '1 día', d: 1, h: 0, m: 0 },
            { label: '3 días', d: 3, h: 0, m: 0 },
          ].map(({ label, d, h, m }) => (
            <button
              key={label}
              onClick={() => { setDays(d); setHours(h); setMinutes(m); }}
              className="px-3 py-1 text-xs rounded-full border border-indigo-200 text-indigo-600
                         hover:bg-indigo-50 transition-colors font-medium"
            >
              {label}
            </button>
          ))}
        </div>

        {totalMinutes > 0 && (
          <p className="text-xs text-center text-gray-500 mb-4">
            ⏰ Pausa hasta <strong>{new Date(Date.now() + totalMinutes * 60_000).toLocaleString('es-DO', {
              day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true,
              timeZone: 'America/Santo_Domingo',
            })}</strong>
          </p>
        )}

        {error && <p className="text-sm text-red-600 text-center mb-3">{error}</p>}

        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-semibold text-sm hover:bg-gray-50">
            Cancelar
          </button>
          <button
            onClick={handleSnooze}
            disabled={saving || totalMinutes <= 0}
            className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm
                       hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <BellOff size={14} />}
            Pausar
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Cycle Card ───────────────────────────────────────────────
interface CycleCardProps {
  cycle: Cycle;
  onSnooze: (c: Cycle) => void;
  onUnsnooze: (c: Cycle) => void;
  onUpdate: (c: Cycle) => void;
}

function CycleCard({ cycle, onSnooze, onUnsnooze: _onUnsnooze, onUpdate }: CycleCardProps) {
  const [unsnoozing, setUnsnoozing] = useState(false);
  const snoozed = isSnoozed(cycle);
  const info = STATUS_INFO[cycle.status];
  const isActive = cycle.status !== 'CLOSED';

  async function handleUnsnooze() {
    setUnsnoozing(true);
    try {
      const updated = await apiFetch(`/cycle/${cycle.id}/snooze`, {
        method: 'POST',
        body: JSON.stringify({ minutes: 0 }),
      });
      onUpdate(updated);
    } catch (e) {
      Logger.error('Failed to unsnooze', e);
      mutationErrorToast.notify('No se pudo reactivar el producto. Inténtalo de nuevo.');
    } finally {
      setUnsnoozing(false);
    }
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-2xl border-2 p-4 ${info.bg} ${snoozed ? 'opacity-60' : ''} transition-opacity`}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <span className={`${info.color} flex-shrink-0`}>{info.icon}</span>
          <div>
            <span className={`text-sm font-bold ${info.color}`}>{info.label}</span>
            <span className="ml-2 text-xs text-gray-400">#{cycle.id}</span>
          </div>
        </div>

        {/* Snooze badge */}
        {snoozed && (
          <span className="flex items-center gap-1 bg-indigo-100 text-indigo-700 text-xs font-semibold px-2 py-1 rounded-full">
            <BellOff size={11} />
            {snoozeRemainingLabel(cycle)}
          </span>
        )}
        {!snoozed && cycle.snoozedUntil && (
          <span className="flex items-center gap-1 bg-gray-100 text-gray-500 text-xs px-2 py-1 rounded-full">
            <Bell size={11} /> Activo
          </span>
        )}
      </div>

      {/* Date grid */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 mb-4 text-xs">
        <div>
          <span className="text-gray-400 font-medium">Creado</span>
          <p className="text-gray-700 font-semibold leading-tight">{formatDate(cycle.createdAt)}</p>
        </div>
        <div>
          <span className="text-gray-400 font-medium">Último cambio</span>
          <p className="text-gray-700 font-semibold leading-tight">{formatDate(cycle.statusChangedAt)}</p>
        </div>
        <div>
          <span className="text-gray-400 font-medium">Último recordatorio</span>
          <p className="text-gray-700 font-semibold leading-tight">{formatDate(cycle.lastReminderAt)}</p>
        </div>
        {cycle.snoozedUntil && (
          <div>
            <span className={`font-medium ${snoozed ? 'text-indigo-500' : 'text-gray-400'}`}>
              {snoozed ? 'Pausado hasta' : 'Pausa expirada'}
            </span>
            <p className={`font-semibold leading-tight ${snoozed ? 'text-indigo-700' : 'text-gray-400 line-through'}`}>
              {formatDate(cycle.snoozedUntil)}
            </p>
          </div>
        )}
        {cycle.closedAt && (
          <div>
            <span className="text-gray-400 font-medium">Cerrado</span>
            <p className="text-gray-700 font-semibold leading-tight">{formatDate(cycle.closedAt)}</p>
          </div>
        )}
      </div>

      {/* Actions — only for non-closed cycles */}
      {isActive && (
        <div className="flex gap-2">
          {snoozed ? (
            <button
              onClick={handleUnsnooze}
              disabled={unsnoozing}
              className="flex items-center gap-1.5 px-3 min-h-11 rounded-lg bg-white border border-green-300
                         text-green-700 text-xs font-semibold hover:bg-green-50 transition-colors disabled:opacity-50"
            >
              {unsnoozing
                ? <RefreshCw size={12} className="animate-spin" />
                : <Bell size={12} />}
              Reactivar recordatorios
            </button>
          ) : (
            <button
              onClick={() => onSnooze(cycle)}
              className="flex items-center gap-1.5 px-3 min-h-11 rounded-lg bg-white border border-indigo-300
                         text-indigo-700 text-xs font-semibold hover:bg-indigo-50 transition-colors"
            >
              <BellOff size={12} />
              Pausar recordatorios
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
}

// ─── Main View ────────────────────────────────────────────────
export function SupermercadoAdminView() {
  const navigate = useNavigate();
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [snoozingCycle, setSnoozingCycle] = useState<Cycle | null>(null);

  // Filter: 'all' | 'active' | 'closed'
  const [filter, setFilter] = useState<'all' | 'active' | 'closed'>('active');

  const loadSeqRef = useRef(0);
  const load = useCallback(async (quiet = false) => {
    // Contador de peticiones: una respuesta vieja (otro filtro) no pisa la actual.
    const seq = ++loadSeqRef.current;
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const query = filter === 'all' ? '' : `?status=${filter === 'active' ? 'active' : 'CLOSED'}`;
      const data = await apiFetch(`/cycles${query}`);
      if (seq !== loadSeqRef.current) return;
      setCycles(data);
    } catch (e: unknown) {
      if (seq !== loadSeqRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [filter]);

  useEffect(() => {
    load();
    const interval = setInterval(() => load(true), 30_000);
    return () => clearInterval(interval);
  }, [load]);

  function handleUpdate(updated: Cycle) {
    setCycles(prev => prev.map(c => (c.id === updated.id ? updated : c)));
  }

  function handleSnoozed(updated: Cycle) {
    handleUpdate(updated);
    setSnoozingCycle(null);
  }

  const activeSnoozedCount = cycles.filter(c => c.status !== 'CLOSED' && isSnoozed(c)).length;

  return (
    <div className="min-h-dvh bg-gray-100">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-2xl mx-auto flex items-center gap-3 px-4 py-3">
          <button
            onClick={() => navigate(-1)}
            aria-label="Volver"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl hover:bg-gray-100 transition-colors text-gray-600"
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <div className="flex-1">
            <h1 className="text-lg font-bold text-gray-800 flex items-center gap-2">
              <ShoppingCart size={20} className="text-indigo-500" />
              Admin Pedidos
            </h1>
            <p className="text-xs text-gray-500">Ciclos de supermercado · Gestión de recordatorios</p>
          </div>
          <button
            onClick={() => load(true)}
            disabled={refreshing}
            aria-label="Actualizar"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl hover:bg-gray-100 text-gray-600 transition-colors"
          >
            <RefreshCw aria-hidden="true" size={18} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
        <div className="max-w-2xl mx-auto flex gap-2 overflow-x-auto px-4 pb-3">
          <button
            onClick={() => navigate('/supermercado')}
            className="flex items-center gap-1.5 bg-green-50 hover:bg-green-100 text-green-700 px-3 min-h-11 shrink-0 rounded-xl text-xs font-semibold transition-colors"
            title="Vista Nana"
          >
            🛒 Nana
          </button>
          <button
            onClick={() => navigate('/asistente')}
            className="flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 min-h-11 shrink-0 rounded-xl text-xs font-semibold transition-colors"
            title="Vista Asistente"
          >
            📋 Asistente
          </button>
          <button
            onClick={() => navigate('/supermercado/products')}
            className="flex items-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 px-3 min-h-11 shrink-0 rounded-xl text-xs font-semibold transition-colors"
            title="Gestionar productos"
          >
            <Package size={14} />
            Productos
          </button>
          <button
            onClick={() => navigate('/supermercado/analytics')}
            className="flex items-center gap-1.5 bg-violet-50 hover:bg-violet-100 text-violet-700 px-3 min-h-11 shrink-0 rounded-xl text-xs font-semibold transition-colors"
            title="Análisis predictivo"
          >
            📊 Análisis
          </button>
          <button
            onClick={() => navigate('/supermercado/invoices')}
            className="flex items-center gap-1.5 bg-teal-50 hover:bg-teal-100 text-teal-700 px-3 min-h-11 shrink-0 rounded-xl text-xs font-semibold transition-colors"
            title="Facturas importadas"
          >
            🧾 Facturas
          </button>
        </div>

        {/* Filter tabs */}
        <div className="max-w-2xl mx-auto flex gap-1 px-4 pb-3">
          {(['active', 'closed', 'all'] as const).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`px-3 min-h-11 rounded-lg text-xs font-semibold transition-colors
                ${filter === f
                  ? 'bg-indigo-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
            >
              {f === 'active' ? 'Activos' : f === 'closed' ? 'Cerrados' : 'Todos'}
            </button>
          ))}
        </div>
      </div>

      {/* Summary banner */}
      {activeSnoozedCount > 0 && (
        <div className="max-w-2xl mx-auto px-4 pt-4">
          <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5 text-sm text-indigo-700">
            <AlarmClock size={16} />
            <span>
              <strong>{activeSnoozedCount}</strong> ciclo{activeSnoozedCount > 1 ? 's' : ''} con recordatorios pausados
            </span>
          </div>
        </div>
      )}

      {/* Content */}
      <div className="max-w-2xl mx-auto px-4 py-4 space-y-3">
        {loading && <LoadingState message="Cargando ciclos..." />}

        {!loading && error && (
          <ErrorState title="No pudimos cargar los ciclos" message={error} onRetry={() => load()} />
        )}

        {!loading && !error && cycles.length === 0 && (
          <EmptyState icon="🛒" title="No hay ciclos para mostrar" />
        )}

        <AnimatePresence>
          {!loading && cycles.map(cycle => (
            <CycleCard
              key={cycle.id}
              cycle={cycle}
              onSnooze={setSnoozingCycle}
              onUnsnooze={handleUpdate}
              onUpdate={handleUpdate}
            />
          ))}
        </AnimatePresence>
      </div>

      {/* Snooze modal */}
      <AnimatePresence>
        {snoozingCycle && (
          <SnoozeModal
            cycle={snoozingCycle}
            onClose={() => setSnoozingCycle(null)}
            onSnoozed={handleSnoozed}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export default SupermercadoAdminView;

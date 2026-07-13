/**
 * SupermercadoView
 * Módulo de lista de compras con flujo por estados.
 * Estados: DRAFT → PENDING_ORDER → RECEIVING → CLOSED (→ nuevo DRAFT)
 */
import { useEffect, useState, useCallback, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { ArrowLeft, ShoppingCart, CheckCircle, Truck, ClipboardList, RotateCcw } from 'lucide-react';
import { environment } from '../core/config/environment';
import type { CycleItem } from './supermercado/types';
import { WaitingScreen } from './supermercado/WaitingScreen';
import { DraftScreen } from './supermercado/DraftScreen';
import { PendingOrderScreen } from './supermercado/PendingOrderScreen';
import { ReceivingScreen } from './supermercado/ReceivingScreen';

// ─── Types ────────────────────────────────────────────────────────────────────

type CycleStatus = 'DRAFT' | 'PENDING_ORDER' | 'RECEIVING' | 'CLOSED';

interface Cycle {
  id: number;
  status: CycleStatus;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  snoozed_until: string | null;
}

function isCycleSnoozed(cycle: Cycle): boolean {
  if (!cycle.snoozed_until) return false;
  const until = cycle.snoozed_until.endsWith('Z')
    ? cycle.snoozed_until
    : cycle.snoozed_until + 'Z';
  return new Date(until) > new Date();
}

function snoozedUntilLabel(cycle: Cycle): string {
  if (!cycle.snoozed_until) return '';
  const until = new Date(
    cycle.snoozed_until.endsWith('Z') ? cycle.snoozed_until : cycle.snoozed_until + 'Z'
  );
  return until.toLocaleString('es-DO', {
    timeZone: 'America/Santo_Domingo',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

// ─── API helpers ─────────────────────────────────────────────────────────────

const API_BASE = `${environment.apiUrl}/api/supermercado`;
const apiKey = import.meta.env.VITE_API_KEY || '';

async function apiFetch(path: string, options: RequestInit = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`);
  return res.json();
}

// ─── Status badge config ──────────────────────────────────────────────────────

const STATUS_INFO: Record<CycleStatus, { label: string; color: string; icon: React.ReactNode }> = {
  DRAFT: {
    label: 'Seleccionando',
    color: 'bg-yellow-100 text-yellow-800 border-yellow-300',
    icon: <ClipboardList size={16} />,
  },
  PENDING_ORDER: {
    label: 'Revisando cantidades',
    color: 'bg-blue-100 text-blue-800 border-blue-300',
    icon: <ShoppingCart size={16} />,
  },
  RECEIVING: {
    label: 'Recibiendo',
    color: 'bg-orange-100 text-orange-800 border-orange-300',
    icon: <Truck size={16} />,
  },
  CLOSED: {
    label: 'Cerrado',
    color: 'bg-gray-100 text-gray-800 border-gray-300',
    icon: <CheckCircle size={16} />,
  },
};

// ─── Main Component ───────────────────────────────────────────────────────────

/** 'nana' = /supermercado (selecciona y recibe), 'asistente' = /asistente (copia y pide) */
type ViewMode = 'nana' | 'asistente';

export function SupermercadoView({ mode = 'nana' }: { mode?: ViewMode }) {
  const navigate = useNavigate();

  const [cycle, setCycle] = useState<Cycle | null>(null);
  const [items, setItems] = useState<CycleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // For RECEIVING: track received quantities per product_id
  const [receivedMap, setReceivedMap] = useState<Record<number, number>>({});

  const loadCycle = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let c: Cycle = await apiFetch('/cycle');

      // Auto-advance legacy cycles stuck in the removed ORDERED state
      if ((c.status as string) === 'ORDERED') {
        c = await apiFetch(`/cycle/${c.id}/transition`, {
          method: 'POST',
          body: JSON.stringify({ action: 'receive_start' }),
        });
      }

      setCycle(c);
      const it: CycleItem[] = await apiFetch(`/cycle/${c.id}/items`);
      setItems(it);
      // Initialize receivedMap with requested quantities
      const map: Record<number, number> = {};
      for (const item of it) {
        map[item.product_id] = item.requested_quantity;
      }
      setReceivedMap(map);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error cargando datos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCycle();
  }, [loadCycle]);

  // ── Handlers ──

  const toggleToBuy = async (productId: number, currentValue: number) => {
    if (!cycle) return;
    const newValue = currentValue ? 0 : 1;
    // Optimistic update
    setItems(prev =>
      prev.map(it =>
        it.product_id === productId ? { ...it, to_buy: newValue } : it
      )
    );
    try {
      await apiFetch(`/cycle/${cycle.id}/items`, {
        method: 'PUT',
        body: JSON.stringify([{ product_id: productId, to_buy: newValue }]),
      });
    } catch (err) {
      // Revert optimistic update on error
      console.error('Failed to update to_buy:', err);
      setItems(prev =>
        prev.map(it =>
          it.product_id === productId ? { ...it, to_buy: currentValue } : it
        )
      );
    }
  };

  const updateQuantity = async (productId: number, qty: number) => {
    if (!cycle) return;
    setItems(prev =>
      prev.map(it =>
        it.product_id === productId ? { ...it, requested_quantity: qty } : it
      )
    );
    try {
      await apiFetch(`/cycle/${cycle.id}/items`, {
        method: 'PUT',
        body: JSON.stringify([{ product_id: productId, requested_quantity: qty }]),
      });
    } catch (err) {
      console.error('Failed to update quantity:', err);
      // Quantity will be corrected on next cycle reload
    }
  };

  const transition = async (action: string, extraBody?: object) => {
    if (!cycle) return;
    setSaving(true);
    try {
      const result = await apiFetch(`/cycle/${cycle.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({ action, ...extraBody }),
      });
      // For confirm_receipt the response has new_cycle
      if (result.new_cycle) {
        setCycle(result.new_cycle);
        const it: CycleItem[] = await apiFetch(`/cycle/${result.new_cycle.id}/items`);
        setItems(it);
        const map: Record<number, number> = {};
        for (const item of it) {
          map[item.product_id] = item.requested_quantity;
        }
        setReceivedMap(map);
      } else {
        setCycle(result as Cycle);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error en la transición');
    } finally {
      setSaving(false);
    }
  };

  const handleResetOrder = () => {
    if (!confirm('¿Resetear el pedido? Volverás a la lista de selección — los productos marcados se mantienen.')) return;
    transition('reset');
  };

  const handleConfirmReceipt = () => {
    const selectedItems = items.filter(it => it.to_buy);
    const receiptItems = selectedItems.map(it => ({
      product_id: it.product_id,
      received_quantity: receivedMap[it.product_id] ?? 0,
    }));
    transition('confirm_receipt', { items: receiptItems });
  };

  // ── Render guards ──

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-green-50">
        <div className="text-center">
          <div className="text-6xl mb-4">🛒</div>
          <p className="text-xl font-semibold text-green-700" style={{ fontFamily: 'Poppins, Comic Sans MS, cursive' }}>
            Cargando supermercado...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen bg-red-50 p-6">
        <div className="text-center max-w-sm">
          <div className="text-6xl mb-4">⚠️</div>
          <p className="text-xl font-semibold text-red-700 mb-4">{error}</p>
          <button
            onClick={loadCycle}
            className="px-6 py-3 bg-red-500 text-white rounded-2xl font-bold text-lg"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (!cycle) return null;

  const status = cycle.status;
  const statusInfo = STATUS_INFO[status];

  // ── Which screen and action per mode + status ──

  let screen: ReactNode;
  let actionLabel = '';
  let actionColor = 'bg-gray-400';
  let actionDisabled = false;
  let onAction: (() => void) | undefined;

  if (mode === 'nana') {
    // Nana: selecciona productos → espera que se pida → confirma recepción
    if (status === 'DRAFT') {
      screen = <DraftScreen key="draft" items={items} onToggle={toggleToBuy} />;
      const count = items.filter(it => it.to_buy).length;
      actionLabel = count > 0 ? `Enviar lista (${count})` : 'Enviar lista';
      actionColor = 'bg-green-500 hover:bg-green-600';
      actionDisabled = count === 0;
      onAction = () => transition('send');
    } else if (status === 'PENDING_ORDER') {
      if (cycle && isCycleSnoozed(cycle)) {
        // Pedido pausado — mostrar selección de productos para que nana agregue más cosas
        screen = (
          <>
            <div className="mx-4 mt-4 rounded-2xl bg-indigo-50 border border-indigo-200 px-4 py-3 flex items-start gap-3">
              <span className="text-xl flex-shrink-0">😴</span>
              <div>
                <p className="text-sm font-bold text-indigo-800">Pedido pausado</p>
                <p className="text-xs text-indigo-600 mt-0.5">
                  Los recordatorios están pausados hasta el <span className="font-semibold">{snoozedUntilLabel(cycle)}</span>.
                  Puedes agregar o quitar productos mientras tanto.
                </p>
              </div>
            </div>
            <DraftScreen key="draft-snoozed" items={items} onToggle={toggleToBuy} />
          </>
        );
        actionLabel = 'Pedido pausado 😴';
        actionColor = 'bg-indigo-300';
        actionDisabled = true;
      } else {
        screen = (
          <WaitingScreen
            key="waiting-pending"
            emoji="⏳"
            title="Lista enviada"
            body="Estamos esperando que se realice el pedido al proveedor. Te avisaremos cuando llegue la mercancía."
            color="text-blue-700"
          />
        );
        actionLabel = 'Esperando pedido...';
        actionColor = 'bg-blue-300';
        actionDisabled = true;
      }
    } else if (status === 'RECEIVING') {
      screen = (
        <ReceivingScreen
          key="receiving"
          items={items.filter(it => it.to_buy)}
          receivedMap={receivedMap}
          onReceived={(pid, qty) => setReceivedMap(prev => ({ ...prev, [pid]: qty }))}
        />
      );
      actionLabel = 'Confirmar recepción 🎉';
      actionColor = 'bg-orange-500 hover:bg-orange-600';
      onAction = handleConfirmReceipt;
    } else {
      screen = (
        <WaitingScreen
          key="closed"
          emoji="✅"
          title="Ciclo cerrado"
          body="El ciclo de compras fue completado exitosamente."
          color="text-gray-600"
        />
      );
      actionLabel = 'Ciclo cerrado';
      actionDisabled = true;
    }
  } else {
    // Asistente: ve lista con cantidades → marca como pedido
    if (status === 'DRAFT') {
      screen = (
        <WaitingScreen
          key="waiting-draft"
          emoji="🛒"
          title="Lista en preparación"
          body="La nana todavía está seleccionando los productos. La lista aparecerá aquí cuando sea enviada."
          color="text-green-700"
        />
      );
      actionLabel = 'Esperando lista...';
      actionColor = 'bg-green-300';
      actionDisabled = true;
    } else if (status === 'PENDING_ORDER') {
      screen = (
        <PendingOrderScreen
          key="pending"
          items={items.filter(it => it.to_buy)}
          onQuantityChange={updateQuantity}
        />
      );
      actionLabel = 'Marcar como pedido ✅';
      actionColor = 'bg-blue-500 hover:bg-blue-600';
      onAction = () => transition('order');
    } else if (status === 'RECEIVING') {
      screen = (
        <WaitingScreen
          key="waiting-receiving"
          emoji="📦"
          title="Pedido realizado"
          body="El pedido fue marcado como realizado. La nana confirmará la recepción cuando llegue la mercancía."
          color="text-orange-700"
        />
      );
      actionLabel = 'Pedido realizado ✅';
      actionColor = 'bg-orange-300';
      actionDisabled = true;
    } else {
      screen = (
        <WaitingScreen
          key="closed"
          emoji="✅"
          title="Ciclo cerrado"
          body="El ciclo de compras fue completado exitosamente."
          color="text-gray-600"
        />
      );
      actionLabel = 'Ciclo cerrado';
      actionDisabled = true;
    }
  }

  const headerTitle = mode === 'nana' ? 'Supermercado' : 'Asistente';
  const backPath = mode === 'nana' ? '/' : '/';

  return (
    <div
      className="h-screen bg-green-50 flex flex-col overflow-hidden"
      style={{ fontFamily: 'Poppins, Comic Sans MS, cursive' }}
    >
      {/* Header */}
      <div className="bg-green-600 text-white px-4 py-3 flex items-center gap-3 shadow-md sticky top-0 z-10">
        <button
          onClick={() => navigate(backPath)}
          className="p-2 rounded-full bg-green-700 hover:bg-green-800 transition-colors"
          aria-label="Volver"
        >
          <ArrowLeft size={22} />
        </button>
        <div className="flex items-center gap-2 flex-1">
          <span className="text-3xl">{mode === 'nana' ? '🛒' : '📋'}</span>
          <span className="text-xl font-bold">{headerTitle}</span>
        </div>
        {(status === 'PENDING_ORDER' || status === 'RECEIVING') && (
          <button
            onClick={handleResetOrder}
            disabled={saving}
            className="p-2 rounded-full bg-green-700 hover:bg-green-800 transition-colors disabled:opacity-50"
            aria-label="Resetear pedido"
            title="Resetear pedido"
          >
            <RotateCcw size={18} />
          </button>
        )}
        <span
          className={`flex items-center gap-1 px-3 py-1 rounded-full border text-sm font-semibold ${statusInfo.color}`}
        >
          {statusInfo.icon}
          {statusInfo.label}
        </span>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto pb-28">
        <AnimatePresence mode="wait">
          {screen}
        </AnimatePresence>
      </div>

      {/* Bottom action button */}
      <div className="fixed bottom-0 left-0 right-0 p-4 bg-white border-t border-green-200 shadow-lg">
        <button
          onClick={onAction}
          disabled={saving || actionDisabled || !onAction}
          className={`w-full py-4 rounded-2xl text-white font-bold text-lg shadow-md transition-all active:scale-95 ${actionColor} disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {saving ? '⏳ Guardando...' : actionLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * SupermercadoView
 * Módulo de lista de compras con flujo por estados.
 * Estados: DRAFT → PENDING_ORDER → RECEIVING → CLOSED (→ nuevo DRAFT)
 */
import { useEffect, useRef, useState, useCallback, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { ArrowLeft, ShoppingCart, CheckCircle, Truck, ClipboardList, RotateCcw } from 'lucide-react';
import { apiFetch } from './supermercado/api';
import { Logger } from '../utils/logger';
import { mutationErrorToast } from '../services/mutationErrorToast.service';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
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
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  snoozedUntil: string | null;
}

function isCycleSnoozed(cycle: Cycle): boolean {
  if (!cycle.snoozedUntil) return false;
  const until = cycle.snoozedUntil.endsWith('Z')
    ? cycle.snoozedUntil
    : cycle.snoozedUntil + 'Z';
  return new Date(until) > new Date();
}

function snoozedUntilLabel(cycle: Cycle): string {
  if (!cycle.snoozedUntil) return '';
  const until = new Date(
    cycle.snoozedUntil.endsWith('Z') ? cycle.snoozedUntil : cycle.snoozedUntil + 'Z'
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
  const { confirm, dialog: confirmDialog } = useConfirmDialog();

  const [cycle, setCycle] = useState<Cycle | null>(null);
  const [items, setItems] = useState<CycleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // For RECEIVING: track received quantities per productId
  const [receivedMap, setReceivedMap] = useState<Record<number, number>>({});

  const loadCycle = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let c: Cycle = await apiFetch('/cycle', { method: 'POST' });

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
        map[item.productId] = item.requestedQuantity;
      }
      setReceivedMap(map);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error cargando datos');
    } finally {
      setLoading(false);
    }
  }, []);

  // POST /cycle crea/recupera el ciclo: no dispararlo dos veces (StrictMode remonta el efecto).
  const initialLoadRef = useRef(false);
  useEffect(() => {
    if (initialLoadRef.current) return;
    initialLoadRef.current = true;
    loadCycle();
  }, [loadCycle]);

  // PUTs de items serializados por producto: el último valor tocado siempre es el
  // último en llegar al servidor; si falla, se recarga el estado real del servidor.
  const itemSaveChainRef = useRef(new Map<number, Promise<void>>());
  const saveItem = (productId: number, patch: { toBuy?: number; requestedQuantity?: number }, errorMessage: string) => {
    if (!cycle) return;
    const cycleId = cycle.id;
    const chain = itemSaveChainRef.current;
    const next: Promise<void> = (chain.get(productId) ?? Promise.resolve())
      .then(() => apiFetch(`/cycle/${cycleId}/items`, {
        method: 'PUT',
        body: JSON.stringify([{ productId, ...patch }]),
      }))
      .then(() => undefined)
      .catch(async (err) => {
        Logger.error('Failed to update item', err);
        mutationErrorToast.notify(errorMessage);
        // Solo el último intento pendiente revierte, para no pisar ediciones posteriores.
        if (chain.get(productId) !== next) return;
        try {
          const fresh: CycleItem[] = await apiFetch(`/cycle/${cycleId}/items`);
          setItems(fresh);
        } catch (reloadErr) {
          Logger.error('Failed to reload items after error', reloadErr);
        }
      });
    chain.set(productId, next);
  };

  // ── Handlers ──

  const toggleToBuy = (productId: number, currentValue: number) => {
    if (!cycle) return;
    const newValue = currentValue ? 0 : 1;
    // Optimistic update
    setItems(prev =>
      prev.map(it =>
        it.productId === productId ? { ...it, toBuy: newValue } : it
      )
    );
    saveItem(productId, { toBuy: newValue }, 'No se pudo marcar el producto. Inténtalo de nuevo.');
  };

  const updateQuantity = (productId: number, qty: number) => {
    if (!cycle) return;
    setItems(prev =>
      prev.map(it =>
        it.productId === productId ? { ...it, requestedQuantity: qty } : it
      )
    );
    saveItem(productId, { requestedQuantity: qty }, 'No se guardó la cantidad. Revisa la conexión y vuelve a intentarlo.');
  };

  const transition = async (action: string, extraBody?: object) => {
    if (!cycle) return;
    setSaving(true);
    try {
      const result = await apiFetch(`/cycle/${cycle.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({ action, ...extraBody }),
      });
      // For confirm_receipt the response has newCycle
      if (result.newCycle) {
        setCycle(result.newCycle);
        const it: CycleItem[] = await apiFetch(`/cycle/${result.newCycle.id}/items`);
        setItems(it);
        const map: Record<number, number> = {};
        for (const item of it) {
          map[item.productId] = item.requestedQuantity;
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

  const handleResetOrder = async () => {
    const ok = await confirm({
      title: '¿Resetear el pedido?',
      message: 'Volverás a la lista de selección. Los productos marcados se mantienen.',
      confirmLabel: 'Sí, resetear pedido',
      destructive: true,
    });
    if (!ok) return;
    transition('reset');
  };

  const handleConfirmReceipt = () => {
    const selectedItems = items.filter(it => it.toBuy);
    const receiptItems = selectedItems.map(it => ({
      productId: it.productId,
      receivedQuantity: receivedMap[it.productId] ?? 0,
    }));
    transition('confirm_receipt', { items: receiptItems });
  };

  // ── Render guards ──

  if (loading) {
    return (
      <div className="flex items-center justify-center h-dvh bg-green-50">
        <div className="text-center">
          <div className="text-6xl mb-4">🛒</div>
          <p className="text-xl font-semibold text-green-700 font-display">
            Cargando supermercado...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-dvh bg-red-50 p-6">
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
      const count = items.filter(it => it.toBuy).length;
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
          items={items.filter(it => it.toBuy)}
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
          items={items.filter(it => it.toBuy)}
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
      className="h-dvh bg-green-50 flex flex-col overflow-hidden font-display"
    >
      {confirmDialog}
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
      <div className="fixed bottom-0 left-0 right-0 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white border-t border-green-200 shadow-lg">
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

/**
 * SupermercadoView
 * Módulo de lista de compras con flujo por estados.
 * Estados: DRAFT → PENDING_ORDER → RECEIVING → CLOSED (→ nuevo DRAFT)
 */
import { useEffect, useState, useCallback, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ShoppingCart, CheckCircle, Truck, ClipboardList } from 'lucide-react';
import { environment } from '../core/config/environment';

// ─── Types ────────────────────────────────────────────────────────────────────

type CycleStatus = 'DRAFT' | 'PENDING_ORDER' | 'RECEIVING' | 'CLOSED';

interface Cycle {
  id: number;
  status: CycleStatus;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

interface CycleItem {
  id: number;
  cycle_id: number;
  product_id: number;
  to_buy: number;
  requested_quantity: number;
  product_name: string;
  default_quantity: number;
  section_name: string;
  section_sort_order: number;
  product_sort_order: number;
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

// ─── Utility: group by section ───────────────────────────────────────────────

function groupBySection<T extends { section_name: string; section_sort_order: number }>(
  items: T[]
): Array<{ section: string; items: T[] }> {
  const map = new Map<string, { order: number; items: T[] }>();
  for (const item of items) {
    if (!map.has(item.section_name)) {
      map.set(item.section_name, { order: item.section_sort_order, items: [] });
    }
    map.get(item.section_name)!.items.push(item);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .map(([section, { items }]) => ({ section, items }));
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
    } catch (e: any) {
      setError(e.message || 'Error cargando datos');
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
    } catch (e: any) {
      setError(e.message || 'Error en la transición');
    } finally {
      setSaving(false);
    }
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

// ─── Sub-screens ──────────────────────────────────────────────────────────────

function WaitingScreen({
  emoji,
  title,
  body,
  color,
}: {
  emoji: string;
  title: string;
  body: string;
  color: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="flex flex-col items-center justify-center h-full min-h-[60vh] p-8 text-center gap-5"
    >
      <span className="text-7xl">{emoji}</span>
      <h2 className={`text-2xl font-bold ${color}`}>{title}</h2>
      <p className={`text-base leading-relaxed ${color} opacity-80 max-w-xs`}>{body}</p>
    </motion.div>
  );
}

// ─── Section product grid ─────────────────────────────────────────────────

function SectionCarousel({
  items,
  onToggle,
}: {
  items: CycleItem[];
  onToggle: (productId: number, current: number) => void;
}) {
  const productButtons = items.map(item => (
    <button
      key={item.product_id}
      onClick={() => onToggle(item.product_id, item.to_buy)}
      className={`
        flex flex-col items-center justify-center
        w-full rounded-2xl border-2 px-1 py-3 text-[13px] font-semibold
        transition-all active:scale-90 select-none touch-manipulation min-h-[60px]
        ${item.to_buy
          ? 'bg-green-500 border-green-600 text-white shadow-md'
          : 'bg-gray-50 border-gray-200 text-gray-800'}
      `}
    >
      <span className="text-center leading-tight line-clamp-2 w-full">
        {item.product_name}
      </span>
    </button>
  ));

  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-1.5 px-3 pb-3">
      {productButtons}
    </div>
  );
}

function SectionCard({
  section,
  items,
  onToggle,
  fullWidth = false,
}: {
  section: string;
  items: CycleItem[];
  onToggle: (productId: number, current: number) => void;
  fullWidth?: boolean;
}) {
  const selected = items.filter(i => i.to_buy).length;
  return (
    <div
      className={`bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden ${
        fullWidth ? 'col-span-full' : ''
      }`}
    >
      <div className="flex items-center gap-1.5 px-3 pt-2.5 pb-1">
        <span className="text-sm font-bold text-green-900 flex-1 uppercase tracking-wide">{section}</span>
        {selected > 0 && (
          <span className="bg-green-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
            {selected}
          </span>
        )}
      </div>
      <SectionCarousel items={items} onToggle={onToggle} />
    </div>
  );
}

function DraftScreen({
  items,
  onToggle,
}: {
  items: CycleItem[];
  onToggle: (productId: number, current: number) => void;
}) {
  const groups = groupBySection(items);
  const despensaGroup = groups.find(g => g.section === 'Despensa');
  const otherGroups = groups.filter(g => g.section !== 'Despensa');

  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      className="p-3 pt-4"
    >

      {/* Responsive grid: 1 col mobile, 2 cols tablet+ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {otherGroups.map(({ section, items: sItems }) => (
          <SectionCard key={section} section={section} items={sItems} onToggle={onToggle} />
        ))}

        {/* Despensa always last — spans full width */}
        {despensaGroup && (
          <SectionCard
            section={despensaGroup.section}
            items={despensaGroup.items}
            onToggle={onToggle}
            fullWidth
          />
        )}
      </div>
    </motion.div>
  );
}

function PendingOrderScreen({
  items,
  onQuantityChange,
}: {
  items: CycleItem[];
  onQuantityChange: (productId: number, qty: number) => void;
}) {
  const groups = groupBySection(items);
  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      className="p-4 space-y-5"
    >
      <p className="text-blue-700 text-base font-semibold text-center">
        Revisa las cantidades
      </p>
      {groups.map(({ section, items: sItems }) => (
        <div key={section}>
          <h3 className="text-sm font-bold text-blue-800 uppercase tracking-wide mb-2 border-b border-blue-200 pb-1">
            {section}
          </h3>
          <div className="space-y-2">
            {sItems.map(item => (
              <div
                key={item.product_id}
                className="flex items-center justify-between bg-white rounded-2xl border-2 border-blue-100 px-4 py-3 gap-3"
              >
                <span className="flex-1 font-semibold text-gray-800">{item.product_name}</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onQuantityChange(item.product_id, Math.max(1, item.requested_quantity - 1))}
                    className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 text-xl font-bold flex items-center justify-center active:scale-90"
                  >
                    −
                  </button>
                  <span className="w-8 text-center font-bold text-lg text-gray-800">
                    {item.requested_quantity}
                  </span>
                  <button
                    onClick={() => onQuantityChange(item.product_id, item.requested_quantity + 1)}
                    className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 text-xl font-bold flex items-center justify-center active:scale-90"
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </motion.div>
  );
}

function ReceivingScreen({
  items,
  receivedMap,
  onReceived,
}: {
  items: CycleItem[];
  receivedMap: Record<number, number>;
  onReceived: (productId: number, qty: number) => void;
}) {
  const groups = groupBySection(items);
  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      className="p-4 space-y-5"
    >
      <p className="text-orange-700 text-base font-semibold text-center">
        ¿Qué llegó? Ajusta las cantidades recibidas
      </p>
      {groups.map(({ section, items: sItems }) => (
        <div key={section}>
          <h3 className="text-sm font-bold text-orange-800 uppercase tracking-wide mb-2 border-b border-orange-200 pb-1">
            {section}
          </h3>
          <div className="space-y-3">
            {sItems.map(item => {
              const requested = item.requested_quantity;
              const received = receivedMap[item.product_id] ?? requested;
              const isComplete = received === requested;
              const isNone = received === 0;
              const isPartial = received > 0 && received < requested;
              
              let bgColor = 'bg-white';
              let borderColor = 'border-gray-200';
              if (isComplete) {
                bgColor = 'bg-green-50';
                borderColor = 'border-green-300';
              } else if (isPartial) {
                bgColor = 'bg-yellow-50';
                borderColor = 'border-yellow-300';
              } else if (isNone) {
                bgColor = 'bg-red-50';
                borderColor = 'border-red-300';
              }
              
              return (
                <div
                  key={item.product_id}
                  className={`rounded-2xl border-2 p-3 transition-all ${bgColor} ${borderColor}`}
                >
                  {/* Product name and status */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex-1">
                      <p className="font-semibold text-gray-800 text-sm">{item.product_name}</p>
                      <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                        <span>Pedido: {requested}</span>
                        <span>•</span>
                        <span className={`font-semibold ${
                          isComplete ? 'text-green-600' : 
                          isPartial ? 'text-yellow-600' : 
                          isNone ? 'text-red-600' : 'text-gray-600'
                        }`}>
                          Recibido: {received}
                        </span>
                      </div>
                    </div>
                    {isComplete && <span className="text-2xl">✅</span>}
                    {isPartial && <span className="text-2xl">⚠️</span>}
                    {isNone && <span className="text-2xl">❌</span>}
                  </div>
                  
                  {/* Controls */}
                  <div className="flex items-center gap-2">
                    {/* Quick actions */}
                    <button
                      onClick={() => onReceived(item.product_id, 0)}
                      className="flex-1 py-2 rounded-xl bg-red-100 hover:bg-red-200 text-red-700 font-semibold text-xs border border-red-300 transition-all active:scale-95"
                      title="No llegó nada"
                    >
                      ❌ Nada
                    </button>
                    
                    {/* Quantity adjuster */}
                    <div className="flex items-center gap-1 bg-orange-50 rounded-xl border border-orange-200 px-2">
                      <button
                        onClick={() => onReceived(item.product_id, Math.max(0, received - 1))}
                        disabled={received === 0}
                        className="w-8 h-8 rounded-lg bg-orange-100 text-orange-700 text-lg font-bold flex items-center justify-center active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        −
                      </button>
                      <span className="w-10 text-center font-bold text-base text-gray-800">
                        {received}
                      </span>
                      <button
                        onClick={() => onReceived(item.product_id, received + 1)}
                        className="w-8 h-8 rounded-lg bg-orange-100 text-orange-700 text-lg font-bold flex items-center justify-center active:scale-90"
                      >
                        +
                      </button>
                    </div>
                    
                    <button
                      onClick={() => onReceived(item.product_id, requested)}
                      className="flex-1 py-2 rounded-xl bg-green-100 hover:bg-green-200 text-green-700 font-semibold text-xs border border-green-300 transition-all active:scale-95"
                      title="Llegó todo"
                    >
                      ✅ Todo
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </motion.div>
  );
}


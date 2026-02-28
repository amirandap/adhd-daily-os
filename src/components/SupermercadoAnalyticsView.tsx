/**
 * SupermercadoAnalyticsView
 * Análisis estadístico de pedidos y consumos para planificación predictiva.
 * Ruta: /supermercado/analytics
 */
import { useEffect, useState, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, RefreshCw, BarChart2, TrendingUp, TrendingDown,
  AlertTriangle, CheckCircle, Clock, Package, Store, ShoppingCart,
  ChevronDown, ChevronUp, Minus, Calendar, Layers,
} from 'lucide-react';
import { environment } from '../core/config/environment';

// ─── Types ────────────────────────────────────────────────────
interface ProductStat {
  id: number;
  name: string;
  alias: string | null;
  section_name: string;
  section_sort_order: number;
  active: number;
  pending: number;
  frequency_days: number | null;
  default_quantity: number;
  preferred_store: string | null;
  max_price: number | null;
  order_count: number;
  total_requested: number;
  total_received: number;
  avg_requested: number;
  avg_received: number;
  fulfillment_rate: number | null;
  last_order_date: string | null;
  first_order_date: string | null;
  avg_gap_days: number | null;
}

interface CycleStat {
  id: number;
  created_at: string;
  closed_at: string;
  duration_hours: number;
  items_count: number;
  total_requested: number;
  total_received: number;
  fulfillment_rate: number | null;
  missing_items: number;
}

interface Summary {
  closed_cycles: number;
  avg_fulfillment_rate: number | null;
  avg_duration_hours: number | null;
}

type SortKey = 'demand' | 'fulfillment_asc' | 'fulfillment_desc' | 'last_order' | 'urgency' | 'name';
type TabKey = 'products' | 'cycles';

// ─── API helpers ─────────────────────────────────────────────
const API_BASE = `${environment.apiUrl}/api/supermercado`;
const apiKey = import.meta.env.VITE_API_KEY || '';

async function apiFetch(path: string) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey },
  });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

// MySQL sometimes returns numeric columns as strings — coerce everything.
function num(v: unknown): number { return v == null ? 0 : Number(v); }
function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

function normalizeProduct(p: Record<string, unknown>): ProductStat {
  return {
    ...(p as unknown as ProductStat),
    order_count: num(p.order_count),
    total_requested: num(p.total_requested),
    total_received: num(p.total_received),
    avg_requested: num(p.avg_requested),
    avg_received: num(p.avg_received),
    fulfillment_rate: numOrNull(p.fulfillment_rate),
    avg_gap_days: numOrNull(p.avg_gap_days),
    default_quantity: num(p.default_quantity),
    section_sort_order: num(p.section_sort_order),
  };
}

function normalizeCycle(c: Record<string, unknown>): CycleStat {
  return {
    ...(c as unknown as CycleStat),
    duration_hours: num(c.duration_hours),
    items_count: num(c.items_count),
    total_requested: num(c.total_requested),
    total_received: num(c.total_received),
    fulfillment_rate: numOrNull(c.fulfillment_rate),
    missing_items: num(c.missing_items),
  };
}

// ─── Helpers ─────────────────────────────────────────────────
function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso + (iso.endsWith('Z') ? '' : 'Z')).toLocaleDateString('es-AR', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function fmtDateShort(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso + (iso.endsWith('Z') ? '' : 'Z')).toLocaleDateString('es-AR', {
    day: '2-digit', month: 'short',
  });
}

function daysFromNow(iso: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso + (iso.endsWith('Z') ? '' : 'Z')).getTime() - Date.now();
  return Math.round(ms / 86400000);
}

function predictedNext(p: ProductStat): Date | null {
  if (!p.last_order_date) return null;
  const gap = p.avg_gap_days ?? p.frequency_days;
  if (!gap) return null;
  const base = new Date(p.last_order_date + (p.last_order_date.endsWith('Z') ? '' : 'Z'));
  return new Date(base.getTime() + gap * 86400000);
}

function urgencyDays(p: ProductStat): number | null {
  const next = predictedNext(p);
  if (!next) return null;
  return Math.round((next.getTime() - Date.now()) / 86400000);
}

function fulfillmentColor(rate: number | null): string {
  if (rate === null) return 'bg-gray-200';
  if (rate >= 90) return 'bg-green-400';
  if (rate >= 60) return 'bg-yellow-400';
  return 'bg-red-400';
}

function fulfillmentTextColor(rate: number | null): string {
  if (rate === null) return 'text-gray-400';
  if (rate >= 90) return 'text-green-700';
  if (rate >= 60) return 'text-yellow-700';
  return 'text-red-600';
}

// ─── Sort direction per key ─────────────────────────────────
const SORT_DIRS: Record<SortKey, 'asc' | 'desc'> = {
  demand: 'desc',
  urgency: 'asc',
  fulfillment_asc: 'asc',
  fulfillment_desc: 'desc',
  last_order: 'desc',
  name: 'asc',
};

// ─── KPI Card ─────────────────────────────────────────────────
function KpiCard({ icon, label, value, sub, color }: {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
  color: string;
}) {
  return (
    <div className={`rounded-2xl p-4 flex gap-3 items-start ${color}`}>
      <div className="flex-shrink-0 mt-0.5">{icon}</div>
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wide opacity-70 mb-0.5">{label}</p>
        <p className="text-2xl font-extrabold leading-none">{value}</p>
        {sub && <p className="text-xs opacity-60 mt-1 leading-snug">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Fulfillment Bar ──────────────────────────────────────────
function FulfillmentBar({ rate }: { rate: number | null }) {
  if (rate === null) return <span className="text-xs text-gray-300 italic">sin datos</span>;
  return (
    <div className="flex items-center gap-2">
      <div className="w-20 h-2 bg-gray-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${fulfillmentColor(rate)}`}
          style={{ width: `${Math.min(rate, 100)}%` }}
        />
      </div>
      <span className={`text-xs font-bold ${fulfillmentTextColor(rate)}`}>
        {rate.toFixed(0)}%
      </span>
    </div>
  );
}

// ─── Urgency Badge ────────────────────────────────────────────
function UrgencyBadge({ days }: { days: number | null }) {
  if (days === null) return <span className="text-xs text-gray-300">—</span>;
  if (days < 0) return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
      <AlertTriangle size={10} /> {Math.abs(days)}d atrasado
    </span>
  );
  if (days === 0) return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full">
      <AlertTriangle size={10} /> Hoy
    </span>
  );
  if (days <= 3) return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full">
      <Clock size={10} /> en {days}d
    </span>
  );
  if (days <= 7) return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">
      <Clock size={10} /> en {days}d
    </span>
  );
  return (
    <span className="text-xs text-gray-400">en {days}d</span>
  );
}

// ─── Sort header button ───────────────────────────────────────
function SortBtn({ label, active, dir, onClick }: {
  label: string;
  active: boolean;
  dir?: 'asc' | 'desc';
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide transition-colors ${
        active ? 'text-blue-600' : 'text-gray-400 hover:text-gray-600'
      }`}
    >
      {label}
      {active ? (dir === 'asc' ? <ChevronUp size={10} /> : <ChevronDown size={10} />) : <Minus size={10} />}
    </button>
  );
}

// ─── Product Row ──────────────────────────────────────────────
function ProductAnalyticsRow({ p }: { p: ProductStat }) {
  const next = predictedNext(p);
  const urgDays = urgencyDays(p);
  const gap = p.avg_gap_days ?? p.frequency_days;

  return (
    <motion.tr
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${
        p.order_count === 0 ? 'opacity-50' : ''
      }`}
    >
      {/* Product name */}
      <td className="px-4 py-3">
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-gray-800">{p.name}</span>
          {p.alias && <span className="text-[11px] text-gray-400 italic">{p.alias}</span>}
          <span className="text-[10px] text-gray-300 mt-0.5">{p.section_name}</span>
        </div>
      </td>

      {/* Orders */}
      <td className="px-3 py-3 text-center">
        {p.order_count > 0 ? (
          <div className="flex flex-col items-center">
            <span className="text-sm font-bold text-gray-700">{p.order_count}</span>
            <span className="text-[10px] text-gray-400">pedidos</span>
          </div>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </td>

      {/* Avg received */}
      <td className="px-3 py-3 text-center">
        {p.order_count > 0 ? (
          <div className="flex flex-col items-center">
            <span className="text-sm font-bold text-indigo-600">{Number(p.avg_received).toFixed(1)}</span>
            <span className="text-[10px] text-gray-400">x ciclo</span>
          </div>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </td>

      {/* Fulfillment */}
      <td className="px-3 py-3">
        <FulfillmentBar rate={p.fulfillment_rate} />
        {p.order_count > 0 && (
          <p className="text-[10px] text-gray-300 mt-0.5">
            {p.total_received}/{p.total_requested} uds
          </p>
        )}
      </td>

      {/* Last order */}
      <td className="px-3 py-3 text-center">
        <span className="text-xs text-gray-500">{fmtDateShort(p.last_order_date)}</span>
      </td>

      {/* Gap / freq */}
      <td className="px-3 py-3 text-center">
        {gap != null ? (
          <div className="flex flex-col items-center">
            <span className="text-sm font-semibold text-gray-600">{gap}d</span>
            <span className="text-[10px] text-gray-300">{p.avg_gap_days != null ? 'histórico' : 'config'}</span>
          </div>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </td>

      {/* Predicted next + urgency */}
      <td className="px-3 py-3">
        <div className="flex flex-col gap-1">
          {next ? (
            <span className="text-xs text-gray-500">{fmtDateShort(next.toISOString())}</span>
          ) : (
            <span className="text-xs text-gray-300">—</span>
          )}
          <UrgencyBadge days={urgDays} />
        </div>
      </td>

      {/* Store */}
      <td className="px-3 py-3">
        {p.preferred_store ? (
          <span className="text-xs text-blue-600 font-medium flex items-center gap-0.5">
            <Store size={10} />{p.preferred_store}
          </span>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </td>
    </motion.tr>
  );
}

// ─── Cycle Row ────────────────────────────────────────────────
function CycleRow({ c }: { c: CycleStat }) {
  const daysAgo = daysFromNow(c.closed_at);
  const ageLabel = daysAgo !== null ? `hace ${Math.abs(daysAgo)}d` : '—';
  const durationLabel = c.duration_hours < 24
    ? `${c.duration_hours}h`
    : `${Math.round(c.duration_hours / 24)}d`;

  return (
    <tr className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
      <td className="px-4 py-3 text-sm font-semibold text-gray-700">#{c.id}</td>
      <td className="px-3 py-3">
        <div className="flex flex-col">
          <span className="text-xs font-medium text-gray-600">{fmtDate(c.closed_at)}</span>
          <span className="text-[10px] text-gray-400">{ageLabel}</span>
        </div>
      </td>
      <td className="px-3 py-3 text-center">
        <span className="text-sm font-bold text-gray-600">{durationLabel}</span>
      </td>
      <td className="px-3 py-3 text-center">
        <span className="text-sm font-semibold text-gray-700">{c.items_count}</span>
      </td>
      <td className="px-3 py-3">
        <FulfillmentBar rate={c.fulfillment_rate} />
        <p className="text-[10px] text-gray-300 mt-0.5">{c.total_received}/{c.total_requested} uds</p>
      </td>
      <td className="px-3 py-3 text-center">
        {c.missing_items > 0 ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
            <AlertTriangle size={10} /> {c.missing_items}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-green-100 text-green-700 px-2 py-0.5 rounded-full">
            <CheckCircle size={10} /> Completo
          </span>
        )}
      </td>
    </tr>
  );
}

// ─── Main View ─────────────────────────────────────────────────
export function SupermercadoAnalyticsView() {
  const navigate = useNavigate();
  const [products, setProducts] = useState<ProductStat[]>([]);
  const [cycles, setCycles] = useState<CycleStat[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<TabKey>('products');
  const [sortKey, setSortKey] = useState<SortKey>('demand');
  const [filterSection, setFilterSection] = useState<string>('all');
  const [showOnlyOrdered, setShowOnlyOrdered] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch('/analytics');
      setProducts((data.products as Record<string, unknown>[]).map(normalizeProduct));
      setCycles((data.cycles as Record<string, unknown>[]).map(normalizeCycle));
      setSummary({
        closed_cycles: num(data.summary.closed_cycles),
        avg_fulfillment_rate: numOrNull(data.summary.avg_fulfillment_rate),
        avg_duration_hours: numOrNull(data.summary.avg_duration_hours),
      });
    } catch (e: unknown) {
      setError((e as Error).message || 'Error cargando datos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // sections list
  const sections = useMemo(() => {
    const s = new Set(products.map(p => p.section_name));
    return Array.from(s).sort();
  }, [products]);

  // sorted + filtered products
  const sortedProducts = useMemo(() => {
    let list = [...products];
    if (filterSection !== 'all') list = list.filter(p => p.section_name === filterSection);
    if (showOnlyOrdered) list = list.filter(p => p.order_count > 0);

    switch (sortKey) {
      case 'demand':
        list.sort((a, b) => Number(b.avg_received) - Number(a.avg_received) || b.order_count - a.order_count);
        break;
      case 'fulfillment_asc':
        list.sort((a, b) => (a.fulfillment_rate ?? 200) - (b.fulfillment_rate ?? 200));
        break;
      case 'fulfillment_desc':
        list.sort((a, b) => (b.fulfillment_rate ?? -1) - (a.fulfillment_rate ?? -1));
        break;
      case 'last_order':
        list.sort((a, b) => (b.last_order_date ?? '').localeCompare(a.last_order_date ?? ''));
        break;
      case 'urgency':
        list.sort((a, b) => {
          const da = urgencyDays(a) ?? 9999;
          const db = urgencyDays(b) ?? 9999;
          return da - db;
        });
        break;
      case 'name':
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
    }
    return list;
  }, [products, sortKey, filterSection, showOnlyOrdered]);

  // KPI derivations
  const urgentCount = useMemo(
    () => products.filter(p => { const d = urgencyDays(p); return d !== null && d <= 3; }).length,
    [products]
  );

  const neverOrderedCount = useMemo(
    () => products.filter(p => p.order_count === 0).length,
    [products]
  );

  const topProduct = useMemo(() => {
    if (!products.length) return null;
    return [...products].sort((a, b) => Number(b.avg_received) - Number(a.avg_received))[0];
  }, [products]);

  const cycleFulfillmentTrend = useMemo(() => {
    if (cycles.length < 2) return null;
    const recent = [...cycles].slice(0, Math.ceil(cycles.length / 2));
    const older = [...cycles].slice(Math.ceil(cycles.length / 2));
    const avgRecent = recent.reduce((a, c) => a + (c.fulfillment_rate ?? 0), 0) / recent.length;
    const avgOlder = older.reduce((a, c) => a + (c.fulfillment_rate ?? 0), 0) / older.length;
    return avgRecent - avgOlder; // positive = improving
  }, [cycles]);

  return (
    <div className="h-screen overflow-y-auto bg-gray-50" style={{ fontFamily: 'Poppins, system-ui, sans-serif' }}>

      {/* Header */}
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-5xl mx-auto flex items-center gap-3 px-4 py-3">
          <button
            onClick={() => navigate('/supermercado/admin')}
            className="p-2 rounded-xl hover:bg-gray-100 transition-colors text-gray-600"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="flex-1">
            <h1 className="text-base font-bold text-gray-800 flex items-center gap-2">
              <BarChart2 size={18} className="text-indigo-500" />
              Análisis predictivo
            </h1>
            <p className="text-xs text-gray-400">Estadísticas de pedidos y consumos</p>
          </div>
          <button
            onClick={load}
            className="p-2 rounded-xl hover:bg-gray-100 transition-colors text-gray-500"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Tabs */}
        <div className="max-w-5xl mx-auto flex gap-1 px-4 pb-3">
          {([['products', '📦 Productos'], ['cycles', '🔄 Ciclos']] as [TabKey, string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === key ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-4 space-y-5">
        {loading && (
          <div className="flex justify-center py-20 text-gray-300">
            <RefreshCw size={32} className="animate-spin" />
          </div>
        )}

        {!loading && error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-700 text-center">
            ⚠️ {error}
            <button onClick={load} className="block mx-auto mt-2 underline text-xs">Reintentar</button>
          </div>
        )}

        {!loading && !error && summary && (
          <>
            {/* ── KPI Cards ── */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <KpiCard
                icon={<ShoppingCart size={18} className="text-indigo-600" />}
                label="Ciclos cerrados"
                value={String(summary.closed_cycles)}
                sub={summary.avg_duration_hours != null ? `duración prom. ${summary.avg_duration_hours}h` : undefined}
                color="bg-indigo-50 text-indigo-800"
              />
              <KpiCard
                icon={summary.avg_fulfillment_rate != null && summary.avg_fulfillment_rate >= 80
                  ? <TrendingUp size={18} className="text-green-600" />
                  : <TrendingDown size={18} className="text-red-500" />
                }
                label="Cumplimiento prom."
                value={summary.avg_fulfillment_rate != null ? `${summary.avg_fulfillment_rate}%` : '—'}
                sub={cycleFulfillmentTrend != null
                  ? `${cycleFulfillmentTrend > 0 ? '▲' : '▼'} ${Math.abs(Math.round(cycleFulfillmentTrend))}% vs ciclos anteriores`
                  : undefined}
                color={summary.avg_fulfillment_rate != null && summary.avg_fulfillment_rate >= 80
                  ? 'bg-green-50 text-green-800'
                  : 'bg-red-50 text-red-800'}
              />
              <KpiCard
                icon={<AlertTriangle size={18} className="text-orange-500" />}
                label="Reordenar pronto"
                value={String(urgentCount)}
                sub="productos en ≤ 3 días"
                color={urgentCount > 0 ? 'bg-orange-50 text-orange-800' : 'bg-gray-50 text-gray-600'}
              />
              <KpiCard
                icon={<Package size={18} className="text-gray-500" />}
                label="Mayor demanda"
                value={topProduct?.name.split(' ')[0] ?? '—'}
                sub={topProduct ? `x${Number(topProduct.avg_received).toFixed(1)} por ciclo` : undefined}
                color="bg-gray-100 text-gray-700"
              />
            </div>

            {/* ── Products tab ── */}
            <AnimatePresence mode="wait">
              {tab === 'products' && (
                <motion.div key="products" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>

                  {/* Filters */}
                  <div className="flex flex-wrap gap-2 items-center mb-3">
                    {/* Section chips */}
                    <div className="flex gap-1.5 overflow-x-auto pb-1 flex-1">
                      <button
                        onClick={() => setFilterSection('all')}
                        className={`flex-shrink-0 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                          filterSection === 'all' ? 'bg-indigo-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                      >
                        Todas
                      </button>
                      {sections.map(s => (
                        <button
                          key={s}
                          onClick={() => setFilterSection(s)}
                          className={`flex-shrink-0 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                            filterSection === s ? 'bg-indigo-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>

                    <button
                      onClick={() => setShowOnlyOrdered(v => !v)}
                      className={`flex-shrink-0 flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                        showOnlyOrdered ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      <Layers size={11} />
                      Solo con historial
                    </button>
                  </div>

                  {/* Sort bar */}
                  <div className="flex gap-4 px-4 py-2 bg-white border border-gray-100 rounded-2xl mb-2 overflow-x-auto">
                    <span className="text-[11px] text-gray-400 uppercase tracking-wide font-semibold flex-shrink-0 self-center">Ordenar:</span>
                    {([
                      ['demand', 'Mayor demanda'],
                      ['urgency', 'Urgencia'],
                      ['fulfillment_asc', 'Menor cumpl.'],
                      ['fulfillment_desc', 'Mayor cumpl.'],
                      ['last_order', 'Último pedido'],
                      ['name', 'Nombre'],
                    ] as [SortKey, string][]).map(([key, label]) => (
                      <SortBtn
                        key={key}
                        label={label}
                        active={sortKey === key}
                        dir={SORT_DIRS[key]}
                        onClick={() => setSortKey(key)}
                      />
                    ))}
                  </div>

                  {/* Table */}
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="border-b border-gray-100 bg-gray-50">
                            <th className="px-4 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide">Producto</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide text-center">Pedidos</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide text-center">
                              <span className="flex items-center gap-1 justify-center">
                                <TrendingUp size={10} /> Demanda
                              </span>
                            </th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide">Cumplimiento</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide text-center">Último</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide text-center">
                              <span className="flex items-center gap-1 justify-center">
                                <Calendar size={10} /> Ciclo
                              </span>
                            </th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide">Próximo</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide">Tienda</th>
                          </tr>
                        </thead>
                        <tbody>
                          <AnimatePresence>
                            {sortedProducts.map(p => (
                              <ProductAnalyticsRow key={p.id} p={p} />
                            ))}
                          </AnimatePresence>
                        </tbody>
                      </table>
                    </div>

                    {sortedProducts.length === 0 && (
                      <div className="text-center py-10 text-gray-400 text-sm">
                        Sin productos para mostrar
                      </div>
                    )}

                    <div className="px-4 py-2.5 border-t border-gray-50 bg-gray-50 text-[11px] text-gray-400 flex gap-4 flex-wrap">
                      <span>
                        <span className="w-2 h-2 inline-block rounded-full bg-green-400 mr-1" />≥90% cumplimiento
                      </span>
                      <span>
                        <span className="w-2 h-2 inline-block rounded-full bg-yellow-400 mr-1" />60–89%
                      </span>
                      <span>
                        <span className="w-2 h-2 inline-block rounded-full bg-red-400 mr-1" />&lt;60%
                      </span>
                      <span className="ml-auto">
                        {neverOrderedCount > 0 && `${neverOrderedCount} productos sin historial (opacados)`}
                      </span>
                    </div>
                  </div>

                  {/* Urgency spotlight */}
                  {products.filter(p => (urgencyDays(p) ?? 999) <= 0).length > 0 && (
                    <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
                      <p className="text-xs font-bold text-red-700 uppercase tracking-wide mb-2 flex items-center gap-1">
                        <AlertTriangle size={12} /> Atrasados — pedir ya
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {products
                          .filter(p => (urgencyDays(p) ?? 999) <= 0)
                          .sort((a, b) => (urgencyDays(a) ?? 0) - (urgencyDays(b) ?? 0))
                          .map(p => (
                            <span key={p.id} className="bg-red-100 text-red-800 text-xs font-semibold px-3 py-1 rounded-full">
                              {p.name} ({Math.abs(urgencyDays(p)!)}d)
                            </span>
                          ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}

              {/* ── Cycles tab ── */}
              {tab === 'cycles' && (
                <motion.div key="cycles" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="border-b border-gray-100 bg-gray-50">
                            <th className="px-4 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide">Ciclo</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide">Fecha cierre</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide text-center">Duración</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide text-center">Ítems</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide">Cumplimiento</th>
                            <th className="px-3 py-2.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide text-center">Faltantes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {cycles.map(c => <CycleRow key={c.id} c={c} />)}
                        </tbody>
                      </table>
                    </div>

                    {cycles.length === 0 && (
                      <div className="text-center py-10 text-gray-400 text-sm">
                        <ShoppingCart size={28} className="mx-auto mb-2 opacity-30" />
                        Sin ciclos cerrados aún
                      </div>
                    )}
                  </div>

                  {/* Trend mini chart (text-based) */}
                  {cycles.length >= 2 && (
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-1">
                        <TrendingUp size={12} /> Tendencia de cumplimiento (más antiguo → izq, más reciente → der)
                      </p>
                      <div className="flex items-end gap-2 h-20">
                        {[...cycles].reverse().map((c) => {
                          const rate = c.fulfillment_rate ?? 0;
                          return (
                            <div key={c.id} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                              <span className="text-[10px] text-gray-500 font-semibold">{rate.toFixed(0)}%</span>
                              <div className="w-full rounded-t-md" style={{
                                height: `${Math.max(4, rate * 0.56)}px`,
                                background: rate >= 90 ? '#4ade80' : rate >= 60 ? '#facc15' : '#f87171',
                              }} />
                              <span className="text-[9px] text-gray-300 truncate w-full text-center">#{c.id}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </div>
  );
}

export default SupermercadoAnalyticsView;

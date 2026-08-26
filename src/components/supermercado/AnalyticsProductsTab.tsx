import { AnimatePresence } from 'framer-motion';
import {
  AlertTriangle, TrendingUp, ChevronDown, ChevronUp, Minus, Calendar, Layers,
} from 'lucide-react';
import type { SortKey } from './analyticsTypes';
import { SORT_DIRS } from './analyticsTypes';
import { urgencyDays } from './analyticsFormat';
import { ProductAnalyticsRow } from './ProductAnalyticsRow';
import type { AnalyticsData } from './useAnalyticsData';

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

export function AnalyticsProductsTab({ data }: { data: AnalyticsData }) {
  const {
    products, sections, sortedProducts, neverOrderedCount,
    sortKey, setSortKey,
    filterSection, setFilterSection,
    showOnlyOrdered, setShowOnlyOrdered,
  } = data;

  return (
    <>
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
    </>
  );
}

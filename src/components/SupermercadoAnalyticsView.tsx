/**
 * SupermercadoAnalyticsView
 * Análisis estadístico de pedidos y consumos para planificación predictiva.
 * Ruta: /supermercado/analytics
 */
import { LoadingState } from './ui';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, RefreshCw, BarChart2 } from 'lucide-react';
import type { TabKey } from './supermercado/analyticsTypes';
import { useAnalyticsData } from './supermercado/useAnalyticsData';
import { AnalyticsKpiCards } from './supermercado/AnalyticsKpiCards';
import { AnalyticsProductsTab } from './supermercado/AnalyticsProductsTab';
import { AnalyticsCyclesTab } from './supermercado/AnalyticsCyclesTab';

// ─── Main View ─────────────────────────────────────────────────
export function SupermercadoAnalyticsView() {
  const navigate = useNavigate();
  const data = useAnalyticsData();
  const {
    cycles, summary, loading, error, load,
    urgentCount, topProduct, cycleFulfillmentTrend,
  } = data;

  const [tab, setTab] = useState<TabKey>('products');

  return (
    <div className="h-dvh overflow-y-auto bg-gray-50 font-body">

      {/* Header */}
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-5xl mx-auto flex items-center gap-3 px-4 py-3">
          <button
            onClick={() => navigate('/supermercado/admin')}
            aria-label="Volver"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl hover:bg-gray-100 transition-colors text-gray-600"
          >
            <ArrowLeft size={20} aria-hidden="true" />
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
            aria-label="Actualizar"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl hover:bg-gray-100 transition-colors text-gray-600"
          >
            <RefreshCw aria-hidden="true" size={18} className={loading ? 'animate-spin' : ''} />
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
          <LoadingState message="Cargando análisis..." />
        )}

        {!loading && error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-700 text-center">
            ⚠️ {error}
            <button onClick={load} className="block mx-auto mt-2 underline text-xs">Reintentar</button>
          </div>
        )}

        {!loading && !error && summary && (
          <>
            <AnalyticsKpiCards
              summary={summary}
              urgentCount={urgentCount}
              topProduct={topProduct}
              cycleFulfillmentTrend={cycleFulfillmentTrend}
            />

            <AnimatePresence mode="wait">
              {tab === 'products' && (
                <motion.div key="products" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                  <AnalyticsProductsTab data={data} />
                </motion.div>
              )}

              {tab === 'cycles' && (
                <motion.div key="cycles" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                  <AnalyticsCyclesTab cycles={cycles} />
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

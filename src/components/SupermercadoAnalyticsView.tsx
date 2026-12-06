/**
 * SupermercadoAnalyticsView
 * Análisis estadístico de pedidos y consumos para planificación predictiva.
 * Ruta: /supermercado/analytics
 */
import { Button, IconButton, LoadingState } from './ui';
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
          <IconButton label="Volver" onClick={() => navigate('/supermercado/admin')}>
            <ArrowLeft size={20} aria-hidden="true" />
          </IconButton>
          <div className="flex-1">
            <h1 className="text-base font-bold text-gray-800 flex items-center gap-2">
              <BarChart2 size={18} className="text-indigo-500" />
              Análisis predictivo
            </h1>
            <p className="text-xs text-gray-400">Estadísticas de pedidos y consumos</p>
          </div>
          <IconButton label="Actualizar" onClick={load}>
            <RefreshCw aria-hidden="true" size={18} className={loading ? 'animate-spin' : ''} />
          </IconButton>
        </div>

        {/* Tabs */}
        <div className="max-w-5xl mx-auto flex gap-1 px-4 pb-3">
          {([['products', '📦 Productos'], ['cycles', '🔄 Ciclos']] as [TabKey, string][]).map(([key, label]) => (
            <Button variant="toggle" size="sm" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
              {label}
            </Button>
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
            <Button variant="ghost" size="sm" className="mx-auto mt-2 underline" onClick={load}>Reintentar</Button>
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

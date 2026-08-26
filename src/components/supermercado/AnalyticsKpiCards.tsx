import type { ReactNode } from 'react';
import {
  TrendingUp, TrendingDown, AlertTriangle, Package, ShoppingCart,
} from 'lucide-react';
import type { ProductStat, Summary } from './analyticsTypes';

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

interface AnalyticsKpiCardsProps {
  summary: Summary;
  urgentCount: number;
  topProduct: ProductStat | null;
  cycleFulfillmentTrend: number | null;
}

export function AnalyticsKpiCards({
  summary, urgentCount, topProduct, cycleFulfillmentTrend,
}: AnalyticsKpiCardsProps) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <KpiCard
        icon={<ShoppingCart size={18} className="text-indigo-600" />}
        label="Ciclos cerrados"
        value={String(summary.closedCycles)}
        sub={summary.avgDurationHours != null ? `duración prom. ${summary.avgDurationHours}h` : undefined}
        color="bg-indigo-50 text-indigo-800"
      />
      <KpiCard
        icon={summary.avgFulfillmentRate != null && summary.avgFulfillmentRate >= 80
          ? <TrendingUp size={18} className="text-green-600" />
          : <TrendingDown size={18} className="text-red-500" />
        }
        label="Cumplimiento prom."
        value={summary.avgFulfillmentRate != null ? `${summary.avgFulfillmentRate}%` : '—'}
        sub={cycleFulfillmentTrend != null
          ? `${cycleFulfillmentTrend > 0 ? '▲' : '▼'} ${Math.abs(Math.round(cycleFulfillmentTrend))}% vs ciclos anteriores`
          : undefined}
        color={summary.avgFulfillmentRate != null && summary.avgFulfillmentRate >= 80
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
        sub={topProduct ? `x${Number(topProduct.avgReceived).toFixed(1)} por ciclo` : undefined}
        color="bg-gray-100 text-gray-700"
      />
    </div>
  );
}

import { AlertTriangle, CheckCircle, ShoppingCart, TrendingUp } from 'lucide-react';
import type { CycleStat } from './analyticsTypes';
import { daysFromNow, fmtDate } from './analyticsFormat';
import { FulfillmentBar } from './FulfillmentBar';

// ─── Cycle Row ────────────────────────────────────────────────
function CycleRow({ c }: { c: CycleStat }) {
  const daysAgo = daysFromNow(c.closedAt);
  const ageLabel = daysAgo !== null ? `hace ${Math.abs(daysAgo)}d` : '—';
  const durationLabel = c.durationHours < 24
    ? `${c.durationHours}h`
    : `${Math.round(c.durationHours / 24)}d`;

  return (
    <tr className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
      <td className="px-4 py-3 text-sm font-semibold text-gray-700">#{c.id}</td>
      <td className="px-3 py-3">
        <div className="flex flex-col">
          <span className="text-xs font-medium text-gray-600">{fmtDate(c.closedAt)}</span>
          <span className="text-[10px] text-gray-400">{ageLabel}</span>
        </div>
      </td>
      <td className="px-3 py-3 text-center">
        <span className="text-sm font-bold text-gray-600">{durationLabel}</span>
      </td>
      <td className="px-3 py-3 text-center">
        <span className="text-sm font-semibold text-gray-700">{c.itemsCount}</span>
      </td>
      <td className="px-3 py-3">
        <FulfillmentBar rate={c.fulfillmentRate} />
        <p className="text-[10px] text-gray-300 mt-0.5">{c.totalReceived}/{c.totalRequested} uds</p>
      </td>
      <td className="px-3 py-3 text-center">
        {c.missingItems > 0 ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
            <AlertTriangle size={10} /> {c.missingItems}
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

export function AnalyticsCyclesTab({ cycles }: { cycles: CycleStat[] }) {
  return (
    <>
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
              const rate = c.fulfillmentRate ?? 0;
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
    </>
  );
}

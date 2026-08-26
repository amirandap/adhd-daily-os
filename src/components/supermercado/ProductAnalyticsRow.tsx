import { motion } from 'framer-motion';
import { Store } from 'lucide-react';
import type { ProductStat } from './analyticsTypes';
import { fmtDateShort, predictedNext, urgencyDays } from './analyticsFormat';
import { FulfillmentBar } from './FulfillmentBar';
import { UrgencyBadge } from './UrgencyBadge';

// ─── Product Row ──────────────────────────────────────────────
export function ProductAnalyticsRow({ p }: { p: ProductStat }) {
  const next = predictedNext(p);
  const urgDays = urgencyDays(p);
  const gap = p.avgGapDays ?? p.frequencyDays;

  return (
    <motion.tr
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${
        p.orderCount === 0 ? 'opacity-50' : ''
      }`}
    >
      {/* Product name */}
      <td className="px-4 py-3">
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-gray-800">{p.name}</span>
          {p.alias && <span className="text-[11px] text-gray-400 italic">{p.alias}</span>}
          <span className="text-[10px] text-gray-300 mt-0.5">{p.sectionName}</span>
        </div>
      </td>

      {/* Orders */}
      <td className="px-3 py-3 text-center">
        {p.orderCount > 0 ? (
          <div className="flex flex-col items-center">
            <span className="text-sm font-bold text-gray-700">{p.orderCount}</span>
            <span className="text-[10px] text-gray-400">pedidos</span>
          </div>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </td>

      {/* Avg received */}
      <td className="px-3 py-3 text-center">
        {p.orderCount > 0 ? (
          <div className="flex flex-col items-center">
            <span className="text-sm font-bold text-indigo-600">{Number(p.avgReceived).toFixed(1)}</span>
            <span className="text-[10px] text-gray-400">x ciclo</span>
          </div>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </td>

      {/* Fulfillment */}
      <td className="px-3 py-3">
        <FulfillmentBar rate={p.fulfillmentRate} />
        {p.orderCount > 0 && (
          <p className="text-[10px] text-gray-300 mt-0.5">
            {p.totalReceived}/{p.totalRequested} uds
          </p>
        )}
      </td>

      {/* Last order */}
      <td className="px-3 py-3 text-center">
        <span className="text-xs text-gray-500">{fmtDateShort(p.lastOrderDate)}</span>
      </td>

      {/* Gap / freq */}
      <td className="px-3 py-3 text-center">
        {gap != null ? (
          <div className="flex flex-col items-center">
            <span className="text-sm font-semibold text-gray-600">{gap}d</span>
            <span className="text-[10px] text-gray-300">{p.avgGapDays != null ? 'histórico' : 'config'}</span>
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
        {p.preferredStore ? (
          <span className="text-xs text-blue-600 font-medium flex items-center gap-0.5">
            <Store size={10} />{p.preferredStore}
          </span>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </td>
    </motion.tr>
  );
}

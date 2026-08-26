import { fulfillmentColor, fulfillmentTextColor } from './analyticsFormat';

// ─── Fulfillment Bar ──────────────────────────────────────────
export function FulfillmentBar({ rate }: { rate: number | null }) {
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

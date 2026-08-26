import { AlertTriangle, Clock } from 'lucide-react';

// ─── Urgency Badge ────────────────────────────────────────────
export function UrgencyBadge({ days }: { days: number | null }) {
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

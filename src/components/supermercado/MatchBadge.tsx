import type { MatchStatus } from './types';
import { MATCH_CFG } from './invoiceStatusConfig';

// ─── Small MatchBadge ────────────────────────────────────────────────────────

export function MatchBadge({ status }: { status: MatchStatus }) {
  const { label, bg, text, icon } = MATCH_CFG[status] ?? MATCH_CFG.UNMATCHED;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${bg} ${text}`}>
      {icon}{label}
    </span>
  );
}

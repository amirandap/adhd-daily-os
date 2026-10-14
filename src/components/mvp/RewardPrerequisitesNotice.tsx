import type { RewardPrerequisiteStatus } from '../../models/interfaces';

interface Props {
  status?: RewardPrerequisiteStatus | null;
  compact?: boolean;
}

/** Reusable visual indicator. The backend independently enforces these rules. */
export function RewardPrerequisitesNotice({ status, compact = false }: Props) {
  if (!status || status.eligible || status.missing.length === 0) return null;
  const missingNames = status.missing.map(rule => rule.taskName);
  return (
    <div role="status" aria-live="polite"
      className={`rounded-xl border border-amber-300 bg-amber-50 text-amber-950 p-3 ${compact ? 'text-xs' : 'text-sm'}`}>
      <p className="font-extrabold">🔒 Completa antes de desbloquear</p>
      <ul className="mt-1 space-y-1 list-disc list-inside">
        {missingNames.map((name, index) => <li key={index}>{name}</li>)}
      </ul>
      <p className="mt-1 font-semibold">Las monedas no reemplazan estas actividades.</p>
    </div>
  );
}

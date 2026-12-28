import { useNow } from '../../hooks/useNow';
import { useTimerSettings } from '../../hooks/useTimerSettings';
import { useTransitionWarning } from '../../hooks/useTransitionWarning';
import { isTimerActive } from '../../utils/timerMath';
import { VisualTimer } from './VisualTimer';

interface StepTimeCueProps {
  blockId: string;
  start: Date;
  end: Date;
  isCurrent: boolean;
  nextTitle?: string;
}

/** Temporizador visual + aviso de transición para el paso actual. No muestra nada sin ventana válida. */
export function StepTimeCue({ blockId, start, end, isCurrent, nextTitle }: StepTimeCueProps) {
  const now = useNow(15_000);
  const [settings] = useTimerSettings();
  const { message, dismiss } = useTransitionWarning({
    blockId, start, end, now, isCurrent, enabled: settings.warningsEnabled, nextTitle,
  });
  const showTimer = settings.timerEnabled && isCurrent && isTimerActive(start, end, now);

  return (
    <>
      {showTimer && <div className="mt-5"><VisualTimer start={start} end={end} now={now} /></div>}
      <div role="status" aria-live="polite" aria-atomic="true">
        {message && (
          <p className="mx-auto mt-5 flex max-w-lg items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-left text-base font-semibold text-amber-900">
            <span className="flex-1">{message}</span>
            <button type="button" onClick={dismiss} aria-label="Cerrar aviso" className="-my-1 min-h-11 min-w-11 rounded-xl text-amber-800 hover:bg-amber-100 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-amber-700">✕</button>
          </p>
        )}
      </div>
    </>
  );
}

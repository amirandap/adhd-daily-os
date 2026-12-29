import { useEffect, useState } from 'react';
import { ApiError } from '../core/services/api.service';
import { useUndoRedemption } from '../hooks/mutations';
import {
  describeUndoError,
  isTerminalUndoError,
  undoButtonLabel,
  undoCountdownText,
  undoSecondsLeft,
  undoSuccessMessage,
  type ActiveUndo,
} from '../utils/purchaseUndo';

const TICK_MS = 250;
const RESULT_VISIBLE_MS = 4000;

type Result = { kind: 'success' | 'error'; message: string } | null;

interface UndoPurchaseBarProps {
  undo: ActiveUndo;
  /** La barra terminó (venció, se deshizo o falló sin remedio): el toast puede cerrarse. */
  onDone: () => void;
}

/**
 * Botón "Deshacer compra" con cuenta regresiva. Texto + número (no solo color),
 * cuenta en `role="timer"` sin anuncios por segundo, y resultado en una región
 * `status`/`alert` para lectores de pantalla.
 */
export function UndoPurchaseBar({ undo, onDone }: UndoPurchaseBarProps) {
  const mutation = useUndoRedemption();
  const [now, setNow] = useState(() => Date.now());
  const [result, setResult] = useState<Result>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const secondsLeft = undoSecondsLeft(undo.expiresAt, now);
  const expired = secondsLeft === 0;
  const isOpen = !finished && !expired;

  useEffect(() => {
    if (!isOpen) return;
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, [isOpen]);

  // Venció sin deshacer (y sin petición en vuelo): se cierra la barra.
  useEffect(() => {
    if (expired && !finished && !mutation.isPending && !result) onDone();
  }, [expired, finished, mutation.isPending, result, onDone]);

  // Tras mostrar el resultado unos segundos, se cierra.
  useEffect(() => {
    if (!result) return;
    const id = setTimeout(onDone, RESULT_VISIBLE_MS);
    return () => clearTimeout(id);
  }, [result, onDone]);

  const handleUndo = () => {
    if (mutation.isPending || finished) return;
    setRetryError(null);
    mutation.mutate(undo.redemptionId, {
      onSuccess: (response) => {
        setFinished(true);
        setResult({ kind: 'success', message: undoSuccessMessage(response.coinsRefunded) });
      },
      onError: (error) => {
        const code = error instanceof ApiError ? error.code : null;
        const message = describeUndoError(code);
        if (isTerminalUndoError(code)) {
          setFinished(true);
          setResult({ kind: 'error', message });
        } else {
          setRetryError(message);
        }
      },
    });
  };

  return (
    <div
      role="region"
      aria-label="Deshacer compra"
      className="fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-toast flex justify-center px-4"
    >
      <div className="w-full max-w-md rounded-2xl border-4 border-gray-900 bg-white p-4 text-gray-900 shadow-2xl">
        {result ? (
          <p
            role={result.kind === 'error' ? 'alert' : 'status'}
            className="text-lg font-bold"
          >
            {result.kind === 'success' ? '↩️ ' : '⚠️ '}
            {result.message}
          </p>
        ) : (
          <>
            <p className="sr-only" role="status">
              Puedes deshacer esta compra durante unos segundos.
            </p>
            <p role="timer" aria-live="off" className="mb-2 text-base font-semibold">
              {undoCountdownText(secondsLeft)}
            </p>
            {retryError && (
              <p role="alert" className="mb-2 text-base font-bold text-red-700">
                ⚠️ {retryError}
              </p>
            )}
            <button
              type="button"
              onClick={handleUndo}
              disabled={mutation.isPending || !isOpen}
              className="min-h-[48px] w-full rounded-xl border-2 border-gray-900 bg-gray-100 px-4 py-2 text-lg font-bold
                         hover:bg-gray-200 focus-visible:outline-solid focus-visible:outline-4 focus-visible:outline-offset-2
                         focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {mutation.isPending ? 'Deshaciendo…' : `↩️ ${undoButtonLabel(secondsLeft)}`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

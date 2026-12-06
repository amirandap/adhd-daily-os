import { useModalA11y } from '../hooks/useModalA11y';
import { Button } from './ui';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Diálogo de confirmación genérico (reemplaza window.confirm). El botón de confirmar nombra la acción. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancelar',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: true, onClose: onCancel });

  return (
    <div className="fixed inset-0 z-modal-top grid place-items-center p-4 bg-black/40" onClick={onCancel}>
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        tabIndex={-1}
        className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="confirm-dialog-title" className="text-lg font-bold text-gray-800 mb-2">{title}</h3>
        <p id="confirm-dialog-message" className="text-sm text-gray-700">{message}</p>
        <div className="flex gap-3 mt-6">
          <Button variant="ghost" className="flex-1 bg-gray-100" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={destructive ? 'danger' : 'success'} className="flex-1" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

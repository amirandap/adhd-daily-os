import { useId } from 'react';
import type { ReactNode } from 'react';
import { useModalA11y } from '../../hooks/useModalA11y';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Título visible; se enlaza con aria-labelledby. */
  title: string;
  children: ReactNode;
  /** Ancho máximo del panel (clase Tailwind). */
  maxWidth?: string;
  closeOnBackdrop?: boolean;
  /** Clases extra para el panel. */
  className?: string;
}

/** Overlay + diálogo accesible (foco atrapado, Escape, foco devuelto). */
export function Modal({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = 'max-w-md',
  closeOnBackdrop = true,
  className = '',
}: ModalProps) {
  const titleId = useId();
  const ref = useModalA11y<HTMLDivElement>({ isOpen, onClose });
  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-modal flex items-center justify-center bg-black/50 p-2 sm:p-4"
      onClick={closeOnBackdrop ? onClose : undefined}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[90dvh] w-full ${maxWidth} overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6 ${className}`}
      >
        <h2 id={titleId} className="mb-3 text-xl font-bold text-gray-900">{title}</h2>
        {children}
      </div>
    </div>
  );
}

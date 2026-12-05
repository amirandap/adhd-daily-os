import { useId } from 'react';
import { motion } from 'framer-motion';
import { useModalA11y } from '../../hooks/useModalA11y';
import { Trash2 } from 'lucide-react';

interface InvoiceDeleteModalProps {
  onCancel: () => void;
  onConfirm: () => void;
}

export function InvoiceDeleteModal({ onCancel, onConfirm }: InvoiceDeleteModalProps) {
  const titleId = useId();
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: true, onClose: onCancel });
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onCancel}
    >
      <motion.div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-center space-y-4">
          <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto">
            <Trash2 size={24} className="text-red-600" />
          </div>
          <div>
            <h3 id={titleId} className="font-bold text-gray-900">¿Eliminar factura?</h3>
            <p className="text-sm text-gray-500 mt-1">
              Se eliminará el PDF y todos los ítems parseados. Esta acción no se puede deshacer.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={onCancel}
              className="flex-1 min-h-11 py-2.5 rounded-xl border border-gray-200 text-gray-700 font-medium text-sm hover:bg-gray-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={onConfirm}
              className="flex-1 min-h-11 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm transition-colors"
            >
              Eliminar
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

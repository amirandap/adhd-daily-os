import { useState } from 'react';
import { motion } from 'framer-motion';
import type { Product } from './types';

// ─── Delete Confirm Modal ──────────────────────────────────────
export function ConfirmModal({
  product,
  onConfirm,
  onClose,
}: {
  product: Product;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="bg-white rounded-3xl shadow-2xl p-6 max-w-sm w-full text-center"
      >
        <span className="text-5xl block mb-3">🗑️</span>
        <h3 className="text-lg font-bold text-gray-800 mb-1">Desactivar producto</h3>
        <p className="text-sm text-gray-500 mb-5">
          <strong className="text-gray-800">{product.name}</strong> quedará inactivo y no aparecerá en la lista.
          Puedes reactivarlo después.
        </p>
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-semibold"
          >
            Cancelar
          </button>
          <button
            disabled={saving}
            onClick={async () => { setSaving(true); await onConfirm(); }}
            className="flex-1 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-bold transition-colors disabled:opacity-50"
          >
            {saving ? 'Desactivando...' : 'Desactivar'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

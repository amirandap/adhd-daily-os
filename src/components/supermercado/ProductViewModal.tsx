import { useEffect, useId, useState } from 'react';
import { useModalA11y } from '../../hooks/useModalA11y';
import { motion } from 'framer-motion';
import {
  Edit2, RefreshCw, X,
  Store, DollarSign, Package, Barcode,
  Clock, ShoppingCart,
} from 'lucide-react';
import { apiFetch } from './api';
import type { Product } from './types';

// ─── Product History Types ────────────────────────────────────
interface OrderHistoryEntry {
  cycleId: number;
  receiptId: number;
  requestedQuantity: number;
  receivedQuantity: number;
  closedAt: string | null;
}

// ─── Product View Modal ────────────────────────────────────────
export function ProductViewModal({
  product,
  onEdit,
  onClose,
}: {
  product: Product;
  onEdit: () => void;
  onClose: () => void;
}) {
  const [history, setHistory] = useState<OrderHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const titleId = useId();
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: true, onClose });

  useEffect(() => {
    apiFetch(`/products/${product.id}/history`)
      .then(data => setHistory(data))
      .catch(() => setHistory([]))
      .finally(() => setLoadingHistory(false));
  }, [product.id]);

  const formatDate = (iso: string | null) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-modal bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 60, opacity: 0 }}
        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 bg-gray-50">
          <span className="text-2xl">📦</span>
          <div className="flex-1 min-w-0">
            <h2 id={titleId} className="text-base font-bold text-gray-800 truncate">{product.name}</h2>
            {product.alias && (
              <p className="text-xs text-gray-400 italic truncate">{product.alias}</p>
            )}
          </div>
          <button
            onClick={onEdit}
            className="flex items-center gap-1.5 min-h-11 bg-indigo-600 hover:bg-indigo-700 text-white px-3 rounded-xl text-xs font-semibold transition-colors"
          >
            <Edit2 size={13} />
            Editar
          </button>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-full hover:bg-gray-200 transition-colors text-gray-500 ml-1"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-5 flex-1 overflow-y-auto">

          {/* Info chips */}
          <div className="flex flex-wrap gap-2">
            <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold ${
              product.active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
            }`}>
              {product.active ? '✅ Activo' : '⚫ Inactivo'}
            </span>
            {product.pending === 1 && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
                ⚠️ Pendiente
              </span>
            )}
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">
              {product.sectionName}
            </span>
          </div>

          {/* Details grid */}
          <div className="grid grid-cols-2 gap-3">
            {product.preferredStore && (
              <div className="bg-blue-50 rounded-2xl p-3">
                <p className="text-[10px] font-bold text-blue-400 uppercase tracking-wide flex items-center gap-1 mb-0.5">
                  <Store size={10} /> Tienda
                </p>
                <p className="text-sm font-semibold text-blue-800">{product.preferredStore}</p>
              </div>
            )}
            {product.maxPrice != null && (
              <div className="bg-green-50 rounded-2xl p-3">
                <p className="text-[10px] font-bold text-green-500 uppercase tracking-wide flex items-center gap-1 mb-0.5">
                  <DollarSign size={10} /> Precio máx.
                </p>
                <p className="text-sm font-semibold text-green-800">${Number(product.maxPrice).toFixed(2)}</p>
              </div>
            )}
            <div className="bg-gray-50 rounded-2xl p-3">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide flex items-center gap-1 mb-0.5">
                <Package size={10} /> Cantidad
              </p>
              <p className="text-sm font-semibold text-gray-700">x{product.defaultQuantity}</p>
            </div>
            {product.frequencyDays != null && (
              <div className="bg-gray-50 rounded-2xl p-3">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide flex items-center gap-1 mb-0.5">
                  <Clock size={10} /> Frecuencia
                </p>
                <p className="text-sm font-semibold text-gray-700">cada {product.frequencyDays} días</p>
              </div>
            )}
          </div>

          {/* Barcodes */}
          {(product.barcodes?.length ?? 0) > 0 && (
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide flex items-center gap-1 mb-2">
                <Barcode size={10} /> Códigos de barra
              </p>
              <div className="flex flex-col gap-1.5">
                {product.barcodes!.map((bc, i) => (
                  <div key={i} className="flex items-center gap-2 bg-gray-50 border border-gray-100 rounded-xl px-3 py-1.5">
                    <span className="font-mono text-sm text-gray-800 flex-1">{bc.code}</span>
                    {bc.brand && <span className="text-xs text-gray-400 italic">{bc.brand}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Order history */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide flex items-center gap-1 mb-3">
              <ShoppingCart size={10} /> Historial de pedidos
            </p>

            {loadingHistory ? (
              <div className="flex justify-center py-6 text-gray-300">
                <RefreshCw size={20} className="animate-spin" />
              </div>
            ) : history.length === 0 ? (
              <div className="text-center py-6 text-gray-400 text-sm bg-gray-50 rounded-2xl">
                Sin pedidos registrados aún
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {history.map((entry, i) => {
                  const received = entry.receivedQuantity > 0;
                  const partial = received && entry.receivedQuantity < entry.requestedQuantity;
                  return (
                    <div
                      key={i}
                      className="flex items-center gap-3 bg-gray-50 rounded-2xl px-4 py-3"
                    >
                      <span className="text-lg flex-shrink-0">
                        {received ? (partial ? '🟡' : '✅') : '❌'}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-700">
                          {received ? (partial ? 'Parcial' : 'Recibido') : 'No recibido'}
                        </p>
                        <p className="text-xs text-gray-400">
                          Pedido: {entry.requestedQuantity} · Recibido: {entry.receivedQuantity}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-xs text-gray-500 font-medium">{formatDate(entry.closedAt)}</p>
                        <p className="text-[10px] text-gray-300">ciclo #{entry.cycleId}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-5 py-4 border-t border-gray-100 bg-gray-50">
          <button
            onClick={onClose}
            className="flex-1 min-h-11 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-semibold hover:bg-gray-100 transition-colors"
          >
            Cerrar
          </button>
          <button
            onClick={onEdit}
            className="flex-1 min-h-11 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2"
          >
            <Edit2 size={16} />
            Editar producto
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

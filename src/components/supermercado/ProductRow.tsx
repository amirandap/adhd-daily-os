import {
  Edit2, Trash2,
  ToggleLeft, ToggleRight,
  Store, DollarSign, Eye,
} from 'lucide-react';
import type { Product } from './types';

// ─── Product Row ───────────────────────────────────────────────
export function ProductRow({
  product,
  onView,
  onEdit,
  onDelete,
  onToggleActive,
}: {
  product: Product;
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleActive: () => void;
}) {
  return (
    <div
      className={`flex items-center gap-2 px-3 py-2.5 rounded-xl transition-colors ${
        product.active ? 'bg-white' : 'bg-gray-50 opacity-60'
      }`}
    >
      {/* Active toggle */}
      <button
        onClick={onToggleActive}
        className={`flex min-h-11 min-w-11 flex-shrink-0 items-center justify-center ${product.active ? 'text-green-600' : 'text-gray-500'}`}
        title={product.active ? 'Desactivar' : 'Activar'}
        aria-label={`${product.active ? 'Desactivar' : 'Activar'} ${product.name}`}
        aria-pressed={!!product.active}
      >
        {product.active ? <ToggleRight size={22} aria-hidden="true" /> : <ToggleLeft size={22} aria-hidden="true" />}
      </button>

      {/* Info — clickable to view */}
      <button
        onClick={onView}
        className="flex-1 min-w-0 text-left hover:bg-gray-50 rounded-xl px-2 -mx-2 py-1 -my-1 transition-colors"
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-sm font-semibold text-gray-800 truncate">{product.name}</span>
          {product.alias && (
            <span className="text-[11px] text-gray-400 italic truncate">({product.alias})</span>
          )}
          {product.pending === 1 && (
            <span className="text-[10px] font-bold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">pendiente</span>
          )}
          {(product.barcodes?.length ?? 0) > 0 && (
            <span className="text-[10px] font-bold bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
              📷 {product.barcodes!.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap mt-0.5">
          {product.preferredStore && (
            <span className="text-[11px] text-blue-600 font-medium flex items-center gap-0.5">
              <Store size={10} /> {product.preferredStore}
            </span>
          )}
          {product.maxPrice != null && (
            <span className="text-[11px] text-green-600 font-medium flex items-center gap-0.5">
              <DollarSign size={10} /> máx. ${Number(product.maxPrice).toFixed(2)}
            </span>
          )}
          <span className="text-[11px] text-gray-400">
            x{product.defaultQuantity}
            {product.frequencyDays != null && ` · c/${product.frequencyDays}d`}
            {` · orden ${product.sortOrder}`}
          </span>
        </div>
      </button>

      {/* Actions */}
      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          onClick={onView}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600 transition-colors"
          title="Ver detalle"
          aria-label={`Ver detalle de ${product.name}`}
        >
          <Eye size={15} aria-hidden="true" />
        </button>
        <button
          onClick={onEdit}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-blue-50 text-blue-700 transition-colors"
          title="Editar"
          aria-label={`Editar ${product.name}`}
        >
          <Edit2 size={15} aria-hidden="true" />
        </button>
        {product.active === 1 && (
          <button
            onClick={onDelete}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-red-50 text-red-700 transition-colors"
            title="Desactivar"
            aria-label={`Desactivar ${product.name}`}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

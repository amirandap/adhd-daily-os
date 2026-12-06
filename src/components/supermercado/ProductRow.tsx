import {
  Edit2, Trash2,
  ToggleLeft, ToggleRight,
  Store, DollarSign, Eye,
} from 'lucide-react';
import { IconButton } from '../ui';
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
      <IconButton
        label={`${product.active ? 'Desactivar' : 'Activar'} ${product.name}`}
        className={`shrink-0 ${product.active ? '!text-green-600' : ''}`}
        aria-pressed={!!product.active}
        onClick={onToggleActive}
      >
        {product.active ? <ToggleRight size={22} aria-hidden="true" /> : <ToggleLeft size={22} aria-hidden="true" />}
      </IconButton>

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
        <IconButton label={`Ver detalle de ${product.name}`} onClick={onView}>
          <Eye size={15} aria-hidden="true" />
        </IconButton>
        <IconButton label={`Editar ${product.name}`} className="text-blue-700" onClick={onEdit}>
          <Edit2 size={15} aria-hidden="true" />
        </IconButton>
        {product.active === 1 && (
          <IconButton label={`Desactivar ${product.name}`} tone="danger" onClick={onDelete}>
            <Trash2 size={15} aria-hidden="true" />
          </IconButton>
        )}
      </div>
    </div>
  );
}

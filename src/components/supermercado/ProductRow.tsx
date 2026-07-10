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
        className={`flex-shrink-0 ${product.active ? 'text-green-500' : 'text-gray-300'}`}
        title={product.active ? 'Desactivar' : 'Activar'}
      >
        {product.active ? <ToggleRight size={22} /> : <ToggleLeft size={22} />}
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
          {product.preferred_store && (
            <span className="text-[11px] text-blue-600 font-medium flex items-center gap-0.5">
              <Store size={10} /> {product.preferred_store}
            </span>
          )}
          {product.max_price != null && (
            <span className="text-[11px] text-green-600 font-medium flex items-center gap-0.5">
              <DollarSign size={10} /> máx. ${Number(product.max_price).toFixed(2)}
            </span>
          )}
          <span className="text-[11px] text-gray-400">
            x{product.default_quantity}
            {product.frequency_days != null && ` · c/${product.frequency_days}d`}
            {` · orden ${product.sort_order}`}
          </span>
        </div>
      </button>

      {/* Actions */}
      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          onClick={onView}
          className="p-2 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors"
          title="Ver detalle"
        >
          <Eye size={15} />
        </button>
        <button
          onClick={onEdit}
          className="p-2 rounded-lg hover:bg-blue-50 text-blue-500 transition-colors"
          title="Editar"
        >
          <Edit2 size={15} />
        </button>
        {product.active === 1 && (
          <button
            onClick={onDelete}
            className="p-2 rounded-lg hover:bg-red-50 text-red-400 transition-colors"
            title="Desactivar"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

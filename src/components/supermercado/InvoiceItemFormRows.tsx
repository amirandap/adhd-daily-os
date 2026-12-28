import { XCircle, Check } from 'lucide-react';
import { IconButton } from '../ui';
import type { InvoiceItem } from './types';
import { MatchBadge } from './MatchBadge';
import type { InvoiceEditing } from './invoiceEditingTypes';

interface RowProps {
  item: InvoiceItem;
  idx: number;
  edit: InvoiceEditing;
}

// ─ "New Product" inline form ──────────────────────────────
export function InvoiceItemNewProductRow({ item, idx, edit }: RowProps) {
  const { newProductName, setNewProductName, setNewProductItemId, confirmNewProduct } = edit;

  return (
    <tr className="border-b border-orange-100 bg-orange-50/40">
      <td className="px-3 py-2 text-xs text-gray-400 font-mono">{idx + 1}</td>
      <td className="px-3 py-2" colSpan={6}>
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-orange-700">Nuevo producto</p>
          <p className="text-xs text-gray-500 truncate">
            <span className="font-medium">Alias (del PDF):</span> {item.rawDescription}
          </p>
          <input
            autoFocus
            className="w-full text-xs border border-orange-300 rounded-lg px-2 py-1.5 focus:outline-hidden focus:ring-1 focus:ring-orange-400 bg-white"
            placeholder="Nombre básico del producto (ej: Arroz La Garza)"
            value={newProductName}
            onChange={e => setNewProductName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') confirmNewProduct(item); if (e.key === 'Escape') setNewProductItemId(null); }}
          />
          <p className="text-xs text-gray-400">La descripción del PDF se guardará como alias automáticamente.</p>
        </div>
      </td>
      <td className="px-3 py-2 text-center align-top pt-3">
        <MatchBadge status="NEW_PRODUCT" />
      </td>
      <td className="px-3 py-2 align-top pt-3">
        <div className="flex items-center justify-center gap-1">
          <IconButton label="Confirmar" onClick={() => confirmNewProduct(item)}>
            <Check size={13} aria-hidden="true" />
          </IconButton>
          <IconButton label="Cancelar" onClick={() => setNewProductItemId(null)}>
            <XCircle size={13} aria-hidden="true" />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}

export function InvoiceItemEditRow({ item, idx, edit }: RowProps) {
  const { editDraft, setEditDraft, setEditingId, saveEdit } = edit;

  return (
    <tr className="border-b border-blue-100 bg-blue-50/40">
      <td className="px-3 py-2 text-xs text-gray-400 font-mono">{idx + 1}</td>
      <td className="px-3 py-2" colSpan={6}>
        <div className="space-y-1.5">
          <p className="text-xs text-gray-400 truncate">{item.rawDescription}</p>
          <input
            autoFocus
            list="invoice-product-names"
            className="w-full text-xs border border-blue-200 rounded-lg px-2 py-1.5 focus:outline-hidden focus:ring-1 focus:ring-blue-400 bg-white"
            placeholder="Nombre del producto"
            value={editDraft.matchedName}
            onChange={e => setEditDraft(d => ({ ...d, matchedName: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <input
              className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-hidden focus:ring-1 focus:ring-blue-400 bg-white"
              placeholder="Cant."
              value={editDraft.quantity}
              onChange={e => setEditDraft(d => ({ ...d, quantity: e.target.value }))}
            />
            <input
              className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-hidden focus:ring-1 focus:ring-blue-400 bg-white"
              placeholder="P.Unit"
              value={editDraft.unitPrice}
              onChange={e => setEditDraft(d => ({ ...d, unitPrice: e.target.value }))}
            />
          </div>
          <p className="text-xs text-gray-400">Total = cant. × precio (calculado automáticamente)</p>
        </div>
      </td>
      <td className="px-3 py-2 text-center align-top pt-3">
        <MatchBadge status="MANUAL_MATCHED" />
      </td>
      <td className="px-3 py-2 align-top pt-3">
        <div className="flex items-center justify-center gap-1">
          <IconButton label="Guardar" onClick={() => saveEdit(item)}>
            <Check size={13} aria-hidden="true" />
          </IconButton>
          <IconButton label="Cancelar" onClick={() => setEditingId(null)}>
            <XCircle size={13} aria-hidden="true" />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}

import { AlertCircle, Package } from 'lucide-react';
import type { Invoice } from './types';
import { fmtMoney } from './invoiceFormat';
import { MATCH_CFG } from './invoiceStatusConfig';
import { InvoiceItemRow } from './InvoiceItemRow';
import { InvoiceItemEditRow, InvoiceItemNewProductRow } from './InvoiceItemFormRows';
import type { InvoiceEditing } from './invoiceEditingTypes';

interface InvoiceItemsPanelProps {
  invoice: Invoice;
  edit: InvoiceEditing;
}

export function InvoiceItemsPanel({ invoice, edit }: InvoiceItemsPanelProps) {
  const {
    items, editingId, newProductItemId, isImported,
    matchedItems, unmatchedItems, skippedItems,
  } = edit;

  return (
    <div className="flex flex-col bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden h-full">
      {/* Header */}
      <div className="flex-shrink-0 px-4 py-2.5 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-700">
          Ítems parseados
          <span className="ml-2 text-xs font-normal text-gray-400">({items.length})</span>
        </h2>
        {!isImported && unmatchedItems.length > 0 && (
          <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full flex items-center gap-1">
            <AlertCircle size={11} /> {unmatchedItems.length} sin identificar
          </span>
        )}
      </div>

      {/* Legend */}
      <div className="flex-shrink-0 px-4 py-1.5 border-b border-gray-100 flex flex-wrap gap-1.5">
        {Object.entries(MATCH_CFG).map(([status, cfg]) => (
          <span key={status} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs ${cfg.bg} ${cfg.text}`}>
            {cfg.icon}{cfg.label}
          </span>
        ))}
      </div>

      {/* Scrollable table */}
      <div className="overflow-auto flex-1">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-white">
            <tr className="text-xs text-gray-400 uppercase tracking-wider border-b border-gray-100">
              <th className="text-left px-3 py-2 w-8">#</th>
              <th className="text-left px-3 py-2">Descripción / Producto</th>
              <th className="text-right px-3 py-2 w-16">Cant.</th>
              <th className="text-center px-3 py-2 w-20">Tamaño</th>
              <th className="text-right px-3 py-2 w-20">P.Unit.</th>
              <th className="text-right px-3 py-2 w-20">Total</th>
              <th className="text-center px-3 py-2 w-24">Estado</th>
              {!isImported && <th className="text-center px-3 py-2 w-20">Acc.</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              if (newProductItemId === item.id) {
                return <InvoiceItemNewProductRow key={item.id} item={item} idx={idx} edit={edit} />;
              }
              if (editingId === item.id) {
                return <InvoiceItemEditRow key={item.id} item={item} idx={idx} edit={edit} />;
              }
              return <InvoiceItemRow key={item.id} item={item} idx={idx} edit={edit} />;
            })}
          </tbody>
        </table>

        {items.length === 0 && (
          <div className="text-center py-12 text-gray-400">
            <Package size={28} className="mx-auto mb-2 opacity-30" />
            <p className="text-sm">No se encontraron ítems en este PDF.</p>
          </div>
        )}
      </div>

      {/* Footer: totals */}
      {items.length > 0 && (
        <div className="flex-shrink-0 border-t border-gray-200 px-4 py-2.5 bg-gray-50 flex items-center justify-between">
          <span className="text-xs text-gray-500">
            {matchedItems.length} matcheados · {unmatchedItems.length} sin match · {skippedItems.length} omitidos
          </span>
          {invoice.totalAmount != null && (
            <span className="text-sm font-bold text-gray-900">
              {fmtMoney(invoice.totalAmount, invoice.currency)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

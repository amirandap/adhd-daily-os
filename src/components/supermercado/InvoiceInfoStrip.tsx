import {
  CheckCircle, Trash2, Store, Calendar, Hash, DollarSign,
  ClipboardCheck, Loader2,
} from 'lucide-react';
import type { Invoice } from './types';
import { fmtDate, fmtMoney } from './invoiceFormat';
import { PARSE_CFG } from './invoiceStatusConfig';
import type { InvoiceEditing } from './invoiceEditingTypes';

interface InvoiceInfoStripProps {
  invoice: Invoice;
  edit: InvoiceEditing;
  onDelete: () => void;
}

export function InvoiceInfoStrip({ invoice, edit, onDelete }: InvoiceInfoStripProps) {
  const { items, matchedItems, unmatchedItems, activeItems, importing, handleImport, isImported } = edit;

  return (
    <div className="flex-shrink-0 bg-white rounded-xl border border-gray-200 shadow-sm px-4 py-3 flex flex-wrap items-center gap-4">
      {/* Status */}
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
        isImported ? 'bg-green-100 text-green-800'
        : invoice.parseStatus === 'ERROR' ? 'bg-red-100 text-red-700'
        : invoice.parseStatus === 'PARTIAL' ? 'bg-orange-100 text-orange-700'
        : 'bg-blue-100 text-blue-800'
      }`}>
        <span className={`w-1.5 h-1.5 rounded-full ${PARSE_CFG[invoice.parseStatus].dot}`} />
        {isImported ? 'Importada' : PARSE_CFG[invoice.parseStatus].label}
      </span>

      <div className="w-px h-4 bg-gray-200 hidden sm:block" />

      {/* Meta fields */}
      {[
        { icon: <Store size={13} />, val: invoice.vendor },
        { icon: <Hash size={13} />, val: invoice.invoiceNumber },
        { icon: <Calendar size={13} />, val: fmtDate(invoice.invoiceDate) },
        { icon: <DollarSign size={13} />, val: fmtMoney(invoice.totalAmount ?? null, invoice.currency) },
      ].filter(f => f.val && f.val !== '—').map(({ icon, val }, i) => (
        <div key={i} className="flex items-center gap-1.5 text-sm text-gray-700">
          <span className="text-gray-400">{icon}</span>
          <span className="font-medium">{val}</span>
        </div>
      ))}

      <div className="flex-1" />

      {/* Compact stats */}
      <div className="flex items-center gap-3 text-xs">
        <span className="text-gray-500">{items.length} ítems</span>
        {unmatchedItems.length > 0 && (
          <span className="text-red-600 font-medium">{unmatchedItems.length} sin match</span>
        )}
        {matchedItems.length > 0 && (
          <span className="text-green-700 font-medium">{matchedItems.length} matcheados</span>
        )}
      </div>

      {/* Actions */}
      {!isImported ? (
        <div className="flex items-center gap-2">
          <button
            onClick={onDelete}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-gray-200 hover:bg-red-50 hover:border-red-200 text-gray-600 hover:text-red-700 transition-colors"
            title="Eliminar factura"
            aria-label="Eliminar factura"
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
          <button
            onClick={handleImport}
            disabled={importing || activeItems.length === 0}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition-colors"
          >
            {importing ? <Loader2 size={14} className="animate-spin" /> : <ClipboardCheck size={14} />}
            {importing ? 'Importando…' : `Importar ${activeItems.length} ítems`}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm text-green-700">
          <CheckCircle size={16} />
          <span>Ciclo #{invoice.cycleId} · {fmtDate(invoice.importedAt ?? null)}</span>
        </div>
      )}
    </div>
  );
}

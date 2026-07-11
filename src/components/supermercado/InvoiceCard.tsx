import { motion } from 'framer-motion';
import { FileText, CheckCircle, ChevronRight, Trash2 } from 'lucide-react';
import type { Invoice } from './types';
import { PARSE_CFG } from './invoiceStatusConfig';
import { fmtDate, fmtMoney } from './invoiceFormat';

// ─── Invoice Card (list view) ────────────────────────────────────────────────

export function InvoiceCard({
  invoice,
  onOpen,
  onDelete,
}: {
  invoice: Invoice;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const isImported = !!invoice.imported_at;
  const cfg = PARSE_CFG[invoice.parse_status];
  const matchPct = invoice.items_total > 0
    ? Math.round((invoice.items_matched / invoice.items_total) * 100)
    : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`bg-white rounded-xl border ${isImported ? 'border-green-200' : 'border-gray-200'} shadow-sm p-4 flex items-center gap-4 hover:shadow-md transition-shadow`}
    >
      {/* Icon */}
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${isImported ? 'bg-green-50' : 'bg-blue-50'}`}>
        {isImported
          ? <CheckCircle size={20} className="text-green-600" />
          : <FileText size={20} className="text-blue-600" />}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="font-medium text-gray-900 truncate text-sm">{invoice.original_name}</span>
          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs ${
            isImported ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
            {cfg.label}
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs text-gray-500">
          <span>{invoice.vendor ?? 'Proveedor ?'}</span>
          <span>·</span>
          <span>{fmtDate(invoice.invoice_date ?? invoice.uploaded_at)}</span>
          <span>·</span>
          <span>{invoice.items_total} ítems ({matchPct}% match)</span>
          {invoice.total_amount != null && (
            <>
              <span>·</span>
              <span className="font-medium">{fmtMoney(invoice.total_amount, invoice.currency)}</span>
            </>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          onClick={onOpen}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-medium transition-colors"
        >
          <ChevronRight size={14} /> Ver
        </button>
        {!isImported && (
          <button
            onClick={onDelete}
            className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </motion.div>
  );
}

import { motion } from 'framer-motion';
import { XCircle, SkipForward, Plus, Pencil, Check } from 'lucide-react';
import type { InvoiceItem } from './types';
import { fmtNum } from './invoiceFormat';
import { MatchBadge } from './MatchBadge';
import type { InvoiceEditing } from './invoiceEditingTypes';

interface InvoiceItemRowProps {
  item: InvoiceItem;
  idx: number;
  edit: InvoiceEditing;
}

export function InvoiceItemRow({ item, idx, edit }: InvoiceItemRowProps) {
  const {
    isImported,
    setEditingId, setEditDraft,
    setNewProductItemId, startNewProduct,
    quickMatchId, setQuickMatchId,
    quickMatchValue, setQuickMatchValue,
    confirmManualMatch,
    inlineDraft, initInlineDraft, setInlineField, saveInline,
    toggleSkip,
  } = edit;

  const isSkipped   = item.matchStatus === 'SKIPPED';
  const isNew       = item.matchStatus === 'NEW_PRODUCT';
  const isUnmatched = item.matchStatus === 'UNMATCHED';

  return (
    <motion.tr
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: idx * 0.008 }}
      className={`border-b border-gray-50 transition-colors ${
        isSkipped   ? 'bg-gray-50 opacity-50'
        : isUnmatched ? 'bg-red-50/30'
        : isNew       ? 'bg-orange-50/30'
        : 'hover:bg-gray-50/50'
      }`}
    >
      <td className="px-3 py-2 text-xs text-gray-400 font-mono">{idx + 1}</td>
      <td className="px-3 py-2">
        <div className="flex flex-col gap-1">
          {(item.matchedName || item.productName) && (
            <span className="text-xs font-medium text-gray-800">
              {item.matchedName ?? item.productName}
            </span>
          )}
          <span className={`text-xs ${(item.matchedName || item.productName) ? 'text-gray-400' : 'text-gray-700'}`}>
            {item.rawDescription}
          </span>
          {item.matchScore != null && item.matchScore > 0 && (
            <span className="text-xs text-gray-400">{item.matchScore}% similitud</span>
          )}
          {/* Quick match field for UNMATCHED rows */}
          {isUnmatched && !isImported && quickMatchId !== item.id && (
            <button
              onClick={() => { setQuickMatchId(item.id); setQuickMatchValue(''); }}
              className="text-xs text-blue-500 hover:text-blue-700 text-left underline underline-offset-2 w-fit"
            >
              Buscar en productos…
            </button>
          )}
          {isUnmatched && !isImported && quickMatchId === item.id && (
            <div className="flex gap-1 mt-0.5">
              <input
                autoFocus
                list="invoice-product-names"
                className="flex-1 text-xs border border-blue-300 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white"
                placeholder="Buscar producto…"
                value={quickMatchValue}
                onChange={e => setQuickMatchValue(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') confirmManualMatch(item, quickMatchValue);
                  if (e.key === 'Escape') { setQuickMatchId(null); setQuickMatchValue(''); }
                }}
              />
              <button
                onClick={() => confirmManualMatch(item, quickMatchValue)}
                className="px-2 py-1 rounded bg-blue-100 text-blue-700 hover:bg-blue-200 text-xs"
              >
                <Check size={11} />
              </button>
              <button
                onClick={() => { setQuickMatchId(null); setQuickMatchValue(''); }}
                className="px-2 py-1 rounded bg-gray-100 text-gray-500 hover:bg-gray-200 text-xs"
              >
                <XCircle size={11} />
              </button>
            </div>
          )}
        </div>
      </td>
      <td className="px-2 py-1">
        <input
          className="w-16 text-right text-xs text-gray-700 font-mono bg-transparent border border-transparent rounded hover:border-gray-200 focus:border-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus:bg-white px-1 py-0.5 transition-colors"
          value={inlineDraft[item.id]?.quantity ?? fmtNum(item.quantity)}
          onChange={e => setInlineField(item.id, 'quantity', e.target.value)}
          onFocus={e => { initInlineDraft(item); e.target.select(); }}
          onBlur={() => saveInline(item)}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        />
      </td>
      <td className="px-2 py-1">
        <div className="flex items-center gap-0.5 justify-center">
          <input
            className="w-10 text-right text-xs text-gray-600 font-mono bg-transparent border border-transparent rounded hover:border-gray-200 focus:border-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus:bg-white px-1 py-0.5 transition-colors"
            value={inlineDraft[item.id]?.packSize ?? fmtNum(item.packSize)}
            placeholder="—"
            onChange={e => setInlineField(item.id, 'packSize', e.target.value)}
            onFocus={e => { initInlineDraft(item); e.target.select(); }}
            onBlur={() => saveInline(item)}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          />
          <input
            list="pack-size-unit-options"
            className="w-9 text-left text-xs text-gray-500 bg-transparent border border-transparent rounded hover:border-gray-200 focus:border-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus:bg-white px-1 py-0.5 transition-colors"
            value={inlineDraft[item.id]?.packSizeUnit ?? (item.packSizeUnit ?? '')}
            placeholder="gr"
            onChange={e => setInlineField(item.id, 'packSizeUnit', e.target.value)}
            onFocus={e => { initInlineDraft(item); e.target.select(); }}
            onBlur={() => saveInline(item)}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          />
        </div>
      </td>
      <td className="px-2 py-1">
        <input
          className="w-20 text-right text-xs text-gray-700 font-mono bg-transparent border border-transparent rounded hover:border-gray-200 focus:border-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus:bg-white px-1 py-0.5 transition-colors"
          value={inlineDraft[item.id]?.unitPrice ?? fmtNum(item.unitPrice)}
          onChange={e => setInlineField(item.id, 'unitPrice', e.target.value)}
          onFocus={e => { initInlineDraft(item); e.target.select(); }}
          onBlur={() => saveInline(item)}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        />
      </td>
      <td className="px-3 py-2 text-right text-xs font-semibold text-gray-900 font-mono whitespace-nowrap">
        {(() => {
          const d = inlineDraft[item.id];
          const q = d ? parseFloat(d.quantity) : (item.quantity ?? null);
          const p = d ? parseFloat(d.unitPrice) : (item.unitPrice ?? null);
          if (q != null && p != null && !isNaN(q as number) && !isNaN(p as number))
            return fmtNum(+((q as number) * (p as number)).toFixed(2));
          return fmtNum(item.totalPrice);
        })()}
      </td>
      <td className="px-3 py-2 text-center">
        <MatchBadge status={item.matchStatus} />
      </td>
      {!isImported && (
        <td className="px-3 py-2">
          <div className="flex items-center justify-center gap-1">
            {/* Edit */}
            <button
              onClick={() => {
                setEditingId(item.id);
                setNewProductItemId(null);
                setQuickMatchId(null);
                setEditDraft({
                  matchedName: item.matchedName ?? '',
                  quantity:     item.quantity != null ? String(item.quantity) : '',
                  unitPrice:   item.unitPrice != null ? String(item.unitPrice) : '',
                });
              }}
              title="Editar ítem"
              className="p-1 rounded bg-gray-100 text-gray-400 hover:bg-blue-50 hover:text-blue-600 transition-colors"
            >
              <Pencil size={12} />
            </button>
            {/* Mark NEW_PRODUCT */}
            {(isUnmatched || isNew) && (
              <button
                onClick={() => startNewProduct(item)}
                title={isNew ? 'Desmarcar nuevo' : 'Crear como producto nuevo'}
                className={`p-1 rounded transition-colors ${
                  isNew
                    ? 'bg-orange-100 text-orange-600 hover:bg-orange-200'
                    : 'bg-gray-100 text-gray-400 hover:bg-orange-50 hover:text-orange-500'
                }`}
              >
                <Plus size={12} />
              </button>
            )}
            {/* Skip */}
            <button
              onClick={() => toggleSkip(item)}
              title={isSkipped ? 'Incluir ítem' : 'Omitir ítem'}
              className={`p-1 rounded transition-colors ${
                isSkipped
                  ? 'bg-blue-100 text-blue-600 hover:bg-blue-200'
                  : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
              }`}
            >
              <SkipForward size={12} />
            </button>
          </div>
        </td>
      )}
    </motion.tr>
  );
}

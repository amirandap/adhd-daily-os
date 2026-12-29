import { motion } from 'framer-motion';
import { Button, IconButton } from '../ui';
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
            <Button variant="ghost" size="sm" className="w-fit text-blue-500 underline" onClick={() => { setQuickMatchId(item.id); setQuickMatchValue(''); }}>
              Buscar en productos…
            </Button>
          )}
          {isUnmatched && !isImported && quickMatchId === item.id && (
            <div className="flex gap-1 mt-0.5">
              <input
                autoFocus
                list="invoice-product-names"
                className="flex-1 text-xs border border-blue-300 rounded-sm px-2 py-1 focus:outline-hidden focus:ring-1 focus:ring-blue-400 bg-white"
                placeholder="Buscar producto…"
                value={quickMatchValue}
                onChange={e => setQuickMatchValue(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') confirmManualMatch(item, quickMatchValue);
                  if (e.key === 'Escape') { setQuickMatchId(null); setQuickMatchValue(''); }
                }}
              />
              <IconButton label="Confirmar coincidencia" onClick={() => confirmManualMatch(item, quickMatchValue)}>
                <Check size={11} aria-hidden="true" />
              </IconButton>
              <IconButton label="Cancelar" onClick={() => { setQuickMatchId(null); setQuickMatchValue(''); }}>
                <XCircle size={11} aria-hidden="true" />
              </IconButton>
            </div>
          )}
        </div>
      </td>
      <td className="px-2 py-1">
        <input
          className="w-16 text-right text-xs text-gray-700 font-mono bg-transparent border border-transparent rounded-sm hover:border-gray-200 focus:border-blue-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 focus:bg-white px-1 py-0.5 transition-colors"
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
            className="w-10 text-right text-xs text-gray-600 font-mono bg-transparent border border-transparent rounded-sm hover:border-gray-200 focus:border-blue-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 focus:bg-white px-1 py-0.5 transition-colors"
            value={inlineDraft[item.id]?.packSize ?? fmtNum(item.packSize)}
            placeholder="—"
            onChange={e => setInlineField(item.id, 'packSize', e.target.value)}
            onFocus={e => { initInlineDraft(item); e.target.select(); }}
            onBlur={() => saveInline(item)}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          />
          <input
            list="pack-size-unit-options"
            className="w-9 text-left text-xs text-gray-500 bg-transparent border border-transparent rounded-sm hover:border-gray-200 focus:border-blue-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 focus:bg-white px-1 py-0.5 transition-colors"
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
          className="w-20 text-right text-xs text-gray-700 font-mono bg-transparent border border-transparent rounded-sm hover:border-gray-200 focus:border-blue-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 focus:bg-white px-1 py-0.5 transition-colors"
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
            <IconButton
              label="Editar ítem"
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
            >
              <Pencil size={12} aria-hidden="true" />
            </IconButton>
            {/* Mark NEW_PRODUCT */}
            {(isUnmatched || isNew) && (
              <IconButton
                label={isNew ? 'Desmarcar nuevo' : 'Crear como producto nuevo'}
                className={isNew ? 'bg-orange-100! text-orange-600!' : ''}
                onClick={() => startNewProduct(item)}
              >
                <Plus size={12} aria-hidden="true" />
              </IconButton>
            )}
            {/* Skip */}
            <IconButton
              label={isSkipped ? 'Incluir ítem' : 'Omitir ítem'}
              className={isSkipped ? 'bg-blue-100! text-blue-600!' : ''}
              onClick={() => toggleSkip(item)}
            >
              <SkipForward size={12} aria-hidden="true" />
            </IconButton>
          </div>
        </td>
      )}
    </motion.tr>
  );
}

/**
 * SupermercadoInvoicesView
 * Workflow para subir, parsear y confirmar facturas PDF del supermercado.
 *
 * Flujo:
 *  1. Lista de facturas históricas + botón de upload
 *  2. Drag-and-drop / file picker → parsing en progreso
 *  3. Revisión side-by-side: metadatos (izq) + ítems parseados (der)
 *  4. Confirmar importación al historial
 *
 * Ruta: /supermercado/invoices
 */
import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Panel, Group, Separator } from 'react-resizable-panels';
import {
  ArrowLeft, FileText, CheckCircle, XCircle, AlertCircle,
  RefreshCw, Trash2, ChevronRight,
  SkipForward, Package, Store, Calendar, Hash, DollarSign,
  ClipboardCheck, Plus, Loader2, Pencil, Check,
} from 'lucide-react';
import type { Invoice, InvoiceItem } from './supermercado/types';
import { apiFetch } from './supermercado/invoiceApi';
import { fmtDate, fmtMoney, fmtNum } from './supermercado/invoiceFormat';
import { MATCH_CFG, PARSE_CFG } from './supermercado/invoiceStatusConfig';
import { MatchBadge } from './supermercado/MatchBadge';
import { InvoiceCard } from './supermercado/InvoiceCard';
import { UploadZone } from './supermercado/UploadZone';
import { useInvoiceEditing } from './supermercado/useInvoiceEditing';

// ─── Main component ──────────────────────────────────────────────────────────

type ViewMode = 'list' | 'review';

export function SupermercadoInvoicesView() {
  const navigate = useNavigate();

  // ── State ──────────────────────────────────────────────────
  const [mode, setMode] = useState<ViewMode>('list');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);

  // ── Init ───────────────────────────────────────────────────
  const loadInvoices = useCallback(async () => {
    try {
      setLoadingList(true);
      const data = await apiFetch<Invoice[]>('/');
      setInvoices(data);
    } catch (e: unknown) {
      console.error('Error loading invoices:', e);
    } finally {
      setLoadingList(false);
    }
  }, []);

  // Review + editing state and mutations
  const edit = useInvoiceEditing(loadInvoices);
  const {
    invoice, setInvoice,
    items, setItems,
    importing,
    importResult, setImportResult,
    editingId, setEditingId,
    editDraft, setEditDraft,
    allProducts,
    newProductItemId, setNewProductItemId,
    newProductName, setNewProductName,
    quickMatchId, setQuickMatchId,
    quickMatchValue, setQuickMatchValue,
    inlineDraft, initInlineDraft, setInlineField,
    pdfBlobUrl,
    toggleSkip,
    startNewProduct,
    confirmNewProduct,
    confirmManualMatch,
    handleImport,
    saveInline,
    saveEdit,
    activeItems, matchedItems, unmatchedItems, skippedItems, isImported,
  } = edit;

  useEffect(() => { loadInvoices(); }, [loadInvoices]);

  // ── Upload ─────────────────────────────────────────────────
  const handleUpload = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    const fd = new FormData();
    fd.append('pdf', file);
    try {
      const result = await apiFetch<{ invoice: Invoice; items: InvoiceItem[] }>('/upload', {
        method: 'POST',
        body: fd,
      });
      setInvoice(result.invoice);
      setItems(result.items);
      setImportResult(null);
      setMode('review');
      loadInvoices(); // refresh list in bg
    } catch (e: unknown) {
      setUploadError(e instanceof Error ? e.message : 'Error al procesar el PDF');
    } finally {
      setUploading(false);
    }
  };

  // ── Open existing invoice ──────────────────────────────────
  const openInvoice = async (id: number) => {
    try {
      const result = await apiFetch<{ invoice: Invoice; items: InvoiceItem[] }>(`/${id}`);
      setInvoice(result.invoice);
      setItems(result.items);
      setImportResult(null);
      setMode('review');
    } catch (e: unknown) {
      alert('Error al cargar factura: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  // ── Delete invoice ─────────────────────────────────────────
  const deleteInvoice = async (id: number) => {
    try {
      await apiFetch(`/${id}`, { method: 'DELETE' });
      setDeleteConfirm(null);
      loadInvoices();
      if (invoice?.id === id) {
        setMode('list');
        setInvoice(null);
        setItems([]);
      }
    } catch (e: unknown) {
      alert('Error al eliminar: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  // ──────────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center gap-3">
          <button
            onClick={() => mode === 'review' ? (setMode('list'), setInvoice(null), setItems([]), setImportResult(null)) : navigate('/supermercado/admin')}
            className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 transition-colors"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="flex items-center gap-2">
            <FileText size={20} className="text-blue-600" />
            <h1 className="text-base font-bold text-gray-900">
              {mode === 'review' && invoice ? (
                <span className="truncate max-w-xs">{invoice.original_name}</span>
              ) : (
                'Facturas importadas'
              )}
            </h1>
          </div>

          {/* Breadcrumb in review mode */}
          {mode === 'review' && invoice && (
            <div className="flex items-center gap-1.5 ml-2 text-xs text-gray-500">
              <button onClick={() => { setMode('list'); setInvoice(null); setItems([]); setImportResult(null); }} className="hover:text-blue-600">Lista</button>
              <ChevronRight size={12} />
              <span className="text-gray-800">{invoice.vendor ?? 'Factura'}</span>
            </div>
          )}

          <div className="flex-1" />
          {mode === 'list' && (
            <button onClick={loadInvoices} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
              <RefreshCw size={16} />
            </button>
          )}
        </div>
      </header>

      {/* ── LIST MODE ── */}
      {mode === 'list' && (
        <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
          {/* Upload zone */}
          <UploadZone uploading={uploading} onFile={handleUpload} />

          {/* Upload error */}
          <AnimatePresence>
            {uploadError && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl p-4"
              >
                <AlertCircle size={18} className="text-red-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-red-800">Error al procesar PDF</p>
                  <p className="text-xs text-red-600 mt-0.5">{uploadError}</p>
                </div>
                <button onClick={() => setUploadError(null)} className="ml-auto text-red-400 hover:text-red-600">
                  <XCircle size={16} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Invoices list */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Historial ({invoices.length})
            </h2>
            {loadingList ? (
              <div className="flex justify-center py-10">
                <Loader2 size={24} className="animate-spin text-gray-400" />
              </div>
            ) : invoices.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                <FileText size={36} className="mx-auto mb-3 opacity-30" />
                <p className="text-sm">No hay facturas importadas aún.</p>
                <p className="text-xs mt-1">Sube un PDF arriba para comenzar.</p>
              </div>
            ) : (
              invoices.map(inv => (
                <InvoiceCard
                  key={inv.id}
                  invoice={inv}
                  onOpen={() => openInvoice(inv.id)}
                  onDelete={() => setDeleteConfirm(inv.id)}
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* ── REVIEW MODE ── */}
      {mode === 'review' && invoice && (
        <div className="flex flex-col px-4 pt-4 pb-2 gap-3" style={{ height: 'calc(100vh - 56px)' }}>

          {/* Import success banner */}
          <AnimatePresence>
            {importResult && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex-shrink-0 bg-green-50 border border-green-200 rounded-xl p-3 flex items-center gap-3"
              >
                <CheckCircle size={20} className="text-green-600 flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-green-800">¡Factura importada correctamente!</p>
                  <p className="text-xs text-green-600">
                    {importResult.items_imported} ítems · {importResult.items_created} productos nuevos · Ciclo #{importResult.cycle_id}
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Info strip */}
          <div className="flex-shrink-0 bg-white rounded-xl border border-gray-200 shadow-sm px-4 py-3 flex flex-wrap items-center gap-4">
            {/* Status */}
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
              isImported ? 'bg-green-100 text-green-800'
              : invoice.parse_status === 'ERROR' ? 'bg-red-100 text-red-700'
              : invoice.parse_status === 'PARTIAL' ? 'bg-orange-100 text-orange-700'
              : 'bg-blue-100 text-blue-800'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${PARSE_CFG[invoice.parse_status].dot}`} />
              {isImported ? 'Importada' : PARSE_CFG[invoice.parse_status].label}
            </span>

            <div className="w-px h-4 bg-gray-200 hidden sm:block" />

            {/* Meta fields */}
            {[
              { icon: <Store size={13} />, val: invoice.vendor },
              { icon: <Hash size={13} />, val: invoice.invoice_number },
              { icon: <Calendar size={13} />, val: fmtDate(invoice.invoice_date) },
              { icon: <DollarSign size={13} />, val: fmtMoney(invoice.total_amount ?? null, invoice.currency) },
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
                  onClick={() => setDeleteConfirm(invoice.id)}
                  className="p-2 rounded-lg border border-gray-200 hover:bg-red-50 hover:border-red-200 text-gray-400 hover:text-red-500 transition-colors"
                  title="Eliminar factura"
                >
                  <Trash2 size={15} />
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
                <span>Ciclo #{invoice.cycle_id} · {fmtDate(invoice.imported_at ?? null)}</span>
              </div>
            )}
          </div>

          {/* Main split: PDF left | Items right */}
          <Group orientation="horizontal" className="flex-1 min-h-0">

            {/* ─── LEFT: PDF viewer ─── */}
            <Panel defaultSize={42} minSize={15}>
            <div className="flex flex-col bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden h-full">
              <div className="flex-shrink-0 px-4 py-2.5 border-b border-gray-100 bg-gray-50 flex items-center gap-2">
                <FileText size={14} className="text-blue-600" />
                <span className="text-xs font-medium text-gray-700 truncate">{invoice.original_name}</span>
              </div>
              {pdfBlobUrl ? (
                <iframe
                  src={pdfBlobUrl}
                  title="Factura PDF"
                  className="flex-1 w-full border-0"
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                  <Loader2 size={28} className="animate-spin text-blue-400" />
                  <p className="text-sm">Cargando PDF…</p>
                </div>
              )}
            </div>
            </Panel>

            {/* ─── RESIZE HANDLE ─── */}
            <Separator className="w-2 flex items-center justify-center group mx-0.5">
              <div className="w-0.5 h-10 rounded-full bg-gray-200 group-hover:bg-blue-400 group-data-[resize-handle-active]:bg-blue-500 transition-colors" />
            </Separator>

            {/* ─── RIGHT: Items table ─── */}
            <Panel minSize={10}>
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
                      const isSkipped   = item.match_status === 'SKIPPED';
                      const isNew       = item.match_status === 'NEW_PRODUCT';
                      const isUnmatched = item.match_status === 'UNMATCHED';
                      const isEditing   = editingId === item.id;
                      const isNewFlow   = newProductItemId === item.id;

                      // ─ "New Product" inline form ──────────────────────────────
                      if (isNewFlow) {
                        return (
                          <tr key={item.id} className="border-b border-orange-100 bg-orange-50/40">
                            <td className="px-3 py-2 text-xs text-gray-400 font-mono">{idx + 1}</td>
                            <td className="px-3 py-2" colSpan={6}>
                              <div className="space-y-1.5">
                                <p className="text-xs font-semibold text-orange-700">Nuevo producto</p>
                                <p className="text-xs text-gray-500 truncate">
                                  <span className="font-medium">Alias (del PDF):</span> {item.raw_description}
                                </p>
                                <input
                                  autoFocus
                                  className="w-full text-xs border border-orange-300 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-orange-400 bg-white"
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
                                <button
                                  onClick={() => confirmNewProduct(item)}
                                  title="Confirmar"
                                  className="p-1.5 rounded-lg bg-orange-100 text-orange-700 hover:bg-orange-200 transition-colors"
                                >
                                  <Check size={13} />
                                </button>
                                <button
                                  onClick={() => setNewProductItemId(null)}
                                  title="Cancelar"
                                  className="p-1.5 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors"
                                >
                                  <XCircle size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      if (isEditing) {
                        return (
                          <tr key={item.id} className="border-b border-blue-100 bg-blue-50/40">
                            <td className="px-3 py-2 text-xs text-gray-400 font-mono">{idx + 1}</td>
                            <td className="px-3 py-2" colSpan={6}>
                              <div className="space-y-1.5">
                                <p className="text-xs text-gray-400 truncate">{item.raw_description}</p>
                                <input
                                  autoFocus
                                  list="invoice-product-names"
                                  className="w-full text-xs border border-blue-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white"
                                  placeholder="Nombre del producto"
                                  value={editDraft.matched_name}
                                  onChange={e => setEditDraft(d => ({ ...d, matched_name: e.target.value }))}
                                />
                                <div className="grid grid-cols-2 gap-1.5">
                                  <input
                                    className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white"
                                    placeholder="Cant."
                                    value={editDraft.quantity}
                                    onChange={e => setEditDraft(d => ({ ...d, quantity: e.target.value }))}
                                  />
                                  <input
                                    className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white"
                                    placeholder="P.Unit"
                                    value={editDraft.unit_price}
                                    onChange={e => setEditDraft(d => ({ ...d, unit_price: e.target.value }))}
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
                                <button
                                  onClick={() => saveEdit(item)}
                                  title="Guardar"
                                  className="p-1.5 rounded-lg bg-green-100 text-green-700 hover:bg-green-200 transition-colors"
                                >
                                  <Check size={13} />
                                </button>
                                <button
                                  onClick={() => setEditingId(null)}
                                  title="Cancelar"
                                  className="p-1.5 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors"
                                >
                                  <XCircle size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <motion.tr
                          key={item.id}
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
                              {(item.matched_name || item.product_name) && (
                                <span className="text-xs font-medium text-gray-800">
                                  {item.matched_name ?? item.product_name}
                                </span>
                              )}
                              <span className={`text-xs ${(item.matched_name || item.product_name) ? 'text-gray-400' : 'text-gray-700'}`}>
                                {item.raw_description}
                              </span>
                              {item.match_score != null && item.match_score > 0 && (
                                <span className="text-xs text-gray-400">{item.match_score}% similitud</span>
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
                              className="w-16 text-right text-xs text-gray-700 font-mono bg-transparent border border-transparent rounded hover:border-gray-200 focus:border-blue-400 focus:outline-none focus:bg-white px-1 py-0.5 transition-colors"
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
                                className="w-10 text-right text-xs text-gray-600 font-mono bg-transparent border border-transparent rounded hover:border-gray-200 focus:border-blue-400 focus:outline-none focus:bg-white px-1 py-0.5 transition-colors"
                                value={inlineDraft[item.id]?.pack_size ?? fmtNum(item.pack_size)}
                                placeholder="—"
                                onChange={e => setInlineField(item.id, 'pack_size', e.target.value)}
                                onFocus={e => { initInlineDraft(item); e.target.select(); }}
                                onBlur={() => saveInline(item)}
                                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                              />
                              <input
                                list="pack-size-unit-options"
                                className="w-9 text-left text-xs text-gray-500 bg-transparent border border-transparent rounded hover:border-gray-200 focus:border-blue-400 focus:outline-none focus:bg-white px-1 py-0.5 transition-colors"
                                value={inlineDraft[item.id]?.pack_size_unit ?? (item.pack_size_unit ?? '')}
                                placeholder="gr"
                                onChange={e => setInlineField(item.id, 'pack_size_unit', e.target.value)}
                                onFocus={e => { initInlineDraft(item); e.target.select(); }}
                                onBlur={() => saveInline(item)}
                                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                              />
                            </div>
                          </td>
                          <td className="px-2 py-1">
                            <input
                              className="w-20 text-right text-xs text-gray-700 font-mono bg-transparent border border-transparent rounded hover:border-gray-200 focus:border-blue-400 focus:outline-none focus:bg-white px-1 py-0.5 transition-colors"
                              value={inlineDraft[item.id]?.unit_price ?? fmtNum(item.unit_price)}
                              onChange={e => setInlineField(item.id, 'unit_price', e.target.value)}
                              onFocus={e => { initInlineDraft(item); e.target.select(); }}
                              onBlur={() => saveInline(item)}
                              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            />
                          </td>
                          <td className="px-3 py-2 text-right text-xs font-semibold text-gray-900 font-mono whitespace-nowrap">
                            {(() => {
                              const d = inlineDraft[item.id];
                              const q = d ? parseFloat(d.quantity) : (item.quantity ?? null);
                              const p = d ? parseFloat(d.unit_price) : (item.unit_price ?? null);
                              if (q != null && p != null && !isNaN(q as number) && !isNaN(p as number))
                                return fmtNum(+((q as number) * (p as number)).toFixed(2));
                              return fmtNum(item.total_price);
                            })()}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <MatchBadge status={item.match_status} />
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
                                      matched_name: item.matched_name ?? '',
                                      quantity:     item.quantity != null ? String(item.quantity) : '',
                                      unit_price:   item.unit_price != null ? String(item.unit_price) : '',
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
                  {invoice.total_amount != null && (
                    <span className="text-sm font-bold text-gray-900">
                      {fmtMoney(invoice.total_amount, invoice.currency)}
                    </span>
                  )}
                </div>
              )}
            </div>
            </Panel>

          </Group>
        </div>
      )}

      {/* ── Delete confirm modal ── */}
      <AnimatePresence>
        {deleteConfirm != null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
            onClick={() => setDeleteConfirm(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-center space-y-4">
                <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto">
                  <Trash2 size={24} className="text-red-600" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900">¿Eliminar factura?</h3>
                  <p className="text-sm text-gray-500 mt-1">
                    Se eliminará el PDF y todos los ítems parseados. Esta acción no se puede deshacer.
                  </p>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setDeleteConfirm(null)}
                    className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 font-medium text-sm hover:bg-gray-50 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={() => deleteInvoice(deleteConfirm)}
                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm transition-colors"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Datalist para autocomplete de productos genéricos */}
      <datalist id="invoice-product-names">
        {allProducts.map(p => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>

      {/* Datalist: unidad del tamaño del envase (claves normalize de convert-units) */}
      <datalist id="pack-size-unit-options">
        {/* Conteo */}
        <option value="unidad" /> {/* para items contables (4 rollos, 2 cajas) */}
        {/* Masa */}
        <option value="g" />    {/* gramos */}
        <option value="kg" />   {/* kilogramos */}
        <option value="oz" />   {/* onzas */}
        <option value="lb" />   {/* libras */}
        <option value="mg" />   {/* miligramos */}
        {/* Volumen */}
        <option value="ml" />   {/* mililitros */}
        <option value="l" />    {/* litros */}
        <option value="cl" />   {/* centilitros */}
        <option value="dl" />   {/* decilitros */}
        <option value="fl-oz" />{/* fluid ounces */}
        <option value="cup" />  {/* taza */}
        <option value="gal" />  {/* galón */}
        <option value="qt" />   {/* quart */}
      </datalist>
    </div>
  );
}

export default SupermercadoInvoicesView;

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
  ArrowLeft, FileText, CheckCircle, RefreshCw, ChevronRight,
} from 'lucide-react';
import type { Invoice, InvoiceItem } from './supermercado/types';
import { apiFetch } from './supermercado/invoiceApi';
import { useInvoiceEditing } from './supermercado/useInvoiceEditing';
import { InvoiceListMode } from './supermercado/InvoiceListMode';
import { InvoiceInfoStrip } from './supermercado/InvoiceInfoStrip';
import { InvoicePdfPanel } from './supermercado/InvoicePdfPanel';
import { InvoiceItemsPanel } from './supermercado/InvoiceItemsPanel';
import { InvoiceDeleteModal } from './supermercado/InvoiceDeleteModal';
import { InvoiceDatalists } from './supermercado/InvoiceDatalists';
import { Logger } from '../utils/logger';
import { mutationErrorToast } from '../services/mutationErrorToast.service';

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
      Logger.error('Error loading invoices', e);
      mutationErrorToast.notify('No se pudieron cargar las facturas. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  // Review + editing state and mutations
  const edit = useInvoiceEditing(loadInvoices);
  const {
    invoice, setInvoice,
    setItems,
    importResult, setImportResult,
    allProducts,
    pdfBlobUrl,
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

  const backToList = () => {
    setMode('list');
    setInvoice(null);
    setItems([]);
    setImportResult(null);
  };

  // ──────────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-dvh bg-gray-50 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center gap-3">
          <button
            onClick={() => mode === 'review' ? backToList() : navigate('/supermercado/admin')}
            aria-label="Volver"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600 transition-colors"
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2">
            <FileText size={20} className="text-blue-600" />
            <h1 className="text-base font-bold text-gray-900">
              {mode === 'review' && invoice ? (
                <span className="truncate max-w-xs">{invoice.originalName}</span>
              ) : (
                'Facturas importadas'
              )}
            </h1>
          </div>

          {/* Breadcrumb in review mode */}
          {mode === 'review' && invoice && (
            <div className="flex items-center gap-1.5 ml-2 text-xs text-gray-500">
              <button onClick={backToList} className="hover:text-blue-600">Lista</button>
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
        <InvoiceListMode
          invoices={invoices}
          loadingList={loadingList}
          uploading={uploading}
          uploadError={uploadError}
          onUpload={handleUpload}
          onDismissError={() => setUploadError(null)}
          onOpen={openInvoice}
          onDelete={setDeleteConfirm}
        />
      )}

      {/* ── REVIEW MODE ── */}
      {mode === 'review' && invoice && (
        <div className="flex flex-col px-4 pt-4 pb-2 gap-3" style={{ height: 'calc(100dvh - 56px)' }}>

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
                    {importResult.itemsImported} ítems · {importResult.itemsCreated} productos nuevos · Ciclo #{importResult.cycleId}
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <InvoiceInfoStrip
            invoice={invoice}
            edit={edit}
            onDelete={() => setDeleteConfirm(invoice.id)}
          />

          {/* Main split: PDF left | Items right */}
          <Group orientation="horizontal" className="flex-1 min-h-0">

            {/* ─── LEFT: PDF viewer ─── */}
            <Panel defaultSize={42} minSize={15}>
              <InvoicePdfPanel originalName={invoice.originalName} pdfBlobUrl={pdfBlobUrl} />
            </Panel>

            {/* ─── RESIZE HANDLE ─── */}
            <Separator className="w-2 flex items-center justify-center group mx-0.5">
              <div className="w-0.5 h-10 rounded-full bg-gray-200 group-hover:bg-blue-400 group-data-[resize-handle-active]:bg-blue-500 transition-colors" />
            </Separator>

            {/* ─── RIGHT: Items table ─── */}
            <Panel minSize={10}>
              <InvoiceItemsPanel invoice={invoice} edit={edit} />
            </Panel>

          </Group>
        </div>
      )}

      {/* ── Delete confirm modal ── */}
      <AnimatePresence>
        {deleteConfirm != null && (
          <InvoiceDeleteModal
            onCancel={() => setDeleteConfirm(null)}
            onConfirm={() => deleteInvoice(deleteConfirm)}
          />
        )}
      </AnimatePresence>

      <InvoiceDatalists allProducts={allProducts} />
    </div>
  );
}

export default SupermercadoInvoicesView;

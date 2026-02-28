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
import { useEffect, useState, useCallback, useRef, type DragEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Panel, Group, Separator } from 'react-resizable-panels';
import {
  ArrowLeft, Upload, FileText, CheckCircle, XCircle, AlertCircle,
  RefreshCw, Trash2, ChevronRight,
  SkipForward, Package, Store, Calendar, Hash, DollarSign,
  ClipboardCheck, Plus, Loader2, Pencil, Check,
} from 'lucide-react';
import { environment } from '../core/config/environment';

// ─── Types ──────────────────────────────────────────────────────────────────

type MatchStatus = 'UNMATCHED' | 'AUTO_MATCHED' | 'MANUAL_MATCHED' | 'NEW_PRODUCT' | 'SKIPPED';
type ParseStatus = 'PENDING' | 'PARSED' | 'PARTIAL' | 'ERROR';

interface ProductOption {
  id:           number;  // product_id genérico
  name:         string;  // "Sal", "Leche evaporada"
  section_name: string | null;
}

interface Invoice {
  id: number;
  original_name: string;
  stored_filename: string;
  vendor: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  total_amount: number | null;
  currency: string;
  parse_status: ParseStatus;
  parse_error: string | null;
  items_total: number;
  items_matched: number;
  items_created: number | null;
  uploaded_at: string;
  imported_at: string | null;
  cycle_id: number | null;
}

interface InvoiceItem {
  id: number;
  invoice_id: number;
  product_id: number | null;
  raw_description: string;
  matched_name: string | null;
  quantity: number;
  pack_size: number | null;
  pack_size_unit: string | null;
  pack_size_base_value: number | null;
  pack_size_base_unit: string | null;
  unit_price: number | null;
  total_price: number | null;
  match_status: MatchStatus;
  match_score: number | null;
  product_name?: string;
  section_name?: string;
}

interface EditDraft {
  matched_name: string;
  quantity:     string;
  unit_price:   string;
  // total_price is auto-computed as qty × unit_price on save
}

// ─── API ─────────────────────────────────────────────────────────────────────

const API_BASE = `${environment.apiUrl}/api/supermercado/invoices`;
const apiKey = import.meta.env.VITE_API_KEY || '';

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'X-API-Key': apiKey,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(body || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmtDate(val: string | null): string {
  if (!val) return '—';
  const d = new Date(val.includes('T') ? val : val + 'T12:00:00Z');
  return d.toLocaleDateString('es-DO', {
    day: '2-digit', month: 'short', year: 'numeric',
    timeZone: 'America/Santo_Domingo',
  });
}

function fmtMoney(val: number | null, currency = 'DOP'): string {
  if (val == null) return '—';
  return new Intl.NumberFormat('es-DO', { style: 'currency', currency }).format(val);
}

function fmtNum(val: number | null | undefined): string {
  if (val == null) return '';
  const n = Number(val);
  if (isNaN(n)) return '';
  return n % 1 === 0 ? String(n) : n.toFixed(2);
}

function fmtQty(qty: number | null, pack_size: number | null, pack_size_unit: string | null): string {
  if (qty == null) return '—';
  const n = Number(qty);
  if (isNaN(n)) return '—';
  
  // Si no hay pack_size_unit o es 'unidad', mostrar solo la cantidad
  if (!pack_size_unit || pack_size_unit === 'unidad') {
    return String(n % 1 === 0 ? n : n.toFixed(2));
  }
  
  // Mostrar cantidad con unidad si existe
  const ps = pack_size ?? 1;
  const u = pack_size_unit;
  return `${n % 1 === 0 ? n : n.toFixed(2)}×${ps % 1 === 0 ? ps : ps.toFixed(2)}${u}`.trim();
}

// ─── Status UI config ─────────────────────────────────────────────────────────

const MATCH_CFG: Record<MatchStatus, { label: string; bg: string; text: string; icon: React.ReactNode }> = {
  AUTO_MATCHED:   { label: 'Auto', bg: 'bg-green-100', text: 'text-green-800', icon: <CheckCircle size={12} /> },
  MANUAL_MATCHED: { label: 'Manual', bg: 'bg-blue-100', text: 'text-blue-800', icon: <CheckCircle size={12} /> },
  NEW_PRODUCT:    { label: 'Nuevo', bg: 'bg-orange-100', text: 'text-orange-800', icon: <Plus size={12} /> },
  UNMATCHED:      { label: 'Sin match', bg: 'bg-red-100', text: 'text-red-800', icon: <XCircle size={12} /> },
  SKIPPED:        { label: 'Omitir', bg: 'bg-gray-100', text: 'text-gray-500', icon: <SkipForward size={12} /> },
};

const PARSE_CFG: Record<ParseStatus, { label: string; dot: string }> = {
  PENDING: { label: 'Pendiente', dot: 'bg-yellow-400' },
  PARSED:  { label: 'Parseado', dot: 'bg-green-400' },
  PARTIAL: { label: 'Parcial', dot: 'bg-orange-400' },
  ERROR:   { label: 'Error', dot: 'bg-red-500' },
};

// ─── Small MatchBadge ────────────────────────────────────────────────────────

function MatchBadge({ status }: { status: MatchStatus }) {
  const { label, bg, text, icon } = MATCH_CFG[status] ?? MATCH_CFG.UNMATCHED;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${bg} ${text}`}>
      {icon}{label}
    </span>
  );
}

// ─── Invoice Card (list view) ────────────────────────────────────────────────

function InvoiceCard({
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

// ─── Upload Zone ─────────────────────────────────────────────────────────────

function UploadZone({
  uploading,
  onFile,
}: {
  uploading: boolean;
  onFile: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handle = (file: File | null | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.endsWith('.pdf')) {
      alert('Solo se permiten archivos PDF');
      return;
    }
    onFile(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handle(e.dataTransfer.files?.[0]);
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onClick={() => !uploading && inputRef.current?.click()}
      className={`relative border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
        uploading ? 'cursor-wait opacity-70' : ''
      } ${
        dragging
          ? 'border-blue-400 bg-blue-50'
          : 'border-gray-300 hover:border-blue-400 hover:bg-blue-50/30'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => handle(e.target.files?.[0])}
        disabled={uploading}
      />
      {uploading ? (
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={36} className="text-blue-500 animate-spin" />
          <p className="text-sm font-medium text-blue-700">Procesando PDF…</p>
          <p className="text-xs text-gray-500">Extrayendo y analizando ítems</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <div className="w-14 h-14 bg-blue-100 rounded-full flex items-center justify-center">
            <Upload size={26} className="text-blue-600" />
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-800">Subir factura PDF</p>
            <p className="text-xs text-gray-500 mt-1">
              Arrastra aquí o <span className="text-blue-600 underline">elige un archivo</span>
            </p>
          </div>
          <p className="text-xs text-gray-400">Facturas Grupo Ramos · PDF · máx 20 MB</p>
        </div>
      )}
    </div>
  );
}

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

  // Review state
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ cycle_id: number; items_imported: number; items_created: number } | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);

  // Inline editing
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft>({ matched_name: '', quantity: '', unit_price: '' });

  // All products for autocomplete (loaded once on mount)
  const [allProducts, setAllProducts] = useState<ProductOption[]>([]);

  // "New product" inline creation flow: ask for a clean name before marking NEW_PRODUCT
  const [newProductItemId, setNewProductItemId] = useState<number | null>(null);
  const [newProductName, setNewProductName] = useState('');

  // Quick manual match field for UNMATCHED rows
  const [quickMatchId, setQuickMatchId] = useState<number | null>(null);
  const [quickMatchValue, setQuickMatchValue] = useState('');

  // Per-item inline cell editing (quantity / pack_size / pack_size_unit / unit_price)
  const [inlineDraft, setInlineDraft] = useState<Record<number, { quantity: string; pack_size: string; pack_size_unit: string; unit_price: string }>>({});

  const initInlineDraft = (item: InvoiceItem) =>
    setInlineDraft(prev => prev[item.id] ? prev : ({
      ...prev,
      [item.id]: {
        quantity:       fmtNum(item.quantity),
        pack_size:      fmtNum(item.pack_size),
        pack_size_unit: item.pack_size_unit ?? '',
        unit_price:     fmtNum(item.unit_price),
      },
    }));

  const setInlineField = (id: number, field: 'quantity' | 'pack_size' | 'pack_size_unit' | 'unit_price', value: string) =>
    setInlineDraft(prev => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  // PDF blob URL (fetched with auth header so it works in iframe)
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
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

  useEffect(() => { loadInvoices(); }, [loadInvoices]);

  // Load product list for autocomplete (productos genéricos)
  useEffect(() => {
    const productsUrl = `${environment.apiUrl}/api/supermercado/products`;
    console.log('[Autocomplete] Loading products from:', productsUrl);
    
    fetch(productsUrl, { headers: { 'X-API-Key': apiKey } })
      .then(r => {
        console.log('[Autocomplete] Response status:', r.status);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((products: any[]) => {
        console.log('[Autocomplete] Loaded products:', products.length);
        const options: ProductOption[] = products.map(p => ({
          id: p.id,
          name: p.name,
          section_name: p.section_name || null,
        }));
        console.log('[Autocomplete] Products sample:', options.slice(0, 3).map(o => o.name));
        setAllProducts(options);
      })
      .catch(err => {
        console.error('[Autocomplete] Error loading products:', err);
      });
  }, []);

  // Load PDF as blob when entering review mode (needed to pass auth header)
  useEffect(() => {
    if (!invoice) { setPdfBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null; }); return; }
    let objectUrl: string | null = null;
    fetch(`${API_BASE}/${invoice.id}/pdf`, { headers: { 'X-API-Key': apiKey } })
      .then(r => r.blob())
      .then(blob => { objectUrl = URL.createObjectURL(blob); setPdfBlobUrl(objectUrl); })
      .catch(() => setPdfBlobUrl(null));
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice?.id]);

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

  // ── Toggle item skip ───────────────────────────────────────
  const toggleSkip = async (item: InvoiceItem) => {
    if (!invoice) return;
    const newStatus: MatchStatus = item.match_status === 'SKIPPED'
      ? (item.product_id ? 'AUTO_MATCHED' : 'UNMATCHED')
      : 'SKIPPED';
    try {
      const updated = await apiFetch<InvoiceItem>(`/${invoice.id}/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match_status: newStatus }),
      });
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, match_status: updated.match_status } : i));
    } catch (e: unknown) {
      alert('Error al actualizar ítem: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  // ── Mark as NEW_PRODUCT ────────────────────────────────────
  // Start "New Product" inline creation flow
  const startNewProduct = (item: InvoiceItem) => {
    if (item.match_status === 'NEW_PRODUCT') {
      // Toggle back to UNMATCHED
      apiFetch<InvoiceItem>(`/${invoice!.id}/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match_status: 'UNMATCHED' }),
      }).then(updated => setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...updated } : i)))
        .catch(e => alert('Error: ' + String(e)));
      return;
    }
    setNewProductItemId(item.id);
    setNewProductName(item.matched_name || item.raw_description || '');
    setEditingId(null);
    setQuickMatchId(null);
  };

  const confirmNewProduct = async (item: InvoiceItem) => {
    if (!invoice) return;
    const cleanName = newProductName.trim() || item.raw_description;
    try {
      const updated = await apiFetch<InvoiceItem>(`/${invoice.id}/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match_status: 'NEW_PRODUCT', matched_name: cleanName }),
      });
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...updated } : i));
      setNewProductItemId(null);
    } catch (e: unknown) {
      alert('Error: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  // Quick manual match for UNMATCHED rows using autocomplete
  const confirmManualMatch = async (item: InvoiceItem, selectedName: string) => {
    if (!invoice) return;
    const trimmed = selectedName.trim();
    if (!trimmed) return;
    const product = allProducts.find(p => p.name === trimmed);
    // No match → directly create as NEW_PRODUCT with the typed name
    if (!product) {
      try {
        const updated = await apiFetch<InvoiceItem>(`/${invoice.id}/items/${item.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ match_status: 'NEW_PRODUCT', matched_name: trimmed }),
        });
        setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...updated } : i));
        setQuickMatchId(null);
        setQuickMatchValue('');
      } catch (e: unknown) {
        alert('Error: ' + (e instanceof Error ? e.message : String(e)));
      }
      return;
    }
    try {
      const updated = await apiFetch<InvoiceItem>(`/${invoice.id}/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match_status: 'MANUAL_MATCHED', matched_name: product.name, product_id: product.id }),
      });
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...updated } : i));
      setQuickMatchId(null);
      setQuickMatchValue('');
    } catch (e: unknown) {
      alert('Error: ' + (e instanceof Error ? e.message : String(e)));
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

  // ── Import ─────────────────────────────────────────────────
  const handleImport = async () => {
    if (!invoice) return;
    setImporting(true);
    try {
      const result = await apiFetch<{ cycle_id: number; items_imported: number; items_created: number }>(
        `/${invoice.id}/import`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
      );
      setImportResult(result);
      // Refresh invoice state
      const updated = await apiFetch<{ invoice: Invoice; items: InvoiceItem[] }>(`/${invoice.id}`);
      setInvoice(updated.invoice);
      setItems(updated.items);
      loadInvoices();
    } catch (e: unknown) {
      alert('Error al importar: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setImporting(false);
    }
  };

  // ── Save inline edit ─────────────────────────────────────────
  const saveInline = async (item: InvoiceItem) => {
    if (!invoice) return;
    const draft = inlineDraft[item.id];
    if (!draft) return;
    const body: Record<string, unknown> = {};
    const qty = parseFloat(draft.quantity);
    const up  = parseFloat(draft.unit_price);
    if (!isNaN(qty) && qty !== item.quantity) body.quantity = qty;
    const ps = parseFloat(draft.pack_size);
    if (!isNaN(ps) && ps !== item.pack_size) body.pack_size = ps;
    if (draft.pack_size_unit.trim() !== (item.pack_size_unit ?? '')) body.pack_size_unit = draft.pack_size_unit.trim() || null;
    if (!isNaN(up) && up !== item.unit_price) {
      body.unit_price = up;
      const q = !isNaN(qty) ? qty : (item.quantity ?? 1);
      body.total_price = +(q * up).toFixed(2);
    } else if (!isNaN(qty) && qty !== item.quantity && item.unit_price != null) {
      body.total_price = +(qty * item.unit_price).toFixed(2);
    }
    if (Object.keys(body).length === 0) {
      setInlineDraft(prev => { const n = { ...prev }; delete n[item.id]; return n; });
      return;
    }
    try {
      const updated = await apiFetch<InvoiceItem>(`/${invoice.id}/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...updated } : i));
      setInlineDraft(prev => { const n = { ...prev }; delete n[item.id]; return n; });
    } catch (e: unknown) {
      alert('Error: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  const saveEdit = async (item: InvoiceItem) => {
    if (!invoice) return;
    try {
      const body: Record<string, unknown> = {
        match_status: 'MANUAL_MATCHED',
        matched_name: editDraft.matched_name.trim() || item.matched_name || item.raw_description,
      };
      // Wire up product_id when the name matches exactly
      const productMatch = allProducts.find(p => p.name === editDraft.matched_name.trim());
      if (productMatch) body.product_id = productMatch.id;

      const qty = parseFloat(editDraft.quantity);
      const up  = parseFloat(editDraft.unit_price);
      if (!isNaN(qty)) body.quantity   = qty;
      if (!isNaN(up))  body.unit_price = up;
      // Compute total from qty × price — total field is read-only for users
      if (!isNaN(qty) && !isNaN(up)) body.total_price = +(qty * up).toFixed(2);

      const updated = await apiFetch<InvoiceItem>(`/${invoice.id}/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...updated } : i));
      setEditingId(null);
    } catch (e: unknown) {
      alert('Error al guardar: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  // ── Derived ─────────────────────────────────────────────────
  const activeItems    = items.filter(i => i.match_status !== 'SKIPPED');
  const matchedItems   = items.filter(i => ['AUTO_MATCHED','MANUAL_MATCHED','NEW_PRODUCT'].includes(i.match_status));
  const unmatchedItems = items.filter(i => i.match_status === 'UNMATCHED');
  const skippedItems   = items.filter(i => i.match_status === 'SKIPPED');
  const isImported     = !!invoice?.imported_at;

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
          <Group direction="horizontal" className="flex-1 min-h-0">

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
                                      unit:         item.unit ?? '',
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

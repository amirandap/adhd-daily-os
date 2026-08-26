import { useEffect, useState } from 'react';
import { Logger } from '../../utils/logger';
import type { Invoice, InvoiceItem, InvoiceProductOption, InvoiceEditDraft, MatchStatus } from './types';
import { apiFetch, apiFetchInvoiceBlob } from './invoiceApi';
import { apiFetch as supermercadoApiFetch } from './api';
import { fmtNum } from './invoiceFormat';

type InlineDraft = { quantity: string; packSize: string; packSizeUnit: string; unitPrice: string };

/**
 * Owns the review/editing state and all matching/import mutations for a single
 * invoice. The list-level state (mode, invoices, upload) stays in the view.
 */
export function useInvoiceEditing(onInvoicesRefresh: () => void) {
  // Review state
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ cycleId: number; itemsImported: number; itemsCreated: number } | null>(null);

  // Inline editing
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<InvoiceEditDraft>({ matchedName: '', quantity: '', unitPrice: '' });

  // All products for autocomplete (loaded once on mount)
  const [allProducts, setAllProducts] = useState<InvoiceProductOption[]>([]);
  const [productsError, setProductsError] = useState<string | null>(null);

  // "New product" inline creation flow: ask for a clean name before marking NEW_PRODUCT
  const [newProductItemId, setNewProductItemId] = useState<number | null>(null);
  const [newProductName, setNewProductName] = useState('');

  // Quick manual match field for UNMATCHED rows
  const [quickMatchId, setQuickMatchId] = useState<number | null>(null);
  const [quickMatchValue, setQuickMatchValue] = useState('');

  // Per-item inline cell editing (quantity / packSize / packSizeUnit / unitPrice)
  const [inlineDraft, setInlineDraft] = useState<Record<number, InlineDraft>>({});

  const initInlineDraft = (item: InvoiceItem) =>
    setInlineDraft(prev => prev[item.id] ? prev : ({
      ...prev,
      [item.id]: {
        quantity:     fmtNum(item.quantity),
        packSize:     fmtNum(item.packSize),
        packSizeUnit: item.packSizeUnit ?? '',
        unitPrice:    fmtNum(item.unitPrice),
      },
    }));

  const setInlineField = (id: number, field: 'quantity' | 'packSize' | 'packSizeUnit' | 'unitPrice', value: string) =>
    setInlineDraft(prev => ({ ...prev, [id]: { ...prev[id], [field]: value } }));

  // PDF blob URL (fetched with auth header so it works in iframe)
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Load product list for autocomplete (productos genéricos)
  useEffect(() => {
    const controller = new AbortController();
    setProductsError(null);

    supermercadoApiFetch<Array<{ id: number; name: string; sectionName?: string | null }>>(
      '/products',
      { signal: controller.signal, retries: 2 },
    )
      .then(products => {
        const options: InvoiceProductOption[] = products.map(p => ({
          id: p.id,
          name: p.name,
          sectionName: p.sectionName || null,
        }));
        setAllProducts(options);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        Logger.error('[Autocomplete] Error loading products', err);
        setProductsError(err instanceof Error ? err.message : 'No se pudo cargar el listado de productos');
      });

    return () => controller.abort();
  }, []);

  // Load PDF as blob when entering review mode (needed to pass auth header)
  useEffect(() => {
    if (!invoice) {
      setPdfBlobUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null; });
      setPdfError(null);
      return;
    }
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setPdfError(null);

    apiFetchInvoiceBlob(`/${invoice.id}/pdf`, { signal: controller.signal, retries: 1 })
      .then(blob => { objectUrl = URL.createObjectURL(blob); setPdfBlobUrl(objectUrl); })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        Logger.error('[Invoice PDF] Error loading pdf', err);
        setPdfBlobUrl(null);
        setPdfError(err instanceof Error ? err.message : 'No se pudo cargar el PDF');
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice?.id]);

  // ── Toggle item skip ───────────────────────────────────────
  const toggleSkip = async (item: InvoiceItem) => {
    if (!invoice) return;
    const newStatus: MatchStatus = item.matchStatus === 'SKIPPED'
      ? (item.productId ? 'AUTO_MATCHED' : 'UNMATCHED')
      : 'SKIPPED';
    try {
      const updated = await apiFetch<InvoiceItem>(`/${invoice.id}/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchStatus: newStatus }),
      });
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, matchStatus: updated.matchStatus } : i));
    } catch (e: unknown) {
      alert('Error al actualizar ítem: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  // ── Mark as NEW_PRODUCT ────────────────────────────────────
  // Start "New Product" inline creation flow
  const startNewProduct = (item: InvoiceItem) => {
    if (item.matchStatus === 'NEW_PRODUCT') {
      // Toggle back to UNMATCHED
      apiFetch<InvoiceItem>(`/${invoice!.id}/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchStatus: 'UNMATCHED' }),
      }).then(updated => setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...updated } : i)))
        .catch(e => alert('Error: ' + String(e)));
      return;
    }
    setNewProductItemId(item.id);
    setNewProductName(item.matchedName || item.rawDescription || '');
    setEditingId(null);
    setQuickMatchId(null);
  };

  const confirmNewProduct = async (item: InvoiceItem) => {
    if (!invoice) return;
    const cleanName = newProductName.trim() || item.rawDescription;
    try {
      const updated = await apiFetch<InvoiceItem>(`/${invoice.id}/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchStatus: 'NEW_PRODUCT', matchedName: cleanName }),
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
          body: JSON.stringify({ matchStatus: 'NEW_PRODUCT', matchedName: trimmed }),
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
        body: JSON.stringify({ matchStatus: 'MANUAL_MATCHED', matchedName: product.name, productId: product.id }),
      });
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...updated } : i));
      setQuickMatchId(null);
      setQuickMatchValue('');
    } catch (e: unknown) {
      alert('Error: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  // ── Import ─────────────────────────────────────────────────
  const handleImport = async () => {
    if (!invoice) return;
    setImporting(true);
    try {
      const result = await apiFetch<{ cycleId: number; itemsImported: number; itemsCreated: number }>(
        `/${invoice.id}/import`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
      );
      setImportResult(result);
      // Refresh invoice state
      const updated = await apiFetch<{ invoice: Invoice; items: InvoiceItem[] }>(`/${invoice.id}`);
      setInvoice(updated.invoice);
      setItems(updated.items);
      onInvoicesRefresh();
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
    const up  = parseFloat(draft.unitPrice);
    if (!isNaN(qty) && qty !== item.quantity) body.quantity = qty;
    const ps = parseFloat(draft.packSize);
    if (!isNaN(ps) && ps !== item.packSize) body.packSize = ps;
    if (draft.packSizeUnit.trim() !== (item.packSizeUnit ?? '')) body.packSizeUnit = draft.packSizeUnit.trim() || null;
    if (!isNaN(up) && up !== item.unitPrice) {
      body.unitPrice = up;
      const q = !isNaN(qty) ? qty : (item.quantity ?? 1);
      body.totalPrice = +(q * up).toFixed(2);
    } else if (!isNaN(qty) && qty !== item.quantity && item.unitPrice != null) {
      body.totalPrice = +(qty * item.unitPrice).toFixed(2);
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
        matchStatus: 'MANUAL_MATCHED',
        matchedName: editDraft.matchedName.trim() || item.matchedName || item.rawDescription,
      };
      // Wire up productId when the name matches exactly
      const productMatch = allProducts.find(p => p.name === editDraft.matchedName.trim());
      if (productMatch) body.productId = productMatch.id;

      const qty = parseFloat(editDraft.quantity);
      const up  = parseFloat(editDraft.unitPrice);
      if (!isNaN(qty)) body.quantity   = qty;
      if (!isNaN(up))  body.unitPrice = up;
      // Compute total from qty × price — total field is read-only for users
      if (!isNaN(qty) && !isNaN(up)) body.totalPrice = +(qty * up).toFixed(2);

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
  const activeItems    = items.filter(i => i.matchStatus !== 'SKIPPED');
  const matchedItems   = items.filter(i => ['AUTO_MATCHED','MANUAL_MATCHED','NEW_PRODUCT'].includes(i.matchStatus));
  const unmatchedItems = items.filter(i => i.matchStatus === 'UNMATCHED');
  const skippedItems   = items.filter(i => i.matchStatus === 'SKIPPED');
  const isImported     = !!invoice?.importedAt;

  return {
    // review state + setters (used by view for upload/open/delete flows)
    invoice, setInvoice,
    items, setItems,
    importing,
    importResult, setImportResult,
    // inline editing
    editingId, setEditingId,
    editDraft, setEditDraft,
    // autocomplete
    allProducts, productsError,
    // new-product flow
    newProductItemId, setNewProductItemId,
    newProductName, setNewProductName,
    // quick match
    quickMatchId, setQuickMatchId,
    quickMatchValue, setQuickMatchValue,
    // inline cell editing
    inlineDraft, initInlineDraft, setInlineField,
    // pdf
    pdfBlobUrl, pdfError,
    // handlers
    toggleSkip,
    startNewProduct,
    confirmNewProduct,
    confirmManualMatch,
    handleImport,
    saveInline,
    saveEdit,
    // derived
    activeItems, matchedItems, unmatchedItems, skippedItems, isImported,
  };
}

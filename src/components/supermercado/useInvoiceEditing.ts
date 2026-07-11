import { useEffect, useState } from 'react';
import { environment } from '../../core/config/environment';
import type { Invoice, InvoiceItem, InvoiceProductOption, InvoiceEditDraft, MatchStatus } from './types';
import { API_BASE, apiKey, apiFetch } from './invoiceApi';
import { fmtNum } from './invoiceFormat';

type InlineDraft = { quantity: string; pack_size: string; pack_size_unit: string; unit_price: string };

/**
 * Owns the review/editing state and all matching/import mutations for a single
 * invoice. The list-level state (mode, invoices, upload) stays in the view.
 */
export function useInvoiceEditing(onInvoicesRefresh: () => void) {
  // Review state
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ cycle_id: number; items_imported: number; items_created: number } | null>(null);

  // Inline editing
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<InvoiceEditDraft>({ matched_name: '', quantity: '', unit_price: '' });

  // All products for autocomplete (loaded once on mount)
  const [allProducts, setAllProducts] = useState<InvoiceProductOption[]>([]);

  // "New product" inline creation flow: ask for a clean name before marking NEW_PRODUCT
  const [newProductItemId, setNewProductItemId] = useState<number | null>(null);
  const [newProductName, setNewProductName] = useState('');

  // Quick manual match field for UNMATCHED rows
  const [quickMatchId, setQuickMatchId] = useState<number | null>(null);
  const [quickMatchValue, setQuickMatchValue] = useState('');

  // Per-item inline cell editing (quantity / pack_size / pack_size_unit / unit_price)
  const [inlineDraft, setInlineDraft] = useState<Record<number, InlineDraft>>({});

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

  // Load product list for autocomplete (productos genéricos)
  useEffect(() => {
    const productsUrl = `${environment.apiUrl}/api/supermercado/products`;
    console.warn('[Autocomplete] Loading products from:', productsUrl);

    fetch(productsUrl, { headers: { 'X-API-Key': apiKey } })
      .then(r => {
        console.warn('[Autocomplete] Response status:', r.status);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .then((products: any[]) => {
        console.warn('[Autocomplete] Loaded products:', products.length);
        const options: InvoiceProductOption[] = products.map(p => ({
          id: p.id,
          name: p.name,
          section_name: p.section_name || null,
        }));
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
    allProducts,
    // new-product flow
    newProductItemId, setNewProductItemId,
    newProductName, setNewProductName,
    // quick match
    quickMatchId, setQuickMatchId,
    quickMatchValue, setQuickMatchValue,
    // inline cell editing
    inlineDraft, initInlineDraft, setInlineField,
    // pdf
    pdfBlobUrl,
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

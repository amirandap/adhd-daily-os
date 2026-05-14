/**
 * SupermercadoProductsView
 * Admin CRUD para productos del supermercado.
 * Permite crear, editar, activar/desactivar y eliminar (soft) productos.
 * Ruta: /supermercado/products
 */
import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, Plus, Edit2, Trash2, RefreshCw,
  ToggleLeft, ToggleRight, Search, X, Check,
  Store, DollarSign, Package, Barcode, PlusCircle,
  Clock, ShoppingCart, Eye,
} from 'lucide-react';
import { environment } from '../core/config/environment';

// ─── Types ───────────────────────────────────────────────────
interface Section {
  id: number;
  name: string;
  sort_order: number;
}

interface BarcodeEntry {
  code: string;
  brand: string;
}

interface Product {
  id: number;
  section_id: number;
  section_name: string;
  name: string;
  alias: string | null;
  active: number;
  sort_order: number;
  default_quantity: number;
  frequency_days: number | null;
  pending: number;
  preferred_store: string | null;
  max_price: number | null;
  barcodes: BarcodeEntry[] | null;
}

type ProductDraft = Omit<Product, 'id' | 'section_name'>;

const EMPTY_DRAFT: ProductDraft = {
  section_id: 0,
  name: '',
  alias: null,
  active: 1,
  sort_order: 0,
  default_quantity: 1,
  frequency_days: null,
  pending: 0,
  preferred_store: null,
  max_price: null,
  barcodes: null,
};

// ─── API helpers ─────────────────────────────────────────────
const API_BASE = `${environment.apiUrl}/api/supermercado`;
const apiKey = import.meta.env.VITE_API_KEY || '';

async function apiFetch(path: string, options: RequestInit = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`);
  return res.json();
}

// ─── Product Form Modal ───────────────────────────────────────
function ProductModal({
  product,
  sections,
  storeOptions,
  onSave,
  onClose,
}: {
  product: Product | null;
  sections: Section[];
  storeOptions: string[];
  onSave: (data: ProductDraft) => Promise<void>;
  onClose: () => void;
}) {
  const isEdit = product !== null;
  const [draft, setDraft] = useState<ProductDraft>(
    product
      ? {
          section_id: product.section_id,
          name: product.name,
          alias: product.alias,
          active: product.active,
          sort_order: product.sort_order,
          default_quantity: product.default_quantity,
          frequency_days: product.frequency_days,
          pending: product.pending,
          preferred_store: product.preferred_store,
          max_price: product.max_price != null ? Number(product.max_price) : null,
          barcodes: product.barcodes ?? null,
        }
      : { ...EMPTY_DRAFT, section_id: sections[0]?.id ?? 0 }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Barcode add form state
  const [bcCode, setBcCode] = useState('');
  const [bcBrand, setBcBrand] = useState('');

  const addBarcode = () => {
    if (!bcCode.trim()) return;
    const entry: BarcodeEntry = { code: bcCode.trim(), brand: bcBrand.trim() };
    set('barcodes', [...(draft.barcodes ?? []), entry]);
    setBcCode('');
    setBcBrand('');
  };

  const removeBarcode = (idx: number) => {
    const updated = (draft.barcodes ?? []).filter((_, i) => i !== idx);
    set('barcodes', updated.length ? updated : null);
  };

  const set = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) =>
    setDraft(prev => ({ ...prev, [key]: value }));

  const handleSubmit = async () => {
    if (!draft.name.trim()) { setError('El nombre es requerido'); return; }
    if (!draft.section_id) { setError('Selecciona una sección'); return; }
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
    } catch (e: unknown) {
      setError((e as Error).message || 'Error al guardar');
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 60, opacity: 0 }}
        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 bg-gray-50">
          <span className="text-2xl">{isEdit ? '✏️' : '➕'}</span>
          <div className="flex-1">
            <h2 className="text-base font-bold text-gray-800">
              {isEdit ? 'Editar producto' : 'Nuevo producto'}
            </h2>
            {isEdit && <p className="text-xs text-gray-400">ID #{product!.id}</p>}
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-200 transition-colors text-gray-500">
            <X size={18} />
          </button>
        </div>

        {/* Form */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-2 text-sm text-red-700">
              ⚠️ {error}
            </div>
          )}

          {/* Nombre */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
              Nombre *
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={e => set('name', e.target.value)}
              placeholder="ej. Leche sin lactosa"
              className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              autoFocus
            />
          </div>

          {/* Alias */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
              Alias / nombre alternativo
            </label>
            <input
              type="text"
              value={draft.alias ?? ''}
              onChange={e => set('alias', e.target.value || null)}
              placeholder="ej. Leche entera, La Serenísima"
              className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            <p className="text-[11px] text-gray-400 mt-0.5">Nombre con el que el proveedor lo conoce</p>
          </div>

          {/* Sección */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
              Sección *
            </label>
            <select
              value={draft.section_id}
              onChange={e => set('section_id', parseInt(e.target.value, 10))}
              className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
            >
              {sections.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          {/* Tienda preferida + Precio máximo */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                <Store size={11} /> Tienda preferida
              </label>
              <input
                type="text"
                list="store-datalist"
                value={draft.preferred_store ?? ''}
                onChange={e => set('preferred_store', e.target.value || null)}
                placeholder="ej. Costco"
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
              <datalist id="store-datalist">
                {storeOptions.map(s => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                <DollarSign size={11} /> Precio máximo
              </label>
              <input
                type="number"
                min={0}
                step={0.01}
                value={draft.max_price ?? ''}
                onChange={e => set('max_price', e.target.value === '' ? null : parseFloat(e.target.value))}
                placeholder="0.00"
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
          </div>

          {/* Cantidad por defecto + Frecuencia + Sort */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
                Cantidad
              </label>
              <input
                type="number"
                min={1}
                value={draft.default_quantity}
                onChange={e => set('default_quantity', parseInt(e.target.value, 10) || 1)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
                Frec. (días)
              </label>
              <input
                type="number"
                min={1}
                value={draft.frequency_days ?? ''}
                onChange={e => set('frequency_days', e.target.value === '' ? null : parseInt(e.target.value, 10))}
                placeholder="7"
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
                Orden
              </label>
              <input
                type="number"
                value={draft.sort_order}
                onChange={e => set('sort_order', parseInt(e.target.value, 10) || 0)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
          </div>

          {/* Códigos de Barra */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-2">
              <Barcode size={11} /> Códigos de barra
            </label>

            {/* Lista */}
            {(draft.barcodes ?? []).length > 0 && (
              <div className="flex flex-col gap-1.5 mb-2">
                {(draft.barcodes ?? []).map((bc, i) => (
                  <div key={i} className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5">
                    <span className="font-mono text-sm text-gray-800 flex-1">{bc.code}</span>
                    {bc.brand && (
                      <span className="text-xs text-gray-500 italic">{bc.brand}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeBarcode(i)}
                      className="text-red-400 hover:text-red-600 transition-colors"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Agregar nuevo */}
            <div className="flex gap-2">
              <input
                type="text"
                value={bcCode}
                onChange={e => setBcCode(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addBarcode()}
                placeholder="Código (ej. 7501234567890)"
                className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 font-mono"
              />
              <input
                type="text"
                value={bcBrand}
                onChange={e => setBcBrand(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addBarcode()}
                placeholder="Marca (opc.)"
                className="w-28 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
              <button
                type="button"
                onClick={addBarcode}
                disabled={!bcCode.trim()}
                className="p-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white transition-colors disabled:opacity-30"
                title="Agregar código"
              >
                <PlusCircle size={18} />
              </button>
            </div>
            <p className="text-[11px] text-gray-400 mt-1">Un producto puede tener múltiples barcodes (distintas marcas)</p>
          </div>

          {/* Toggles: Activo + Pendiente */}
          <div className="flex gap-4">
            <button
              onClick={() => set('active', draft.active ? 0 : 1)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all flex-1 justify-center ${
                draft.active
                  ? 'border-green-400 bg-green-50 text-green-700'
                  : 'border-gray-200 bg-gray-50 text-gray-400'
              }`}
            >
              {draft.active ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
              {draft.active ? 'Activo' : 'Inactivo'}
            </button>
            <button
              onClick={() => set('pending', draft.pending ? 0 : 1)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all flex-1 justify-center ${
                draft.pending
                  ? 'border-amber-400 bg-amber-50 text-amber-700'
                  : 'border-gray-200 bg-gray-50 text-gray-400'
              }`}
            >
              <Package size={16} />
              {draft.pending ? 'Pendiente ⚠️' : 'Sin pendiente'}
            </button>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3 px-5 py-4 border-t border-gray-100 bg-gray-50">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-semibold hover:bg-gray-100 transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-sm font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving ? (
              <RefreshCw size={16} className="animate-spin" />
            ) : (
              <Check size={16} />
            )}
            {saving ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Crear producto'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Delete Confirm Modal ──────────────────────────────────────
function ConfirmModal({
  product,
  onConfirm,
  onClose,
}: {
  product: Product;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="bg-white rounded-3xl shadow-2xl p-6 max-w-sm w-full text-center"
      >
        <span className="text-5xl block mb-3">🗑️</span>
        <h3 className="text-lg font-bold text-gray-800 mb-1">Desactivar producto</h3>
        <p className="text-sm text-gray-500 mb-5">
          <strong className="text-gray-800">{product.name}</strong> quedará inactivo y no aparecerá en la lista.
          Puedes reactivarlo después.
        </p>
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-semibold"
          >
            Cancelar
          </button>
          <button
            disabled={saving}
            onClick={async () => { setSaving(true); await onConfirm(); }}
            className="flex-1 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-bold transition-colors disabled:opacity-50"
          >
            {saving ? 'Desactivando...' : 'Desactivar'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Product History Types ────────────────────────────────────
interface OrderHistoryEntry {
  cycle_id: number;
  receipt_id: number;
  requested_quantity: number;
  received_quantity: number;
  closed_at: string | null;
}

// ─── Product View Modal ────────────────────────────────────────
function ProductViewModal({
  product,
  onEdit,
  onClose,
}: {
  product: Product;
  onEdit: () => void;
  onClose: () => void;
}) {
  const [history, setHistory] = useState<OrderHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  useEffect(() => {
    apiFetch(`/products/${product.id}/history`)
      .then(data => setHistory(data))
      .catch(() => setHistory([]))
      .finally(() => setLoadingHistory(false));
  }, [product.id]);

  const formatDate = (iso: string | null) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 60, opacity: 0 }}
        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 bg-gray-50">
          <span className="text-2xl">📦</span>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-bold text-gray-800 truncate">{product.name}</h2>
            {product.alias && (
              <p className="text-xs text-gray-400 italic truncate">{product.alias}</p>
            )}
          </div>
          <button
            onClick={onEdit}
            className="flex items-center gap-1.5 bg-blue-500 hover:bg-blue-600 text-white px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors"
          >
            <Edit2 size={13} />
            Editar
          </button>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-200 transition-colors text-gray-500 ml-1">
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">

          {/* Info chips */}
          <div className="flex flex-wrap gap-2">
            <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold ${
              product.active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
            }`}>
              {product.active ? '✅ Activo' : '⚫ Inactivo'}
            </span>
            {product.pending === 1 && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
                ⚠️ Pendiente
              </span>
            )}
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">
              {product.section_name}
            </span>
          </div>

          {/* Details grid */}
          <div className="grid grid-cols-2 gap-3">
            {product.preferred_store && (
              <div className="bg-blue-50 rounded-2xl p-3">
                <p className="text-[10px] font-bold text-blue-400 uppercase tracking-wide flex items-center gap-1 mb-0.5">
                  <Store size={10} /> Tienda
                </p>
                <p className="text-sm font-semibold text-blue-800">{product.preferred_store}</p>
              </div>
            )}
            {product.max_price != null && (
              <div className="bg-green-50 rounded-2xl p-3">
                <p className="text-[10px] font-bold text-green-500 uppercase tracking-wide flex items-center gap-1 mb-0.5">
                  <DollarSign size={10} /> Precio máx.
                </p>
                <p className="text-sm font-semibold text-green-800">${Number(product.max_price).toFixed(2)}</p>
              </div>
            )}
            <div className="bg-gray-50 rounded-2xl p-3">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide flex items-center gap-1 mb-0.5">
                <Package size={10} /> Cantidad
              </p>
              <p className="text-sm font-semibold text-gray-700">x{product.default_quantity}</p>
            </div>
            {product.frequency_days != null && (
              <div className="bg-gray-50 rounded-2xl p-3">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide flex items-center gap-1 mb-0.5">
                  <Clock size={10} /> Frecuencia
                </p>
                <p className="text-sm font-semibold text-gray-700">cada {product.frequency_days} días</p>
              </div>
            )}
          </div>

          {/* Barcodes */}
          {(product.barcodes?.length ?? 0) > 0 && (
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide flex items-center gap-1 mb-2">
                <Barcode size={10} /> Códigos de barra
              </p>
              <div className="flex flex-col gap-1.5">
                {product.barcodes!.map((bc, i) => (
                  <div key={i} className="flex items-center gap-2 bg-gray-50 border border-gray-100 rounded-xl px-3 py-1.5">
                    <span className="font-mono text-sm text-gray-800 flex-1">{bc.code}</span>
                    {bc.brand && <span className="text-xs text-gray-400 italic">{bc.brand}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Order history */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide flex items-center gap-1 mb-3">
              <ShoppingCart size={10} /> Historial de pedidos
            </p>

            {loadingHistory ? (
              <div className="flex justify-center py-6 text-gray-300">
                <RefreshCw size={20} className="animate-spin" />
              </div>
            ) : history.length === 0 ? (
              <div className="text-center py-6 text-gray-400 text-sm bg-gray-50 rounded-2xl">
                Sin pedidos registrados aún
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {history.map((entry, i) => {
                  const received = entry.received_quantity > 0;
                  const partial = received && entry.received_quantity < entry.requested_quantity;
                  return (
                    <div
                      key={i}
                      className="flex items-center gap-3 bg-gray-50 rounded-2xl px-4 py-3"
                    >
                      <span className="text-lg flex-shrink-0">
                        {received ? (partial ? '🟡' : '✅') : '❌'}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-700">
                          {received ? (partial ? 'Parcial' : 'Recibido') : 'No recibido'}
                        </p>
                        <p className="text-xs text-gray-400">
                          Pedido: {entry.requested_quantity} · Recibido: {entry.received_quantity}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-xs text-gray-500 font-medium">{formatDate(entry.closed_at)}</p>
                        <p className="text-[10px] text-gray-300">ciclo #{entry.cycle_id}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-5 py-4 border-t border-gray-100 bg-gray-50">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-semibold hover:bg-gray-100 transition-colors"
          >
            Cerrar
          </button>
          <button
            onClick={onEdit}
            className="flex-1 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2"
          >
            <Edit2 size={16} />
            Editar producto
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Product Row ───────────────────────────────────────────────
function ProductRow({
  product,
  onView,
  onEdit,
  onDelete,
  onToggleActive,
}: {
  product: Product;
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleActive: () => void;
}) {
  return (
    <div
      className={`flex items-center gap-2 px-3 py-2.5 rounded-xl transition-colors ${
        product.active ? 'bg-white' : 'bg-gray-50 opacity-60'
      }`}
    >
      {/* Active toggle */}
      <button
        onClick={onToggleActive}
        className={`flex-shrink-0 ${product.active ? 'text-green-500' : 'text-gray-300'}`}
        title={product.active ? 'Desactivar' : 'Activar'}
      >
        {product.active ? <ToggleRight size={22} /> : <ToggleLeft size={22} />}
      </button>

      {/* Info — clickable to view */}
      <button
        onClick={onView}
        className="flex-1 min-w-0 text-left hover:bg-gray-50 rounded-xl px-2 -mx-2 py-1 -my-1 transition-colors"
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-sm font-semibold text-gray-800 truncate">{product.name}</span>
          {product.alias && (
            <span className="text-[11px] text-gray-400 italic truncate">({product.alias})</span>
          )}
          {product.pending === 1 && (
            <span className="text-[10px] font-bold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">pendiente</span>
          )}
          {(product.barcodes?.length ?? 0) > 0 && (
            <span className="text-[10px] font-bold bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
              📷 {product.barcodes!.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap mt-0.5">
          {product.preferred_store && (
            <span className="text-[11px] text-blue-600 font-medium flex items-center gap-0.5">
              <Store size={10} /> {product.preferred_store}
            </span>
          )}
          {product.max_price != null && (
            <span className="text-[11px] text-green-600 font-medium flex items-center gap-0.5">
              <DollarSign size={10} /> máx. ${Number(product.max_price).toFixed(2)}
            </span>
          )}
          <span className="text-[11px] text-gray-400">
            x{product.default_quantity}
            {product.frequency_days != null && ` · c/${product.frequency_days}d`}
            {` · orden ${product.sort_order}`}
          </span>
        </div>
      </button>

      {/* Actions */}
      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          onClick={onView}
          className="p-2 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors"
          title="Ver detalle"
        >
          <Eye size={15} />
        </button>
        <button
          onClick={onEdit}
          className="p-2 rounded-lg hover:bg-blue-50 text-blue-500 transition-colors"
          title="Editar"
        >
          <Edit2 size={15} />
        </button>
        {product.active === 1 && (
          <button
            onClick={onDelete}
            className="p-2 rounded-lg hover:bg-red-50 text-red-400 transition-colors"
            title="Desactivar"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Main View ─────────────────────────────────────────────────
export function SupermercadoProductsView() {
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterSection, setFilterSection] = useState<number | 'all'>('all');
  const [showInactive, setShowInactive] = useState(false);

  // Modals
  const [viewTarget, setViewTarget] = useState<Product | null>(null);
  const [editTarget, setEditTarget] = useState<Product | null | 'new'>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const [prods, secs] = await Promise.all([
        apiFetch('/products/all'),
        apiFetch('/sections'),
      ]);
      setProducts(prods);
      setSections(secs);
    } catch (e: unknown) {
      setError((e as Error).message || 'Error cargando datos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Filtered list ──
  const filtered = products.filter(p => {
    if (!showInactive && !p.active) return false;
    if (filterSection !== 'all' && p.section_id !== filterSection) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.preferred_store ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Group by section for display
  const grouped = sections
    .filter(s => filtered.some(p => p.section_id === s.id))
    .map(s => ({
      section: s,
      items: filtered
        .filter(p => p.section_id === s.id)
        .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
    }));

  // ── Handlers ──
  const handleSave = async (data: ProductDraft) => {
    if (editTarget === 'new') {
      const created = await apiFetch('/products', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      setProducts(prev => [...prev, created]);
    } else if (editTarget) {
      const updated = await apiFetch(`/products/${editTarget.id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
      setProducts(prev => prev.map(p => p.id === updated.id ? updated : p));
    }
    setEditTarget(null);
  };

  const handleDelete = async (product: Product) => {
    await apiFetch(`/products/${product.id}`, { method: 'DELETE' });
    setProducts(prev => prev.map(p => p.id === product.id ? { ...p, active: 0 } : p));
    setDeleteTarget(null);
  };

  const handleToggleActive = async (product: Product) => {
    const newActive = product.active ? 0 : 1;
    const updated = await apiFetch(`/products/${product.id}`, {
      method: 'PUT',
      body: JSON.stringify({ active: newActive }),
    });
    setProducts(prev => prev.map(p => p.id === updated.id ? updated : p));
  };

  const activeCount = products.filter(p => p.active).length;
  const inactiveCount = products.filter(p => !p.active).length;

  return (
    <div className="h-screen overflow-y-auto bg-gray-50" style={{ fontFamily: 'Poppins, system-ui, sans-serif' }}>
      {/* Header */}
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-2xl mx-auto flex items-center gap-3 px-4 py-3">
          <button
            onClick={() => navigate('/supermercado/admin')}
            className="p-2 rounded-xl hover:bg-gray-100 transition-colors text-gray-600"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="flex-1">
            <h1 className="text-base font-bold text-gray-800 flex items-center gap-2">
              🛒 Productos del supermercado
            </h1>
            <p className="text-xs text-gray-400">
              {activeCount} activos · {inactiveCount} inactivos
            </p>
          </div>
          <button
            onClick={() => load(true)}
            className="p-2 rounded-xl hover:bg-gray-100 transition-colors text-gray-500"
            title="Actualizar"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={() => setEditTarget('new')}
            className="flex items-center gap-1.5 bg-blue-500 hover:bg-blue-600 text-white px-3 py-2 rounded-xl text-sm font-semibold transition-colors shadow-sm"
          >
            <Plus size={16} />
            Nuevo
          </button>
        </div>

        {/* Search + Filters */}
        <div className="max-w-2xl mx-auto px-4 pb-3 space-y-2">
          {/* Search */}
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por nombre o tienda..."
              className="w-full border border-gray-200 rounded-xl pl-8 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                <X size={14} />
              </button>
            )}
          </div>

          {/* Section filter + inactive toggle */}
          <div className="flex gap-2 overflow-x-auto pb-0.5 scrollbar-hide">
            <button
              onClick={() => setFilterSection('all')}
              className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                filterSection === 'all'
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              Todas
            </button>
            {sections.map(s => (
              <button
                key={s.id}
                onClick={() => setFilterSection(s.id)}
                className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  filterSection === s.id
                    ? 'bg-blue-500 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {s.name}
              </button>
            ))}
            <button
              onClick={() => setShowInactive(v => !v)}
              className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ml-auto ${
                showInactive
                  ? 'bg-gray-600 text-white'
                  : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
              }`}
            >
              {showInactive ? '👁 Mostrando inactivos' : 'Mostrar inactivos'}
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-2xl mx-auto px-4 py-4 space-y-4">
        {loading && (
          <div className="flex justify-center py-16 text-gray-300">
            <RefreshCw size={32} className="animate-spin" />
          </div>
        )}

        {!loading && error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-700 text-center">
            ⚠️ {error}
            <button onClick={() => load()} className="block mx-auto mt-2 underline text-xs">
              Reintentar
            </button>
          </div>
        )}

        {!loading && !error && grouped.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <Package size={36} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">
              {search ? 'Sin resultados para tu búsqueda' : 'No hay productos'}
            </p>
          </div>
        )}

        {!loading && !error && grouped.map(({ section, items }) => (
          <div key={section.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            {/* Section header */}
            <div className="flex items-center gap-2 px-4 py-2.5 bg-gray-50 border-b border-gray-100">
              <h2 className="text-xs font-bold text-gray-600 uppercase tracking-widest flex-1">
                {section.name}
              </h2>
              <span className="text-xs text-gray-400 bg-white px-2 py-0.5 rounded-full border border-gray-100">
                {items.length}
              </span>
            </div>

            {/* Products */}
            <div className="divide-y divide-gray-50">
              {items.map(product => (
                <ProductRow
                  key={product.id}
                  product={product}
                  onView={() => setViewTarget(product)}
                  onEdit={() => setEditTarget(product)}
                  onDelete={() => setDeleteTarget(product)}
                  onToggleActive={() => handleToggleActive(product)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Modals */}
      <AnimatePresence>
        {viewTarget && (
          <ProductViewModal
            key="product-view-modal"
            product={viewTarget}
            onEdit={() => { setEditTarget(viewTarget); setViewTarget(null); }}
            onClose={() => setViewTarget(null)}
          />
        )}
        {editTarget !== null && (
          <ProductModal
            key="product-modal"
            product={editTarget === 'new' ? null : editTarget}
            sections={sections}
            storeOptions={Array.from(new Set(products.map(p => p.preferred_store).filter((s): s is string => !!s))).sort()}
            onSave={handleSave}
            onClose={() => setEditTarget(null)}
          />
        )}
        {deleteTarget && (
          <ConfirmModal
            key="confirm-modal"
            product={deleteTarget}
            onConfirm={() => handleDelete(deleteTarget)}
            onClose={() => setDeleteTarget(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

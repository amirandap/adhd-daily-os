import { useId, useState } from 'react';
import { useModalA11y } from '../../hooks/useModalA11y';
import { motion } from 'framer-motion';
import {
  RefreshCw, X, Check,
  Store, DollarSign, Package, Barcode, PlusCircle,
  ToggleLeft, ToggleRight,
} from 'lucide-react';
import { EMPTY_DRAFT } from './types';
import type { Section, BarcodeEntry, Product, ProductDraft } from './types';

// ─── Product Form Modal ───────────────────────────────────────
export function ProductModal({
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
  const uid = useId();
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: true, onClose });
  const [draft, setDraft] = useState<ProductDraft>(
    product
      ? {
          sectionId: product.sectionId,
          name: product.name,
          alias: product.alias,
          active: product.active,
          sortOrder: product.sortOrder,
          defaultQuantity: product.defaultQuantity,
          frequencyDays: product.frequencyDays,
          pending: product.pending,
          preferredStore: product.preferredStore,
          maxPrice: product.maxPrice != null ? Number(product.maxPrice) : null,
          barcodes: product.barcodes ?? null,
        }
      : { ...EMPTY_DRAFT, sectionId: sections[0]?.id ?? 0 }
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
    if (!draft.sectionId) { setError('Selecciona una sección'); return; }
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
      className="fixed inset-0 z-modal bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        tabIndex={-1}
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 60, opacity: 0 }}
        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 bg-gray-50">
          <span className="text-2xl">{isEdit ? '✏️' : '➕'}</span>
          <div className="flex-1">
            <h2 id={`${uid}-title`} className="text-base font-bold text-gray-800">
              {isEdit ? 'Editar producto' : 'Nuevo producto'}
            </h2>
            {isEdit && <p className="text-xs text-gray-400">ID #{product!.id}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-full hover:bg-gray-200 transition-colors text-gray-500"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Form */}
        <div className="p-5 space-y-4 flex-1 overflow-y-auto">
          {error && (
            <div role="alert" className="bg-red-50 border border-red-200 rounded-xl px-4 py-2 text-sm text-red-700">
              ⚠️ {error}
            </div>
          )}

          {/* Nombre */}
          <div>
            <label htmlFor={`${uid}-name`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
              Nombre *
            </label>
            <input id={`${uid}-name`}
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
            <label htmlFor={`${uid}-alias`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
              Alias / nombre alternativo
            </label>
            <input id={`${uid}-alias`}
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
            <label htmlFor={`${uid}-section`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
              Sección *
            </label>
            <select id={`${uid}-section`}
              value={draft.sectionId}
              onChange={e => set('sectionId', parseInt(e.target.value, 10))}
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
              <label htmlFor={`${uid}-store`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                <Store size={11} /> Tienda preferida
              </label>
              <input id={`${uid}-store`}
                type="text"
                list="store-datalist"
                value={draft.preferredStore ?? ''}
                onChange={e => set('preferredStore', e.target.value || null)}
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
              <label htmlFor={`${uid}-maxp`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                <DollarSign size={11} /> Precio máximo
              </label>
              <input id={`${uid}-maxp`}
                type="number"
                min={0}
                step={0.01}
                value={draft.maxPrice ?? ''}
                onChange={e => set('maxPrice', e.target.value === '' ? null : parseFloat(e.target.value))}
                placeholder="0.00"
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
          </div>

          {/* Cantidad por defecto + Frecuencia + Sort */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-3">
            <div>
              <label htmlFor={`${uid}-qty`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
                Cantidad
              </label>
              <input id={`${uid}-qty`}
                type="number"
                min={1}
                value={draft.defaultQuantity}
                onChange={e => set('defaultQuantity', parseInt(e.target.value, 10) || 1)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-freq`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
                Frec. (días)
              </label>
              <input id={`${uid}-freq`}
                type="number"
                min={1}
                value={draft.frequencyDays ?? ''}
                onChange={e => set('frequencyDays', e.target.value === '' ? null : parseInt(e.target.value, 10))}
                placeholder="7"
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-order`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide block mb-1">
                Orden
              </label>
              <input id={`${uid}-order`}
                type="number"
                value={draft.sortOrder}
                onChange={e => set('sortOrder', parseInt(e.target.value, 10) || 0)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
          </div>

          {/* Códigos de Barra */}
          <div>
            <label htmlFor={`${uid}-bc`} className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-2">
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
                      aria-label={`Quitar código ${bc.code}`}
                      className="min-h-11 min-w-11 flex items-center justify-center text-red-500 hover:text-red-700 transition-colors"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Agregar nuevo */}
            <div className="flex gap-2">
              <input
                id={`${uid}-bc`}
                type="text"
                value={bcCode}
                onChange={e => setBcCode(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addBarcode()}
                placeholder="Código (ej. 7501234567890)"
                className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 font-mono"
              />
              <input
                aria-label="Marca (opcional)"
                type="text"
                value={bcBrand}
                onChange={e => setBcBrand(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addBarcode()}
                placeholder="Marca (opc.)"
                className="w-28 shrink-0 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
              <button
                type="button"
                onClick={addBarcode}
                disabled={!bcCode.trim()}
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition-colors disabled:opacity-30"
                title="Agregar código"
                aria-label="Agregar código"
              >
                <PlusCircle size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="text-[11px] text-gray-400 mt-1">Un producto puede tener múltiples barcodes (distintas marcas)</p>
          </div>

          {/* Toggles: Activo + Pendiente */}
          <div className="flex gap-4">
            <button
              type="button"
              aria-pressed={!!draft.active}
              onClick={() => set('active', draft.active ? 0 : 1)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all flex-1 justify-center ${
                draft.active
                  ? 'border-green-400 bg-green-50 text-green-700'
                  : 'border-gray-200 bg-gray-50 text-gray-600'
              }`}
            >
              {draft.active ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
              {draft.active ? 'Activo' : 'Inactivo'}
            </button>
            <button
              type="button"
              aria-pressed={!!draft.pending}
              onClick={() => set('pending', draft.pending ? 0 : 1)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all flex-1 justify-center ${
                draft.pending
                  ? 'border-amber-400 bg-amber-50 text-amber-700'
                  : 'border-gray-200 bg-gray-50 text-gray-600'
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
            className="flex-1 min-h-11 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-semibold hover:bg-gray-100 transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="flex-1 min-h-11 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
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

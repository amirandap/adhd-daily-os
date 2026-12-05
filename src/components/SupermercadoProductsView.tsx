/**
 * SupermercadoProductsView
 * Admin CRUD para productos del supermercado.
 * Permite crear, editar, activar/desactivar y eliminar (soft) productos.
 * Ruta: /supermercado/products
 */
import { LoadingState } from './ui';
import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, Plus, RefreshCw, Search, X, Package,
} from 'lucide-react';
import { apiFetch } from './supermercado/api';
import type { Section, Product, ProductDraft } from './supermercado/types';
import { ProductModal } from './supermercado/ProductModal';
import { ConfirmModal } from './supermercado/ConfirmModal';
import { ProductViewModal } from './supermercado/ProductViewModal';
import { ProductRow } from './supermercado/ProductRow';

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
        apiFetch('/products?includeInactive=true'),
        apiFetch('/sections'),
      ]);
      setProducts(prods);
      setSections(secs);
    } catch (e: unknown) {
      setError((e as Error).message || 'Error al cargar los datos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Filtered list ──
  const filtered = products.filter(p => {
    if (!showInactive && !p.active) return false;
    if (filterSection !== 'all' && p.sectionId !== filterSection) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.preferredStore ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Group by section for display
  const grouped = sections
    .filter(s => filtered.some(p => p.sectionId === s.id))
    .map(s => ({
      section: s,
      items: filtered
        .filter(p => p.sectionId === s.id)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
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
    <div className="h-dvh overflow-y-auto bg-gray-50 font-body">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-2xl mx-auto flex items-center gap-3 px-4 py-3">
          <button
            onClick={() => navigate('/supermercado/admin')}
            aria-label="Volver"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl hover:bg-gray-100 transition-colors text-gray-600"
          >
            <ArrowLeft size={20} aria-hidden="true" />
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
            aria-label="Actualizar"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl hover:bg-gray-100 transition-colors text-gray-600"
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
              <button onClick={() => setSearch('')} aria-label="Borrar búsqueda" className="absolute right-0 top-1/2 -translate-y-1/2 min-h-11 min-w-11 flex items-center justify-center text-gray-500">
                <X size={14} aria-hidden="true" />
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
          <LoadingState message="Cargando productos..." />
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
            storeOptions={Array.from(new Set(products.map(p => p.preferredStore).filter((s): s is string => !!s))).sort()}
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

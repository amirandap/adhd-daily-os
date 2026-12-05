import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch, normalizeCycle, normalizeProduct, num, numOrNull } from './analyticsApi';
import { urgencyDays } from './analyticsFormat';
import type { CycleStat, ProductStat, SortKey, Summary } from './analyticsTypes';

/**
 * Carga y deriva las estadísticas de /analytics: normalización, filtros, orden y
 * los KPIs de la cabecera. Extracción estructural pura — lógica sin cambios.
 */
export function useAnalyticsData() {
  const [products, setProducts] = useState<ProductStat[]>([]);
  const [cycles, setCycles] = useState<CycleStat[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sortKey, setSortKey] = useState<SortKey>('demand');
  const [filterSection, setFilterSection] = useState<string>('all');
  const [showOnlyOrdered, setShowOnlyOrdered] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch('/analytics');
      setProducts((data.products as Record<string, unknown>[]).map(normalizeProduct));
      setCycles((data.cycles as Record<string, unknown>[]).map(normalizeCycle));
      setSummary({
        closedCycles: num(data.summary.closedCycles),
        avgFulfillmentRate: numOrNull(data.summary.avgFulfillmentRate),
        avgDurationHours: numOrNull(data.summary.avgDurationHours),
      });
    } catch (e: unknown) {
      setError((e as Error).message || 'Error al cargar los datos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // sections list
  const sections = useMemo(() => {
    const s = new Set(products.map(p => p.sectionName));
    return Array.from(s).sort();
  }, [products]);

  // sorted + filtered products
  const sortedProducts = useMemo(() => {
    let list = [...products];
    if (filterSection !== 'all') list = list.filter(p => p.sectionName === filterSection);
    if (showOnlyOrdered) list = list.filter(p => p.orderCount > 0);

    switch (sortKey) {
      case 'demand':
        list.sort((a, b) => Number(b.avgReceived) - Number(a.avgReceived) || b.orderCount - a.orderCount);
        break;
      case 'fulfillment_asc':
        list.sort((a, b) => (a.fulfillmentRate ?? 200) - (b.fulfillmentRate ?? 200));
        break;
      case 'fulfillment_desc':
        list.sort((a, b) => (b.fulfillmentRate ?? -1) - (a.fulfillmentRate ?? -1));
        break;
      case 'last_order':
        list.sort((a, b) => (b.lastOrderDate ?? '').localeCompare(a.lastOrderDate ?? ''));
        break;
      case 'urgency':
        list.sort((a, b) => {
          const da = urgencyDays(a) ?? 9999;
          const db = urgencyDays(b) ?? 9999;
          return da - db;
        });
        break;
      case 'name':
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
    }
    return list;
  }, [products, sortKey, filterSection, showOnlyOrdered]);

  // KPI derivations
  const urgentCount = useMemo(
    () => products.filter(p => { const d = urgencyDays(p); return d !== null && d <= 3; }).length,
    [products]
  );

  const neverOrderedCount = useMemo(
    () => products.filter(p => p.orderCount === 0).length,
    [products]
  );

  const topProduct = useMemo(() => {
    if (!products.length) return null;
    return [...products].sort((a, b) => Number(b.avgReceived) - Number(a.avgReceived))[0];
  }, [products]);

  const cycleFulfillmentTrend = useMemo(() => {
    if (cycles.length < 2) return null;
    const recent = [...cycles].slice(0, Math.ceil(cycles.length / 2));
    const older = [...cycles].slice(Math.ceil(cycles.length / 2));
    const avgRecent = recent.reduce((a, c) => a + (c.fulfillmentRate ?? 0), 0) / recent.length;
    const avgOlder = older.reduce((a, c) => a + (c.fulfillmentRate ?? 0), 0) / older.length;
    return avgRecent - avgOlder; // positive = improving
  }, [cycles]);

  return {
    products,
    cycles,
    summary,
    loading,
    error,
    load,
    sortKey, setSortKey,
    filterSection, setFilterSection,
    showOnlyOrdered, setShowOnlyOrdered,
    sections,
    sortedProducts,
    urgentCount,
    neverOrderedCount,
    topProduct,
    cycleFulfillmentTrend,
  };
}

export type AnalyticsData = ReturnType<typeof useAnalyticsData>;

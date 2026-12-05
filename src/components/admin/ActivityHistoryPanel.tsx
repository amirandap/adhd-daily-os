import { useState, useEffect, useCallback, useRef } from 'react';
import { LoadingState, ErrorState } from '../ui';
import { ApiClient, RewardRepository } from '../../core/services/api.service';
import { formatClock12h } from '../../utils/timeHelpers';
import { Logger } from '../../utils/logger';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';

// ─── Activity History Panel ───────────────────────────────────────────────────

interface HistoryItem {
  id: number;
  type: 'task' | 'reward' | string;
  action: string;
  taskName: string | null;
  rewardName: string | null;
  punishmentName: string | null;
  coinsChange: number;
  difficultyFeedback: string | null;
  timestamp: string;
}

interface HistoryResponse {
  items: HistoryItem[];
  total: number;
  balance: number;
  limit: number;
  offset: number;
}

export function ActivityHistoryPanel() {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [filter, setFilter] = useState<'all' | 'reward' | 'task'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unclaimingId, setUnclaimingId] = useState<number | null>(null);
  const [unclaimError, setUnclaimError] = useState<string | null>(null);
  const limit = 50;

  // Contador de peticiones: una respuesta de un filtro/página anterior no pisa la actual.
  const fetchSeqRef = useRef(0);
  const fetchHistory = useCallback(() => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(page * limit),
    });
    if (filter !== 'all') params.set('type', filter);
    if (from) params.set('from', from);
    if (to) params.set('to', to);

    return ApiClient.get<HistoryResponse>(`/api/timeline/activity?${params}`)
      .then(d => { if (seq === fetchSeqRef.current) setData(d); })
      .catch((err) => {
        if (seq !== fetchSeqRef.current) return;
        Logger.error('Failed to load activity history', err);
        setError('No se pudo cargar el historial. Revisa la conexión e inténtalo de nuevo.');
      })
      .finally(() => { if (seq === fetchSeqRef.current) setLoading(false); });
  }, [filter, from, to, page]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleUnclaim = async (item: HistoryItem) => {
    const ok = await confirm({
      title: `¿Devolver "${item.rewardName}"?`,
      message: `Se reembolsan ${Math.abs(item.coinsChange)} monedas a Chichi y la recompensa se marca como devuelta.`,
      confirmLabel: 'Sí, devolver y reembolsar',
      destructive: true,
    });
    if (!ok) return;
    setUnclaimError(null);
    setUnclaimingId(item.id);
    try {
      await RewardRepository.unclaim(item.id);
      await fetchHistory();
    } catch (error) {
      Logger.error('Failed to unclaim reward', error);
      setUnclaimError(`No se pudo devolver "${item.rewardName}". Revisa la conexión e inténtalo de nuevo.`);
    } finally {
      setUnclaimingId(null);
    }
  };

  const formatDate = (ts: string) => {
    const d = new Date(ts);
    return d.toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ' ' + formatClock12h(d);
  };

  const totalPages = data ? Math.ceil(data.total / limit) : 0;

  return (
    <div className="space-y-4">
      {confirmDialog}
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-800">📜 Historial de Actividad</h2>
        {data && (
          <div className="flex gap-4 text-sm">
            <span className="text-gray-500">{data.total} registros</span>
            <span className={`font-semibold ${data.balance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              Balance: {data.balance >= 0 ? '+' : ''}{data.balance} 🪙
            </span>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'reward', 'task'] as const).map(f => (
          <button
            key={f}
            onClick={() => { setFilter(f); setPage(0); }}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              filter === f
                ? 'bg-indigo-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {f === 'all' ? '🔍 Todo' : f === 'reward' ? '🎁 Redeems' : '✅ Tareas'}
          </button>
        ))}

        <div className="flex items-center gap-2 ml-auto text-sm text-gray-600">
          <label className="flex items-center gap-1">
            <span className="text-gray-400">Desde</span>
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={e => { setFrom(e.target.value); setPage(0); }}
              className="px-2 py-1 rounded border border-gray-200 text-gray-700"
            />
          </label>
          <label className="flex items-center gap-1">
            <span className="text-gray-400">Hasta</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={e => { setTo(e.target.value); setPage(0); }}
              className="px-2 py-1 rounded border border-gray-200 text-gray-700"
            />
          </label>
          {(from || to) && (
            <button
              onClick={() => { setFrom(''); setTo(''); setPage(0); }}
              className="px-2 py-1 rounded border border-gray-200 text-gray-500 hover:bg-gray-50"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {loading && (
        <LoadingState message="Cargando historial..." />
      )}
      {error && (
        <ErrorState title="No pudimos cargar el historial" message={error} />
      )}
      {unclaimError && (
        <p role="alert" className="text-red-700 text-sm py-2">{unclaimError}</p>
      )}
      {!loading && data && (
        <>
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
                <tr>
                  <th className="px-4 py-3 text-left">Fecha</th>
                  <th className="px-4 py-3 text-left">Tipo</th>
                  <th className="px-4 py-3 text-left">Nombre</th>
                  <th className="px-4 py-3 text-right">Monedas</th>
                  <th className="px-4 py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.items.map(item => {
                  const isReward = item.type === 'reward';
                  const isRedeem = isReward && item.action === 'redeem';
                  const name = item.rewardName || item.taskName || item.punishmentName || '—';
                  const coins = item.coinsChange;
                  return (
                    <tr key={item.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDate(item.timestamp)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                          isReward
                            ? 'bg-amber-100 text-amber-700'
                            : item.action === 'uncomplete'
                              ? 'bg-red-100 text-red-600'
                              : 'bg-green-100 text-green-700'
                        }`}>
                          {item.action === 'undo_redeem' ? '↩️ Compra deshecha' : isReward ? '🎁 Redeem' : item.action === 'uncomplete' ? '↩️ Des-tarea' : '✅ Tarea'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-800">{name}</td>
                      <td className={`px-4 py-3 text-right font-semibold tabular-nums ${
                        coins > 0 ? 'text-green-600' : coins < 0 ? 'text-red-500' : 'text-gray-400'
                      }`}>
                        {coins > 0 ? '+' : ''}{coins}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isRedeem && (
                          <button
                            onClick={() => handleUnclaim(item)}
                            disabled={unclaimingId === item.id}
                            className="px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-600 hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                          >
                            {unclaimingId === item.id ? 'Devolviendo…' : '↩️ Devolver'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {data.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-gray-400">Sin registros</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-sm text-gray-600">
              <button
                onClick={() => setPage(p => Math.max(0, p - 1))}
                disabled={page === 0}
                className="px-3 py-1.5 rounded border border-gray-200 disabled:opacity-40 hover:bg-gray-50"
              >
                ← Anterior
              </button>
              <span>Página {page + 1} de {totalPages}</span>
              <button
                onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className="px-3 py-1.5 rounded border border-gray-200 disabled:opacity-40 hover:bg-gray-50"
              >
                Siguiente →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default ActivityHistoryPanel;

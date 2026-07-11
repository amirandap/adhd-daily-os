import { useState, useEffect } from 'react';
import { ApiClient } from '../../core/services/api.service';

// ─── Activity History Panel ───────────────────────────────────────────────────

interface HistoryItem {
  id: number;
  type: 'task' | 'reward' | string;
  action: string;
  task_name: string | null;
  reward_name: string | null;
  coins_change: number;
  difficulty_feedback: string | null;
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
  const [filter, setFilter] = useState<'all' | 'reward' | 'task'>('all');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limit = 50;

  useEffect(() => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      mode: 'history',
      limit: String(limit),
      offset: String(page * limit),
    });
    if (filter !== 'all') params.set('type', filter);

    ApiClient.get<HistoryResponse>(`/api/timeline?${params}`)
      .then(d => setData(d))
      .catch(() => setError('No se pudo cargar el historial'))
      .finally(() => setLoading(false));
  }, [filter, page]);

  const formatDate = (ts: string) => {
    const d = new Date(ts);
    return d.toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const totalPages = data ? Math.ceil(data.total / limit) : 0;

  return (
    <div className="space-y-4">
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
      <div className="flex gap-2">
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
      </div>

      {/* Table */}
      {loading && (
        <div className="flex justify-center py-12 text-gray-400">Cargando...</div>
      )}
      {error && (
        <div className="text-red-500 text-sm py-4">{error}</div>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.items.map(item => {
                  const isReward = item.type === 'reward';
                  const name = item.reward_name || item.task_name || '—';
                  const coins = item.coins_change;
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
                          {isReward ? '🎁 Redeem' : item.action === 'uncomplete' ? '↩️ Des-tarea' : '✅ Tarea'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-800">{name}</td>
                      <td className={`px-4 py-3 text-right font-semibold tabular-nums ${
                        coins > 0 ? 'text-green-600' : coins < 0 ? 'text-red-500' : 'text-gray-400'
                      }`}>
                        {coins > 0 ? '+' : ''}{coins}
                      </td>
                    </tr>
                  );
                })}
                {data.items.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-gray-400">Sin registros</td>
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

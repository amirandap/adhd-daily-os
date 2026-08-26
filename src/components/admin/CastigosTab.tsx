import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PunishmentRepository } from '../../core/services/api.service';
import type { Punishment } from '../../models/interfaces';

// ─── Castigos Tab ─────────────────────────────────────────────────────────────

export function CastigosTab() {
  const queryClient = useQueryClient();
  const { data: punishments = [], isLoading } = useQuery({
    queryKey: ['punishments'],
    queryFn: PunishmentRepository.getAll,
  });

  const createMutation = useMutation({
    mutationFn: (p: Partial<Punishment>) => PunishmentRepository.create(p),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['punishments'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => PunishmentRepository.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['punishments'] }),
  });

  const [newP, setNewP] = useState<Partial<Punishment>>({ name: '', emoji: '⚠️', cost: 5, description: '' });

  const handleCreate = async () => {
    if (!newP.name || !newP.cost) return;
    await createMutation.mutateAsync(newP);
    setNewP({ name: '', emoji: '⚠️', cost: 5, description: '' });
  };

  if (isLoading) return <div role="status" aria-live="polite" className="p-8 text-center text-gray-400">Cargando castigos...</div>;

  return (
    <div className="space-y-4">
      {/* Create form */}
      <div className="bg-red-50 rounded-2xl p-4 border border-red-100">
        <h3 className="font-semibold text-red-700 mb-3 text-sm">➕ Nuevo castigo</h3>
        <div className="grid grid-cols-2 gap-2 mb-2">
          <input
            className="col-span-2 border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder="Nombre"
            aria-label="Nombre del castigo"
            value={newP.name ?? ''}
            onChange={e => setNewP(p => ({ ...p, name: e.target.value }))}
          />
          <input
            className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder="Emoji"
            aria-label="Emoji del castigo"
            value={newP.emoji ?? ''}
            onChange={e => setNewP(p => ({ ...p, emoji: e.target.value }))}
          />
          <input
            type="number"
            className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder="Costo (🪙)"
            aria-label="Costo en monedas"
            value={newP.cost ?? 5}
            onChange={e => setNewP(p => ({ ...p, cost: parseInt(e.target.value) || 0 }))}
          />
          <input
            className="col-span-2 border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder="Descripción (opcional)"
            aria-label="Descripción del castigo (opcional)"
            value={newP.description ?? ''}
            onChange={e => setNewP(p => ({ ...p, description: e.target.value }))}
          />
        </div>
        <button
          type="button"
          onClick={handleCreate}
          disabled={createMutation.isPending}
          className="w-full bg-red-500 hover:bg-red-600 text-white rounded-xl py-2 text-sm font-semibold transition-all disabled:opacity-50"
        >
          {createMutation.isPending ? '...' : '+ Crear castigo'}
        </button>
      </div>

      {/* List */}
      {punishments.map(p => (
        <div key={p.id} className="flex items-center gap-3 bg-white border border-gray-100 rounded-2xl p-4 shadow-sm">
          <span className="text-2xl" aria-hidden="true">{p.emoji}</span>
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-gray-800 text-sm">{p.name}</div>
            <div className="text-red-600 text-xs font-medium">-{p.cost} 🪙</div>
            {p.description && <div className="text-gray-400 text-xs truncate">{p.description}</div>}
          </div>
          <button
            type="button"
            onClick={() => deleteMutation.mutate(p.id)}
            disabled={deleteMutation.isPending}
            aria-label={`Eliminar castigo ${p.name}`}
            className="text-gray-400 hover:text-red-500 text-lg transition-colors"
          >
            🗑️
          </button>
        </div>
      ))}
    </div>
  );
}

export default CastigosTab;

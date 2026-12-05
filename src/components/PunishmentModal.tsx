import { useId, useState } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PunishmentRepository } from '../core/services/api.service';
import type { Punishment } from '../models/interfaces';

interface PunishmentModalProps {
  onClose: () => void;
}

export function PunishmentModal({ onClose }: PunishmentModalProps) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<Punishment | null>(null);
  const [appliedMessage, setAppliedMessage] = useState('');
  const uid = useId();
  const dialogRef = useModalA11y<HTMLDivElement>({
    // Mientras hay confirmacion, el dialogo de confirmacion tiene su propia trampa de foco.
    isOpen: !confirming,
    onClose,
  });
  const confirmRef = useModalA11y<HTMLDivElement>({
    isOpen: !!confirming,
    onClose: () => setConfirming(null),
  });

  const { data: punishments = [], isLoading } = useQuery({
    queryKey: ['punishments'],
    queryFn: PunishmentRepository.getAll,
  });

  const applyMutation = useMutation({
    mutationFn: (id: string) => PunishmentRepository.apply(id),
    onSuccess: (data, id) => {
      const p = punishments.find(x => x.id === id);
      setAppliedMessage(`✅ Aplicado: -${p?.cost ?? data.coinsSpent} 🪙`);
      setConfirming(null);
      queryClient.invalidateQueries({ queryKey: ['userStats'] });
      queryClient.invalidateQueries({ queryKey: ['timeline'] });
      setTimeout(() => setAppliedMessage(''), 3000);
    },
  });

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-end sm:items-center justify-center z-modal p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        tabIndex={-1}
        className="bg-white rounded-3xl w-full max-w-sm max-h-[90dvh] flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div>
            <h2 id={`${uid}-title`} className="text-xl font-bold text-gray-800">⚡ Castigos</h2>
            <p className="text-sm text-gray-500">Selecciona el comportamiento</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-11 min-w-11 flex items-center justify-center text-gray-500 hover:text-gray-700 text-2xl leading-none"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        {appliedMessage && (
          <div role="status" className="mx-5 mt-4 bg-green-50 text-green-700 rounded-xl py-2 px-4 text-center text-sm font-medium">
            {appliedMessage}
          </div>
        )}

        {/* Punishment list */}
        <div className="overflow-y-auto flex-1 p-4 space-y-3">
          {isLoading ? (
            <div role="status" className="text-center py-8 text-gray-500">Cargando...</div>
          ) : punishments.length === 0 ? (
            <div className="text-center py-8 text-gray-500">No hay castigos configurados</div>
          ) : (
            punishments.filter(p => p.active !== false).map(punishment => (
              <div key={punishment.id} className="flex items-center gap-3 bg-red-50 rounded-2xl p-4 border border-red-100">
                <span className="text-3xl">{punishment.emoji}</span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-gray-800 text-sm">{punishment.name}</div>
                  {punishment.description && (
                    <div className="text-xs text-gray-500 truncate">{punishment.description}</div>
                  )}
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-red-600 font-bold text-sm">-{punishment.cost} 🪙</div>
                  <button
                    onClick={() => setConfirming(punishment)}
                    className="mt-1 bg-red-500 hover:bg-red-600 text-white text-xs font-bold px-4 min-h-11 rounded-xl transition-all active:scale-95"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Confirmation overlay */}
      {confirming && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-modal-top p-6">
          <div ref={confirmRef} tabIndex={-1} role="alertdialog" aria-modal="true" aria-label={`Confirmar castigo ${confirming.name}`} className="bg-white rounded-3xl p-6 w-full max-w-xs text-center shadow-2xl">
            <div className="text-5xl mb-3">{confirming.emoji}</div>
            <h3 className="text-lg font-bold text-gray-800 mb-1">{confirming.name}</h3>
            <p className="text-gray-500 text-sm mb-4">
              Esto quitará <span className="font-bold text-red-600">{confirming.cost} monedas</span> al niño.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirming(null)}
                className="flex-1 py-3 rounded-2xl border-2 border-gray-200 text-gray-600 font-semibold hover:bg-gray-50 transition-all"
              >
                Cancelar
              </button>
              <button
                onClick={() => applyMutation.mutate(confirming.id)}
                disabled={applyMutation.isPending}
                className="flex-1 py-3 rounded-2xl bg-red-500 text-white font-bold hover:bg-red-600 transition-all active:scale-95 disabled:opacity-50"
              >
                {applyMutation.isPending ? '...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

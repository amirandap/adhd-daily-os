import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { Logger } from '../../utils/logger';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import CreateRewardModal from '../CreateRewardModal';
import { useRewards, useRewardCategories } from '../../hooks/reactQuery';
import { useCreateReward, useUpdateReward, useDeleteReward } from '../../hooks/reactQuery';
import type { Reward } from '../../models/interfaces';
import type { EditFormState } from './types';
import { RewardAdminCard } from './RewardAdminCard';
import { RewardEditForm } from './RewardEditForm';

interface NewReward {
  id: string;
  name: string;
  type: string;
  cost: number;
  emoji: string;
  categoryId: string;
}

export function RewardsAdminSection() {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const { data: rewards = [] } = useRewards();
  const { data: categories = [] } = useRewardCategories();

  const createRewardMutation = useCreateReward();
  const updateRewardMutation = useUpdateReward();
  const deleteRewardMutation = useDeleteReward();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [rewardCategoryFilter, setRewardCategoryFilter] = useState<string>('all');
  const [rewardSearchText, setRewardSearchText] = useState('');
  const [showCreateRewardModal, setShowCreateRewardModal] = useState(false);
  const [editForm, setEditForm] = useState<EditFormState>({});

  // RECOMPENSAS - Handlers
  const startEditReward = (reward: Reward) => {
    setEditingId(reward.id);
    setEditForm({
      name: reward.name,
      type: reward.rewardTypeId,
      cost: reward.cost,
      emoji: reward.emoji,
      categoryId: reward.timeSlotId || 'premios',
      dailyRedeemLimit: reward.dailyRedeemLimit ?? null,
      weeklyRedeemLimit: reward.weeklyRedeemLimit ?? null,
      globalRedeemLimit: reward.globalRedeemLimit ?? null,
      unlockWindows: reward.unlockWindows ?? [],
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm({});
  };

  const saveReward = async (rewardId: string) => {
    try {
      await updateRewardMutation.mutateAsync({ rewardId, updates: editForm });
      setEditingId(null);
      setEditForm({});
    } catch (error) {
      Logger.error('Error saving reward:', error);
    }
  };

  const deleteReward = async (rewardId: string) => {
    const name = rewards.find(r => r.id === rewardId)?.name;
    const ok = await confirm({
      title: name ? `¿Eliminar "${name}"?` : '¿Eliminar esta recompensa?',
      message: 'Se elimina de la tienda de forma permanente. No se puede deshacer.',
      confirmLabel: 'Sí, eliminar recompensa',
      destructive: true,
    });
    if (!ok) return;

    try {
      await deleteRewardMutation.mutateAsync(rewardId);
    } catch (error) {
      Logger.error('Error deleting reward:', error);
    }
  };

  const handleCreateReward = async (reward: NewReward) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await createRewardMutation.mutateAsync(reward as any);
  };

  const getCategoryRewards = (categoryId: string) => {
    return rewards.filter(r => r.timeSlotId === categoryId);
  };

  // Filtrar recompensas por categoría
  const filteredRewards = rewardCategoryFilter === 'all'
    ? rewards
    : rewards.filter(r => r.timeSlotId === rewardCategoryFilter);

  // Aplicar búsqueda de texto a recompensas
  const searchedRewards = rewardSearchText.trim()
    ? filteredRewards.filter(r =>
        r.name.toLowerCase().includes(rewardSearchText.toLowerCase()) ||
        r.rewardTypeId?.toLowerCase().includes(rewardSearchText.toLowerCase())
      )
    : filteredRewards;

  const editingReward = editingId ? rewards.find(r => r.id === editingId) : undefined;
  if (editingReward) {
    return (
      <RewardEditForm
        reward={editingReward}
        categories={categories}
        form={editForm}
        isSaving={updateRewardMutation.isPending}
        onChange={setEditForm}
        onSave={() => saveReward(editingReward.id)}
        onCancel={cancelEdit}
      />
    );
  }

  return (
    <div className="space-y-4">
      {confirmDialog}
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold text-gray-800">🎁 Gestión de Recompensas</h2>
        <button
          type="button"
          onClick={() => setShowCreateRewardModal(true)}
          className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
        >
          <Plus size={20} aria-hidden="true" />
          Nueva Recompensa
        </button>
      </div>

      {/* Barra de búsqueda */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} aria-hidden="true" />
        <input
          type="text"
          value={rewardSearchText}
          onChange={(e) => setRewardSearchText(e.target.value)}
          placeholder="Buscar por nombre o tipo..."
          aria-label="Buscar recompensas por nombre o tipo"
          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
        />
      </div>

      {/* Pills de Filtro */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-2 [scrollbar-width:none]" role="group" aria-label="Filtrar por categoría">
        <button
          type="button"
          aria-pressed={rewardCategoryFilter === 'all'}
          onClick={() => setRewardCategoryFilter('all')}
          className={`shrink-0 whitespace-nowrap px-3 py-2 min-h-11 rounded-full text-sm font-medium transition-colors ${
            rewardCategoryFilter === 'all'
              ? 'bg-indigo-600 text-white'
              : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
          }`}
        >
          ✨ Todas ({rewards.length})
        </button>
        {categories.map((category) => {
          const count = getCategoryRewards(category.id).length;
          return (
            <button
              key={category.id}
              type="button"
              aria-pressed={rewardCategoryFilter === category.id}
              onClick={() => setRewardCategoryFilter(category.id)}
              className={`shrink-0 whitespace-nowrap px-3 py-2 min-h-11 rounded-full text-sm font-medium transition-colors ${
                rewardCategoryFilter === category.id
                  ? 'bg-purple-600 text-white ring-2 ring-offset-2 ring-purple-500'
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
              }`}
            >
              {category.emoji} {category.name} ({count})
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {searchedRewards.map((reward) => (
          <RewardAdminCard
            key={reward.id}
            reward={reward}
            onEdit={() => startEditReward(reward)}
            onDelete={() => deleteReward(reward.id)}
          />
        ))}
      </div>

      {searchedRewards.length === 0 && rewards.length > 0 && (
        <div className="text-center py-12 bg-white rounded-lg border-2 border-dashed border-gray-300">
          <div className="text-4xl mb-2" aria-hidden="true">🔍</div>
          <p className="text-gray-600">
            {rewardSearchText
              ? 'No se encontraron recompensas con ese criterio de búsqueda'
              : 'No hay recompensas en esta categoría'
            }
          </p>
          <button
            type="button"
            onClick={() => {
              setRewardCategoryFilter('all');
              setRewardSearchText('');
            }}
            className="mt-4 text-indigo-600 hover:text-indigo-700 font-medium"
          >
            Limpiar filtros
          </button>
        </div>
      )}

      {rewards.length === 0 && (
        <div className="text-center py-12 bg-white rounded-lg border-2 border-dashed border-gray-300">
          <div className="text-4xl mb-2" aria-hidden="true">🎁</div>
          <p className="text-gray-600">No hay recompensas configuradas</p>
          <button
            type="button"
            onClick={() => setShowCreateRewardModal(true)}
            className="mt-4 bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 transition-colors"
          >
            Crear primera recompensa
          </button>
        </div>
      )}

      <CreateRewardModal
        isOpen={showCreateRewardModal}
        onClose={() => setShowCreateRewardModal(false)}
        onSave={handleCreateReward}
        categories={categories}
      />
    </div>
  );
}

export default RewardsAdminSection;

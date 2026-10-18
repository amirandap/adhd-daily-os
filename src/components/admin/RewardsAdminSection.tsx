import { useState } from 'react';
import { Plus, Edit2, Trash2, Save, X, Search } from 'lucide-react';
import { Logger } from '../../utils/logger';
import CreateRewardModal from '../CreateRewardModal';
import { IconDisplay } from '../IconDisplay';
import { RewardPrerequisiteEditor } from './RewardPrerequisiteEditor';
import { useRewards, useRewardCategories } from '../../hooks/reactQuery';
import { useCreateReward, useUpdateReward, useDeleteReward } from '../../hooks/reactQuery';
import type { Reward } from '../../models/interfaces';
import type { EditFormState } from './types';
import { RewardWindowsEditor } from './RewardWindowsEditor';
import { summarizeWindow } from './summarizeWindow';

interface NewReward {
  id: string;
  name: string;
  type: string;
  cost: number;
  emoji: string;
  categoryId: string;
}

export function RewardsAdminSection() {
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
    if (!confirm('¿Eliminar esta recompensa permanentemente?')) return;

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

  return (
    <div className="space-y-4">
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
      <div className="flex gap-2 flex-wrap mb-4" role="group" aria-label="Filtrar por categoría">
        <button
          type="button"
          aria-pressed={rewardCategoryFilter === 'all'}
          onClick={() => setRewardCategoryFilter('all')}
          className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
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
              className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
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

      {searchedRewards.map((reward) => (
        <div
          key={reward.id}
          className={`bg-white rounded-lg border-2 p-4 transition-all ${
            editingId === reward.id ? 'border-indigo-400 shadow-lg' : 'border-gray-200 hover:border-gray-300'
          }`}
        >
          {editingId === reward.id ? (
            // EDIT MODE
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reward-edit-emoji" className="block text-sm font-medium text-gray-700 mb-1">Ícono (emoji o ruta SVG)</label>
                  <div className="flex items-center gap-2">
                    <input
                      id="reward-edit-emoji"
                      type="text"
                      value={editForm.emoji ?? ''}
                      onChange={(e) => setEditForm({ ...editForm, emoji: e.target.value })}
                      className="min-w-0 flex-1 border border-gray-300 rounded px-3 py-2 text-sm"
                      maxLength={255}
                      placeholder="🎁 o /icons/youtube.svg"
                    />
                    <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-purple-50 border border-purple-200" aria-hidden="true">
                      <IconDisplay icon={editForm.emoji || '🎁'} size={36} entityType="reward" />
                    </div>
                  </div>
                </div>
                <div>
                  <label htmlFor="reward-edit-cost" className="block text-sm font-medium text-gray-700 mb-1">Costo 🪙</label>
                  <input
                    id="reward-edit-cost"
                    type="number"
                    value={editForm.cost}
                    onChange={(e) => setEditForm({ ...editForm, cost: parseInt(e.target.value) })}
                    className="w-full border border-gray-300 rounded px-3 py-2"
                    min={1}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reward-edit-name" className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                <input
                  id="reward-edit-name"
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full border border-gray-300 rounded px-3 py-2"
                />
              </div>

              <div>
                <label htmlFor="reward-edit-category" className="block text-sm font-medium text-gray-700 mb-1">Categoría</label>
                <select
                  id="reward-edit-category"
                  value={editForm.categoryId || 'premios'}
                  onChange={(e) => setEditForm({
                    ...editForm,
                    categoryId: e.target.value
                  })}
                  className="w-full border border-gray-300 rounded px-3 py-2"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.emoji} {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Límites de canje */}
              <div className="border border-orange-200 rounded-lg p-3 bg-orange-50">
                <p className="text-xs font-semibold text-orange-700 mb-2">🔒 Límites de canje (vacío = sin límite)</p>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="reward-edit-daily-limit" className="block text-xs text-gray-600 mb-1">Por día</label>
                    <input
                      id="reward-edit-daily-limit"
                      type="number"
                      value={editForm.dailyRedeemLimit ?? ''}
                      onChange={(e) => setEditForm({ ...editForm, dailyRedeemLimit: e.target.value === '' ? null : parseInt(e.target.value) })}
                      className="w-full border border-gray-300 rounded px-2 py-1 text-sm"
                      min={1}
                      placeholder="∞"
                    />
                  </div>
                  <div>
                    <label htmlFor="reward-edit-weekly-limit" className="block text-xs text-gray-600 mb-1">Por semana</label>
                    <input
                      id="reward-edit-weekly-limit"
                      type="number"
                      value={editForm.weeklyRedeemLimit ?? ''}
                      onChange={(e) => setEditForm({ ...editForm, weeklyRedeemLimit: e.target.value === '' ? null : parseInt(e.target.value) })}
                      className="w-full border border-gray-300 rounded px-2 py-1 text-sm"
                      min={1}
                      placeholder="∞"
                    />
                  </div>
                  <div>
                    <label htmlFor="reward-edit-global-limit" className="block text-xs text-gray-600 mb-1">Global</label>
                    <input
                      id="reward-edit-global-limit"
                      type="number"
                      value={editForm.globalRedeemLimit ?? ''}
                      onChange={(e) => setEditForm({ ...editForm, globalRedeemLimit: e.target.value === '' ? null : parseInt(e.target.value) })}
                      className="w-full border border-gray-300 rounded px-2 py-1 text-sm"
                      min={1}
                      placeholder="∞"
                    />
                  </div>
                </div>
              </div>

              <RewardPrerequisiteEditor rewardId={reward.id} />
              <RewardWindowsEditor
                windows={editForm.unlockWindows ?? []}
                onChange={(unlockWindows) => setEditForm({ ...editForm, unlockWindows })}
              />

              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setEditForm({});
                  }}
                  className="px-4 py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 transition-colors flex items-center gap-2"
                >
                  <X size={16} aria-hidden="true" />
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => saveReward(reward.id)}
                  className="px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 transition-colors flex items-center gap-2"
                >
                  <Save size={16} aria-hidden="true" />
                  Guardar
                </button>
              </div>
            </div>
          ) : (
            // VIEW MODE
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-50" aria-hidden="true">
                  <IconDisplay icon={reward.emoji} size={48} entityType="reward" />
                </div>
                <div>
                  <h3 className="font-semibold text-lg text-gray-800">{reward.name}</h3>
                  <p className="text-sm text-gray-600 mb-2">{reward.rewardTypeId}</p>
                  <div className="flex gap-2 flex-wrap">
                    <span className="px-3 py-1 bg-purple-100 text-purple-800 rounded-full text-xs font-medium">
                      {reward.cost} 🪙
                    </span>
                    {reward.timeSlotId && (
                      <span className="px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium">
                        {reward.timeSlotId}
                      </span>
                    )}
                    {reward.dailyRedeemLimit != null && (
                      <span className="px-3 py-1 bg-orange-100 text-orange-700 rounded-full text-xs font-medium" title="Límite diario">
                        🔒 {reward.dailyRedeemLimit}×/día
                      </span>
                    )}
                    {reward.weeklyRedeemLimit != null && (
                      <span className="px-3 py-1 bg-yellow-100 text-yellow-700 rounded-full text-xs font-medium" title="Límite semanal">
                        📅 {reward.weeklyRedeemLimit}×/sem
                      </span>
                    )}
                    {reward.globalRedeemLimit != null && (
                      <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-xs font-medium" title="Límite global">
                        ⛔ {reward.globalRedeemLimit}×total
                      </span>
                    )}
                    {reward.unlockWindows?.map((w, i) => (
                      <span key={i} className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-medium" title="Ventana de desbloqueo">
                        🕒 {summarizeWindow(w)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => startEditReward(reward)}
                  className="p-2 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                  title="Editar"
                  aria-label={`Editar recompensa ${reward.name}`}
                >
                  <Edit2 size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteReward(reward.id)}
                  className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                  title="Eliminar"
                  aria-label={`Eliminar recompensa ${reward.name}`}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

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

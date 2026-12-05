import { useState } from 'react';
import { Pencil, Plus, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import CreateCategoryModal from '../CreateCategoryModal';
import { IconDisplay } from '../IconDisplay';
import { ApiService } from '../../core/services/api.service';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../config/queryClient';
import { useRewards, useRewardCategories, useCreateRewardCategory } from '../../hooks/reactQuery';
import { IncentiveCategoriesSection } from './IncentiveCategoriesSection';
import { CategoryRenameForm } from './CategoryRenameForm';
import { useRoutine } from '../../hooks/queries/useRoutine';

interface NewCategory {
  id: string;
  name: string;
  emoji: string;
  orderIndex: number;
  startHour: string | null;
  endHour: string | null;
}

export function CategoriesAdminSection() {
  const { data: rewards = [] } = useRewards();
  const { data: categories = [] } = useRewardCategories();
  const queryClient = useQueryClient();
  const { data: routine } = useRoutine();
  const createCategoryMutation = useCreateRewardCategory();
  // Confirmación y errores dentro de la propia tarjeta (el confirm() del navegador se puede bloquear y el error arriba de la lista no se ve)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({});

  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [showCreateCategoryModal, setShowCreateCategoryModal] = useState(false);

  // CATEGORÍAS - Handlers
  const toggleCategory = (categoryId: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(categoryId)) {
      newExpanded.delete(categoryId);
    } else {
      newExpanded.add(categoryId);
    }
    setExpandedCategories(newExpanded);
  };

  const getCategoryRewards = (categoryId: string) => {
    return rewards.filter(r => r.timeSlotId === categoryId);
  };

  const renameCategory = async (categoryId: string, name: string, emoji: string) => {
    await ApiService.Categories.update(categoryId, { name, emoji });
    await queryClient.invalidateQueries({ queryKey: queryKeys.rewardCategories });
    setRenamingId(null);
  };

  const requestDelete = (categoryId: string, name: string) => {
    const count = getCategoryRewards(categoryId).length;
    if (count > 0) {
      setDeleteErrors(current => ({ ...current, [categoryId]: `"${name}" todavía tiene ${count} recompensa${count !== 1 ? 's' : ''}: muévelas a otra categoría antes de eliminarla.` }));
      return;
    }
    const usedBy = (routine?.schedule?.blocks ?? []).filter(block => block.kind === 'shop' && block.categoryIds?.includes(categoryId));
    if (usedBy.length > 0) {
      setDeleteErrors(current => ({ ...current, [categoryId]: `"${name}" la usa ${usedBy.length === 1 ? 'el momento de tienda' : 'los momentos de tienda'} ${usedBy.map(block => `«${block.title}»`).join(', ')} del Horario: cámbialo antes de eliminarla.` }));
      return;
    }
    setDeleteErrors(current => ({ ...current, [categoryId]: '' }));
    setPendingDeleteId(categoryId);
  };

  const confirmDelete = async (categoryId: string) => {
    setPendingDeleteId(null);
    try {
      await ApiService.Categories.delete(categoryId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.rewardCategories });
    } catch (error) {
      setDeleteErrors(current => ({ ...current, [categoryId]: error instanceof Error ? error.message : 'No se pudo eliminar la categoría.' }));
    }
  };

  const handleCreateCategory = async (category: NewCategory) => {
    await createCategoryMutation.mutateAsync(category);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold text-gray-800">🏷️ Categorías de Recompensas</h2>
        <button
          type="button"
          onClick={() => setShowCreateCategoryModal(true)}
          className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
        >
          <Plus size={20} aria-hidden="true" />
          Nueva Categoría
        </button>
      </div>

      {categories.map((category) => {
        const categoryRewards = getCategoryRewards(category.id);
        const isExpanded = expandedCategories.has(category.id);

        return (
          <div
            key={category.id}
            className="bg-white rounded-lg border-2 border-gray-200 overflow-hidden"
          >
            <div
              className="p-4 cursor-pointer hover:bg-gray-50 transition-colors"
              role="button"
              tabIndex={0}
              aria-expanded={isExpanded}
              aria-label={`${category.name}, ${categoryRewards.length} recompensas`}
              onClick={() => toggleCategory(category.id)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                if (e.target !== e.currentTarget) return;
                e.preventDefault();
                toggleCategory(category.id);
              }}
            >
              <div className="flex items-center justify-between">
                {renamingId === category.id ? (
                  <CategoryRenameForm name={category.name} emoji={category.emoji} onSave={(name, emoji) => renameCategory(category.id, name, emoji)} onCancel={() => setRenamingId(null)} />
                ) : (
                <div className="flex items-center gap-4">
                  <div className="text-3xl" aria-hidden="true">{category.emoji}</div>
                  <div>
                    <h3 className="font-semibold text-lg text-gray-800">{category.name}</h3>
                    <p className="text-sm text-gray-600">
                      {categoryRewards.length} recompensa{categoryRewards.length !== 1 ? 's' : ''}
                    </p>
                  </div>
                </div>
                )}
                <div className="flex items-center gap-3">
                  {renamingId !== category.id && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setRenamingId(category.id); }}
                      className="flex min-h-11 min-w-11 items-center justify-center text-gray-600 hover:bg-gray-100 rounded transition-colors"
                      title="Renombrar categoría"
                      aria-label={`Renombrar categoría ${category.name}`}
                    >
                      <Pencil size={18} aria-hidden="true" />
                    </button>
                  )}
                  {category.id !== 'premios' && (pendingDeleteId === category.id ? (
                    <span className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => void confirmDelete(category.id)} className="rounded min-h-11 bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700">
                        Eliminar
                      </button>
                      <button type="button" onClick={() => setPendingDeleteId(null)} className="rounded min-h-11 border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                        Cancelar
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        requestDelete(category.id, category.name);
                      }}
                      className="flex min-h-11 min-w-11 items-center justify-center text-red-600 hover:bg-red-50 rounded transition-colors"
                      title="Eliminar categoría"
                      aria-label={`Eliminar categoría ${category.name}`}
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  ))}
                  {isExpanded ? <ChevronDown size={20} aria-hidden="true" /> : <ChevronRight size={20} aria-hidden="true" />}
                </div>
              </div>
            </div>

            {deleteErrors[category.id] && (
              <p role="alert" className="border-t border-red-100 bg-red-50 px-4 py-2 text-sm text-red-700">{deleteErrors[category.id]}</p>
            )}

            {isExpanded && categoryRewards.length > 0 && (
              <div className="border-t border-gray-200 bg-gray-50 p-4">
                <div className="space-y-2">
                  {categoryRewards.map((reward) => (
                    <div
                      key={reward.id}
                      className="flex items-center justify-between bg-white p-3 rounded border border-gray-200"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center" aria-hidden="true"><IconDisplay icon={reward.emoji} size={32} entityType="reward" /></span>
                        <div>
                          <div className="font-medium text-gray-800">{reward.name}</div>
                          <div className="text-sm text-gray-600">{reward.rewardTypeId}</div>
                        </div>
                      </div>
                      <span className="px-3 py-1 bg-purple-100 text-purple-800 rounded-full text-sm font-medium">
                        {reward.cost} 🪙
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {categories.length === 0 && (
        <div className="text-center py-12 bg-white rounded-lg border-2 border-dashed border-gray-300">
          <div className="text-4xl mb-2" aria-hidden="true">🏷️</div>
          <p className="text-gray-600">No hay categorías configuradas</p>
          <button
            type="button"
            onClick={() => setShowCreateCategoryModal(true)}
            className="mt-4 bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 transition-colors"
          >
            Crear primera categoría
          </button>
        </div>
      )}

      <div className="pt-6">
        <IncentiveCategoriesSection />
      </div>

      <CreateCategoryModal
        isOpen={showCreateCategoryModal}
        onClose={() => setShowCreateCategoryModal(false)}
        onSave={handleCreateCategory}
      />
    </div>
  );
}

export default CategoriesAdminSection;

import { useState } from 'react';
import { Plus, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import CreateCategoryModal from '../CreateCategoryModal';
import { ApiService } from '../../core/services/api.service';
import { useRewards, useRewardCategories } from '../../hooks/reactQuery';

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

  const handleCreateCategory = async (category: NewCategory) => {
    await ApiService.RewardCategories.create(category);
    // TODO: Add useCreateRewardCategory mutation when needed
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold text-gray-800">🏷️ Categorías de Recompensas</h2>
        <button
          onClick={() => setShowCreateCategoryModal(true)}
          className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
        >
          <Plus size={20} />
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
              onClick={() => toggleCategory(category.id)}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="text-3xl">{category.emoji}</div>
                  <div>
                    <h3 className="font-semibold text-lg text-gray-800">{category.name}</h3>
                    <p className="text-sm text-gray-600">
                      {categoryRewards.length} recompensa{categoryRewards.length !== 1 ? 's' : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {category.id !== 'premios' && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        // TODO: Delete category
                      }}
                      className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                      title="Eliminar categoría"
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                  {isExpanded ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
                </div>
              </div>
            </div>

            {isExpanded && categoryRewards.length > 0 && (
              <div className="border-t border-gray-200 bg-gray-50 p-4">
                <div className="space-y-2">
                  {categoryRewards.map((reward) => (
                    <div
                      key={reward.id}
                      className="flex items-center justify-between bg-white p-3 rounded border border-gray-200"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-2xl">{reward.emoji}</span>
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
          <div className="text-4xl mb-2">🏷️</div>
          <p className="text-gray-600">No hay categorías configuradas</p>
          <button
            onClick={() => setShowCreateCategoryModal(true)}
            className="mt-4 bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 transition-colors"
          >
            Crear primera categoría
          </button>
        </div>
      )}

      <CreateCategoryModal
        isOpen={showCreateCategoryModal}
        onClose={() => setShowCreateCategoryModal(false)}
        onSave={handleCreateCategory}
      />
    </div>
  );
}

export default CategoriesAdminSection;

import React, { useId, useState } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';
import { X, Save } from 'lucide-react';
import { IconDisplay } from './IconDisplay';

interface RewardCategory {
  id: string;
  name: string;
  emoji: string;
}

interface CreateRewardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (reward: NewReward) => Promise<void>;
  categories: RewardCategory[];
}

interface NewReward {
  id: string;
  name: string;
  type: string;
  cost: number;
  emoji: string;
  categoryId: string;
}

const CreateRewardModal: React.FC<CreateRewardModalProps> = ({ isOpen, onClose, onSave, categories }) => {
  const [formData, setFormData] = useState<NewReward>({
    id: '',
    name: '',
    type: '',
    cost: 25,
    emoji: '🎁',
    categoryId: 'premios'
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = useId();
  const titleId = `${uid}-title`;
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen, onClose: saving ? undefined : onClose });

  const generateId = () => {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 7);
    return `reward-${timestamp}-${random}`;
  };

  const handleSave = async () => {
    // Validaciones
    if (!formData.name.trim()) {
      setError('El nombre es obligatorio');
      return;
    }
    if (!formData.type.trim()) {
      setError('El tipo es obligatorio');
      return;
    }
    if (!formData.emoji.trim()) {
      setError('El emoji es obligatorio');
      return;
    }
    if (formData.cost < 1) {
      setError('El costo debe ser mayor a 0');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const rewardToSave = {
        ...formData,
        id: generateId()
      };
      await onSave(rewardToSave);
      // Reset form
      setFormData({
        id: '',
        name: '',
        type: '',
        cost: 25,
        emoji: '🎁',
        categoryId: 'premios'
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear la recompensa');
    } finally {
      setSaving(false);
    }
  };

  // Sugerencias de costo por categoría
  const getCostSuggestion = (categoryId: string): string => {
    const suggestions: Record<string, string> = {
      'premios': '25-50 🪙 (Básicas)',
      'entretenimiento': '40-75 🪙 (Medias)',
      'experiencias': '75-150 🪙 (Premium)',
      'especial': '100-200 🪙 (Gran Premio)'
    };
    return suggestions[categoryId] || '25-50 🪙';
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90dvh] overflow-y-auto"
      >
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center">
          <h2 id={titleId} className="text-2xl font-bold text-gray-800">🎁 Crear Nueva Recompensa</h2>
          <button
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center hover:bg-gray-100 rounded-full transition-colors"
            disabled={saving}
            aria-label="Cerrar"
          >
            <X size={24} aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {error && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded">
              {error}
            </div>
          )}

          {/* Emoji y Categoría */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${uid}-icon`} className="block text-sm font-medium text-gray-700 mb-2">
                Ícono <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center gap-2 mb-1">
                <input id={`${uid}-icon`}
                  type="text"
                  value={formData.emoji}
                  onChange={(e) => setFormData({ ...formData, emoji: e.target.value })}
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-2xl text-center focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  placeholder="🎁 o /icons/youtube.svg"
                />
                <div className="w-12 h-12 border-2 border-purple-200 rounded-lg flex items-center justify-center bg-purple-50 flex-shrink-0">
                  <IconDisplay icon={formData.emoji || '🎁'} size={36} />
                </div>
              </div>
              <p className="text-xs text-gray-500 mb-1">Emoji o ruta de ícono custom</p>
              <div className="flex flex-wrap gap-1">
                {['/icons/youtube.svg','/icons/playstation.png','📺','/icons/movie-theater.svg','/icons/movie-at-home.svg','/icons/bicicross.svg','/icons/futbol.svg','⚽','🎮','📱','🍦','🏊','🎬','🧱','📚','🎨','👑'].map(ic => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setFormData({ ...formData, emoji: ic })}
                    className={`w-11 h-11 rounded-lg border-2 flex items-center justify-center hover:border-purple-400 transition-colors ${
                      formData.emoji === ic ? 'border-purple-500 bg-purple-50' : 'border-gray-200 bg-white'
                    }`}
                    title={ic}
                    aria-label={`Usar ícono ${ic}`}
                  >
                    <IconDisplay icon={ic} size={22} />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor={`${uid}-cat`} className="block text-sm font-medium text-gray-700 mb-2">
                Categoría <span className="text-red-500">*</span>
              </label>
              <select id={`${uid}-cat`}
                value={formData.categoryId}
                onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.emoji} {cat.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-500 mt-1">
                Sugerencia: {getCostSuggestion(formData.categoryId)}
              </p>
            </div>
          </div>

          {/* Nombre */}
          <div>
            <label htmlFor={`${uid}-name`} className="block text-sm font-medium text-gray-700 mb-2">
              Nombre de la Recompensa <span className="text-red-500">*</span>
            </label>
            <input id={`${uid}-name`}
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              placeholder="Ej: Ver televisión 15 minutos"
            />
          </div>

          {/* Tipo/Descripción */}
          <div>
            <label htmlFor={`${uid}-type`} className="block text-sm font-medium text-gray-700 mb-2">
              Tipo/Descripción <span className="text-red-500">*</span>
            </label>
            <input id={`${uid}-type`}
              type="text"
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              placeholder="Ej: Entretenimiento, Actividad física, Snack favorito"
            />
            <p className="text-xs text-gray-500 mt-1">Describe brevemente el tipo de recompensa</p>
          </div>

          {/* Costo */}
          <div>
            <label htmlFor={`${uid}-cost`} className="block text-sm font-medium text-gray-700 mb-2">
              Costo en Monedas 🪙 <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-4">
              <input
                id={`${uid}-cost`}
                aria-label="Costo (control deslizante)"
                type="range"
                min="1"
                max="200"
                step="5"
                value={formData.cost}
                onChange={(e) => setFormData({ ...formData, cost: parseInt(e.target.value) })}
                className="flex-1"
              />
              <input
                aria-label="Costo (número)"
                type="number"
                min="1"
                max="500"
                value={formData.cost}
                onChange={(e) => setFormData({ ...formData, cost: parseInt(e.target.value) })}
                className="w-24 border border-gray-300 rounded-lg px-3 py-2 text-center focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              />
            </div>
            <div className="flex justify-between text-xs text-gray-500 mt-1">
              <span>🟢 Básicas (1-50)</span>
              <span>🟡 Medias (51-100)</span>
              <span>🔴 Premium (101-200)</span>
            </div>
          </div>

          {/* Preview */}
          <div className="bg-purple-50 border-2 border-purple-200 rounded-lg p-4">
            <p className="text-sm font-medium text-purple-900 mb-2">Vista Previa:</p>
            <div className="bg-white rounded-lg p-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <IconDisplay icon={formData.emoji || '🎁'} size={36} />
                <div>
                  <div className="font-medium text-gray-800">{formData.name || 'Nombre de la recompensa'}</div>
                  <div className="text-sm text-gray-600">{formData.type || 'Tipo de recompensa'}</div>
                </div>
              </div>
              <span className="px-3 py-1 bg-purple-100 text-purple-800 rounded-full text-sm font-medium">
                {formData.cost} 🪙
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-gray-50 border-t border-gray-200 px-6 py-4 flex justify-end gap-3">
          <button
            onClick={onClose}
            disabled={saving}
            className="min-h-11 px-6 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="min-h-11 px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 flex items-center gap-2"
          >
            {saving ? (
              <>
                <div role="status" aria-label="Guardando" className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                Guardando...
              </>
            ) : (
              <>
                <Save size={18} />
                Crear Recompensa
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CreateRewardModal;

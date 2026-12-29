import React, { useId, useState } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';
import { Button, IconButton } from './ui';
import { X, Save } from 'lucide-react';

interface CreateCategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (category: NewCategory) => Promise<void>;
}

interface NewCategory {
  id: string;
  name: string;
  emoji: string;
  orderIndex: number;
  startHour: string | null;
  endHour: string | null;
}

// Emoji picker simple con emojis comunes
const EMOJI_CATEGORIES = {
  'Comida': ['🍎', '🍕', '🍔', '🍟', '🍿', '🍦', '🍰', '🍪', '🧁', '🍩'],
  'Entretenimiento': ['🎮', '🎬', '📺', '🎵', '🎨', '🎭', '🎪', '🎯', '🎲', '🧩'],
  'Deportes': ['⚽', '🏀', '🏈', '⚾', '🎾', '🏐', '🏓', '🏸', '🥊', '🏊'],
  'Actividades': ['🚴', '🎨', '📚', '✏️', '🎸', '🎤', '🎧', '📷', '🎹', '🖌️'],
  'Experiencias': ['🎢', '🎡', '🎠', '🎪', '🎭', '🎟️', '🎫', '🏖️', '🏕️', '🌳'],
  'Premios': ['🏆', '🥇', '🥈', '🥉', '🎖️', '🏅', '⭐', '✨', '🌟', '💎'],
  'Otros': ['🎁', '🎈', '🎉', '🎊', '🪅', '🎀', '💝', '🔔', '🎵', '💫']
};

const CreateCategoryModal: React.FC<CreateCategoryModalProps> = ({ isOpen, onClose, onSave }) => {
  const [formData, setFormData] = useState<NewCategory>({
    id: '',
    name: '',
    emoji: '🏷️',
    orderIndex: 10,
    startHour: null,
    endHour: null
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const uid = useId();
  const titleId = `${uid}-title`;
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen, onClose: saving ? undefined : onClose });

  const generateId = () => {
    const name = formData.name.toLowerCase().trim();
    const sanitized = name.replace(/[^a-z0-9]/g, '-');
    return sanitized;
  };

  const handleSave = async () => {
    // Validaciones
    if (!formData.name.trim()) {
      setError('El nombre es obligatorio');
      return;
    }
    if (!formData.emoji.trim()) {
      setError('El emoji es obligatorio');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const categoryToSave = {
        ...formData,
        id: generateId()
      };
      await onSave(categoryToSave);
      // Reset form
      setFormData({
        id: '',
        name: '',
        emoji: '🏷️',
        orderIndex: 10,
        startHour: null,
        endHour: null
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear la categoría');
    } finally {
      setSaving(false);
    }
  };

  const selectEmoji = (emoji: string) => {
    setFormData({ ...formData, emoji });
    setShowEmojiPicker(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-modal p-4">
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
          <h2 id={titleId} className="text-2xl font-bold text-gray-800">🏷️ Crear Nueva Categoría</h2>
          <IconButton label="Cerrar" onClick={onClose} disabled={saving}>
            <X size={24} aria-hidden="true" />
          </IconButton>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {error && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-sm">
              {error}
            </div>
          )}

          {/* Emoji Picker */}
          <div>
            <label htmlFor={`${uid}-emoji`} className="block text-sm font-medium text-gray-700 mb-2">
              Emoji Representativo <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-4">
              <button
                id={`${uid}-emoji`}
                type="button"
                aria-expanded={showEmojiPicker}
                aria-label="Abrir selector de emoji"
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                className="w-24 h-24 border-2 border-gray-300 rounded-lg flex items-center justify-center text-5xl hover:border-indigo-500 transition-colors"
              >
                {formData.emoji}
              </button>
              <div className="flex-1">
                <p className="text-sm text-gray-600">
                  Click en el emoji para abrir el selector
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  O escribe directamente: 
                  <input
                    aria-label="Emoji (escribir)"
                    type="text"
                    value={formData.emoji}
                    onChange={(e) => setFormData({ ...formData, emoji: e.target.value })}
                    className="ml-2 w-20 border border-gray-300 rounded-sm px-2 py-1 text-center text-2xl"
                    maxLength={2}
                  />
                </p>
              </div>
            </div>

            {/* Emoji Grid */}
            {showEmojiPicker && (
              <div className="mt-4 border-2 border-gray-200 rounded-lg p-4 max-h-96 overflow-y-auto bg-gray-50">
                {Object.entries(EMOJI_CATEGORIES).map(([category, emojis]) => (
                  <div key={category} className="mb-4">
                    <h4 className="text-xs font-semibold text-gray-600 mb-2">{category}</h4>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2">
                      {emojis.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => selectEmoji(emoji)}
                          className="text-3xl min-h-11 hover:bg-white rounded-sm p-1 transition-colors"
                          aria-label={`Elegir emoji ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Nombre */}
          <div>
            <label htmlFor={`${uid}-name`} className="block text-sm font-medium text-gray-700 mb-2">
              Nombre de la Categoría <span className="text-red-500">*</span>
            </label>
            <input id={`${uid}-name`}
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              placeholder="Ej: Entretenimiento, Comidas especiales, Actividades al aire libre"
            />
            <p className="text-xs text-gray-500 mt-1">
              ID generado: <code className="bg-gray-100 px-2 py-1 rounded-sm">{generateId() || '(pendiente)'}</code>
            </p>
          </div>

          {/* Orden */}
          <div>
            <label htmlFor={`${uid}-order`} className="block text-sm font-medium text-gray-700 mb-2">
              Orden de Visualización
            </label>
            <input id={`${uid}-order`}
              type="number"
              min="0"
              max="100"
              value={formData.orderIndex}
              onChange={(e) => setFormData({ ...formData, orderIndex: parseInt(e.target.value) })}
              className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
            <p className="text-xs text-gray-500 mt-1">Menor número aparece primero (0-100)</p>
          </div>

          {/* Horarios (Opcional) */}
          <div className="border-t border-gray-200 pt-4">
            <h3 className="font-medium text-gray-800 mb-3">⏰ Disponibilidad Horaria (Opcional)</h3>
            <p className="text-sm text-gray-600 mb-3">
              Define si las recompensas de esta categoría solo están disponibles en ciertos horarios
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor={`${uid}-start`} className="block text-sm font-medium text-gray-700 mb-2">
                  Hora de Inicio
                </label>
                <input id={`${uid}-start`}
                  type="time"
                  value={formData.startHour || ''}
                  onChange={(e) => setFormData({ ...formData, startHour: e.target.value || null })}
                  className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </div>
              <div>
                <label htmlFor={`${uid}-end`} className="block text-sm font-medium text-gray-700 mb-2">
                  Hora de Fin
                </label>
                <input id={`${uid}-end`}
                  type="time"
                  value={formData.endHour || ''}
                  onChange={(e) => setFormData({ ...formData, endHour: e.target.value || null })}
                  className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </div>
            </div>
          </div>

          {/* Preview */}
          <div className="bg-indigo-50 border-2 border-indigo-200 rounded-lg p-4">
            <p className="text-sm font-medium text-indigo-900 mb-2">Vista Previa:</p>
            <div className="bg-white rounded-lg p-3">
              <div className="flex items-center gap-3">
                <span className="text-3xl">{formData.emoji || '🏷️'}</span>
                <div>
                  <div className="font-medium text-gray-800">{formData.name || 'Nombre de la categoría'}</div>
                  <div className="text-sm text-gray-600">
                    Orden: {formData.orderIndex}
                    {formData.startHour && formData.endHour && (
                      <span className="ml-2">• ⏰ {formData.startHour} - {formData.endHour}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-gray-50 border-t border-gray-200 px-6 py-4 flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            onClick={handleSave}
            loading={saving}
            leftIcon={saving ? undefined : <Save size={18} aria-hidden="true" />}
          >
            {saving ? 'Guardando...' : 'Crear Categoría'}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default CreateCategoryModal;

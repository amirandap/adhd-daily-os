import React, { useId, useState } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';
import { X, Save } from 'lucide-react';
import type { NewTaskForm } from '../models/interfaces';

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (task: NewTaskForm) => Promise<void>;
  taskCategories?: TaskCategory[];
}

interface TaskCategory {
  id: string;
  name: string;
  emoji: string;
  description?: string;
  orderIndex?: number;
}

const CreateTaskModal: React.FC<CreateTaskModalProps> = ({ isOpen, onClose, onSave, taskCategories = [] }) => {
  const [formData, setFormData] = useState<NewTaskForm>({
    id: '',
    name: '',
    description: '',
    skill: 'Rutina',
    coins: 10,
    emoji: '⭐',
    startTime: '',
    endTime: '',
    bonusTime: 0,
    categoryId: 'rutinas'
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = useId();
  const titleId = `${uid}-title`;
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen, onClose: saving ? undefined : onClose });

  const generateId = () => {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 7);
    return `task-${timestamp}-${random}`;
  };

  const handleSave = async () => {
    // Validaciones
    if (!formData.name.trim()) {
      setError('El nombre es obligatorio');
      return;
    }
    if (!formData.description.trim()) {
      setError('La descripción es obligatoria');
      return;
    }
    if (!formData.emoji.trim()) {
      setError('El emoji es obligatorio');
      return;
    }
    if (formData.coins < 1 || formData.coins > 50) {
      setError('Las monedas deben estar entre 1 y 50');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const taskToSave = {
        ...formData,
        id: generateId()
      };
      await onSave(taskToSave);
      // Reset form
      setFormData({
        id: '',
        name: '',
        description: '',
        skill: 'Rutina',
        coins: 10,
        emoji: '⭐',
        startTime: '',
        endTime: '',
        bonusTime: 0,
        categoryId: 'rutinas'
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear la tarea');
    } finally {
      setSaving(false);
    }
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
          <h2 id={titleId} className="text-2xl font-bold text-gray-800">➕ Crear Nueva Tarea</h2>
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

          {/* Emoji, Tipo de Tarea y Habilidad */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor={`${uid}-emoji`} className="block text-sm font-medium text-gray-700 mb-2">
                Emoji <span className="text-red-500">*</span>
              </label>
              <input id={`${uid}-emoji`}
                type="text"
                value={formData.emoji}
                onChange={(e) => setFormData({ ...formData, emoji: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-4 py-3 text-4xl text-center focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                maxLength={2}
                placeholder="😊"
              />
              <p className="text-xs text-gray-500 mt-1">Emoji representativo</p>
            </div>
            <div>
              <label htmlFor={`${uid}-type`} className="block text-sm font-medium text-gray-700 mb-2">
                Tipo de Tarea <span className="text-red-500">*</span>
              </label>
              <select id={`${uid}-type`}
                value={formData.categoryId || 'rutinas'}
                onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              >
                {taskCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.emoji} {cat.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-500 mt-1">Rutina o Incentivo</p>
            </div>
            <div>
              <label htmlFor={`${uid}-skill`} className="block text-sm font-medium text-gray-700 mb-2">
                Habilidad <span className="text-red-500">*</span>
              </label>
              <select id={`${uid}-skill`}
                value={formData.skill}
                onChange={(e) => setFormData({ ...formData, skill: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              >
                <option value="Rutina">💙 Rutina</option>
                <option value="Autonomía">💚 Autonomía</option>
                <option value="Autorregulación">💜 Autorregulación</option>
                <option value="Habilidad social">💛 Habilidad social</option>
                <option value="Responsabilidad">🎯 Responsabilidad</option>
                <option value="Autocuidado">🧼 Autocuidado</option>
                <option value="Comportamiento">😇 Comportamiento</option>
                <option value="Ayuda">🏠 Ayuda</option>
                <option value="Convivencia">🤗 Convivencia</option>
                <option value="Orden">🛏️ Orden</option>
              </select>
              <p className="text-xs text-gray-500 mt-1">Habilidad a desarrollar</p>
            </div>
          </div>

          {/* Nombre */}
          <div>
            <label htmlFor={`${uid}-name`} className="block text-sm font-medium text-gray-700 mb-2">
              Nombre de la Tarea <span className="text-red-500">*</span>
            </label>
            <input id={`${uid}-name`}
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              placeholder="Ej: Lavarse los dientes"
            />
          </div>

          {/* Descripción */}
          <div>
            <label htmlFor={`${uid}-desc`} className="block text-sm font-medium text-gray-700 mb-2">
              Descripción <span className="text-red-500">*</span>
            </label>
            <textarea id={`${uid}-desc`}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              rows={3}
              placeholder="Describe la tarea en detalle..."
            />
          </div>

          {/* Monedas */}
          <div>
            <label htmlFor={`${uid}-coins`} className="block text-sm font-medium text-gray-700 mb-2">
              Monedas 🪙 <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-4">
              <input
                id={`${uid}-coins`}
                aria-label="Monedas (control deslizante)"
                type="range"
                min="1"
                max="50"
                value={formData.coins}
                onChange={(e) => setFormData({ ...formData, coins: parseInt(e.target.value) })}
                className="flex-1"
              />
              <input
                aria-label="Monedas (número)"
                type="number"
                min="1"
                max="50"
                value={formData.coins}
                onChange={(e) => setFormData({ ...formData, coins: parseInt(e.target.value) })}
                className="w-20 border border-gray-300 rounded-lg px-3 py-2 text-center focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              />
            </div>
            <div className="flex justify-between text-xs text-gray-500 mt-1">
              <span>Fácil (1-10)</span>
              <span>Media (11-25)</span>
              <span>Difícil (26-50)</span>
            </div>
          </div>

          {/* Horarios */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${uid}-start`} className="block text-sm font-medium text-gray-700 mb-2">
                Hora de Inicio
              </label>
              <input id={`${uid}-start`}
                type="time"
                value={formData.startTime}
                onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              />
              <p className="text-xs text-gray-500 mt-1">Opcional: cuándo está disponible</p>
            </div>
            <div>
              <label htmlFor={`${uid}-end`} className="block text-sm font-medium text-gray-700 mb-2">
                Hora de Fin
              </label>
              <input id={`${uid}-end`}
                type="time"
                value={formData.endTime}
                onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              />
              <p className="text-xs text-gray-500 mt-1">Opcional: cuándo expira</p>
            </div>
          </div>

          {/* Tiempo Bonus */}
          <div>
            <label htmlFor={`${uid}-bonus`} className="block text-sm font-medium text-gray-700 mb-2">
              Tiempo Extra (minutos)
            </label>
            <input id={`${uid}-bonus`}
              type="number"
              min="0"
              max="120"
              value={formData.bonusTime}
              onChange={(e) => setFormData({ ...formData, bonusTime: parseInt(e.target.value) })}
              className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              placeholder="0"
            />
            <p className="text-xs text-gray-500 mt-1">Minutos adicionales después del horario</p>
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
                Crear Tarea
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CreateTaskModal;

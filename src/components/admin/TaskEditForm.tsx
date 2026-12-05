import { useEffect } from 'react';
import { ChevronRight, Pencil, Save, X } from 'lucide-react';
import { IconDisplay } from '../IconDisplay';
import type { Task, Category } from '../../models/interfaces';
import type { EditFormState } from './types';
import { useIncentiveCategories } from '../../hooks/reactQuery';

interface TaskEditFormProps {
  task: Task;
  categories: Category[];
  form: EditFormState;
  isSaving: boolean;
  onChange: (form: EditFormState) => void;
  onSave: () => void;
  onCancel: () => void;
}

const SKILLS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'Rutina', label: '💙 Rutina' },
  { value: 'Autonomía', label: '💚 Autonomía' },
  { value: 'Autorregulación', label: '💜 Autorregulación' },
  { value: 'Habilidad social', label: '💛 Habilidad social' },
  { value: 'Responsabilidad', label: '🎯 Responsabilidad' },
  { value: 'Autocuidado', label: '🧼 Autocuidado' },
  { value: 'Comportamiento', label: '😇 Comportamiento' },
  { value: 'Ayuda', label: '🏠 Ayuda' },
  { value: 'Convivencia', label: '🤗 Convivencia' },
  { value: 'Orden', label: '🛏️ Orden' },
];

const MIN_COINS = 1;
const MAX_COINS = 50;

const INPUT_CLASS =
  'w-full min-h-11 rounded-lg border border-gray-300 px-3 py-2 text-base focus:border-transparent focus:outline-none focus:ring-2 focus:ring-indigo-500';

/** Pantalla de edición de una tarea: breadcrumbs, vista previa en vivo y barra de acciones fija. */
export function TaskEditForm({ task, categories, form, isSaving, onChange, onSave, onCancel }: TaskEditFormProps) {
  const { data: incentiveCategories = [] } = useIncentiveCategories();
  const coinsAreValid = typeof form.coins === 'number' && Number.isInteger(form.coins)
    && form.coins >= MIN_COINS && form.coins <= MAX_COINS;
  const timesAreValid = !form.startTime || !form.endTime || form.endTime > form.startTime;
  const canSave = !!form.name?.trim() && !!form.description?.trim() && !!form.emoji?.trim()
    && coinsAreValid && timesAreValid && !isSaving;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div className="space-y-4 pb-24">
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-gray-600">
          <li>
            <button
              type="button"
              onClick={onCancel}
              className="min-h-11 rounded px-1 font-medium text-indigo-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              Tareas
            </button>
          </li>
          <ChevronRight size={14} aria-hidden="true" className="text-gray-400" />
          <li className="max-w-[10rem] truncate sm:max-w-xs">{task.name}</li>
          <ChevronRight size={14} aria-hidden="true" className="text-gray-400" />
          <li aria-current="page" className="font-semibold text-gray-800">Editar</li>
        </ol>
      </nav>

      <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4" aria-label="Datos de la tarea">
        <div className="flex items-end gap-3">
          <div className="group relative shrink-0">
            <div
              className="flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-blue-700 bg-gradient-to-br from-blue-400 to-blue-600 shadow-sm"
              aria-hidden="true"
            >
              <IconDisplay icon={form.emoji ?? task.emoji} size={40} entityType="task" />
            </div>
            <input
              type="text"
              value={form.emoji ?? ''}
              onChange={(e) => onChange({ ...form, emoji: e.target.value })}
              aria-label="Emoji de la tarea"
              title="Cambiar emoji"
              maxLength={2}
              className="absolute inset-0 h-full w-full cursor-pointer rounded-2xl bg-white/90 text-center text-4xl opacity-0
                transition-opacity duration-150 focus:cursor-text focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-indigo-500
                [@media(hover:hover)]:group-hover:opacity-100"
            />
            <Pencil size={12} aria-hidden="true" className="pointer-events-none absolute -right-1 -top-1 rounded-full bg-indigo-600 p-1 text-white box-content" />
          </div>
          <div className="min-w-0 flex-1">
            <label htmlFor="task-edit-name" className="mb-1 block text-sm font-medium text-gray-700">Nombre</label>
            <input
              id="task-edit-name"
              type="text"
              value={form.name ?? ''}
              onChange={(e) => onChange({ ...form, name: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
        </div>
        <div>
          <label htmlFor="task-edit-description" className="mb-1 block text-sm font-medium text-gray-700">Descripción</label>
          <textarea
            id="task-edit-description"
            value={form.description ?? ''}
            onChange={(e) => onChange({ ...form, description: e.target.value })}
            className={INPUT_CLASS}
            rows={2}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="task-edit-type" className="mb-1 block text-sm font-medium text-gray-700">Tipo de tarea</label>
            <select
              id="task-edit-type"
              value={form.categoryId || 'rutinas'}
              onChange={(e) => onChange({ ...form, categoryId: e.target.value })}
              className={INPUT_CLASS}
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.emoji} {cat.name}</option>
              ))}
            </select>
          </div>
          {form.categoryId === 'incentivos' && (
            <div>
              <label htmlFor="task-edit-slot" className="mb-1 block text-sm font-medium text-gray-700">Categoría de incentivo</label>
              <select
                id="task-edit-slot"
                value={form.incentiveSlotId ?? ''}
                onChange={(e) => onChange({ ...form, incentiveSlotId: e.target.value || null })}
                className={INPUT_CLASS}
              >
                <option value="">Sin categoría (tarea suelta)</option>
                {incentiveCategories.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.emoji} {cat.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="task-edit-skill" className="mb-1 block text-sm font-medium text-gray-700">Habilidad</label>
            <select
              id="task-edit-skill"
              value={form.skill ?? ''}
              onChange={(e) => onChange({ ...form, skill: e.target.value })}
              className={INPUT_CLASS}
            >
              {SKILLS.map(skill => <option key={skill.value} value={skill.value}>{skill.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="task-edit-coins" className="mb-1 block text-sm font-medium text-gray-700">Monedas 🪙</label>
            <input
              id="task-edit-coins"
              type="number"
              inputMode="numeric"
              value={Number.isFinite(form.coins) ? form.coins : ''}
              onChange={(e) => onChange({ ...form, coins: e.target.value === '' ? undefined : parseInt(e.target.value, 10) })}
              className={INPUT_CLASS}
              min={MIN_COINS}
              max={MAX_COINS}
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-blue-200 bg-blue-50 p-4" aria-labelledby="task-edit-window">
        <h3 id="task-edit-window" className="mb-2 text-sm font-semibold text-blue-700">
          Ventana horaria <span className="font-normal">(cuándo aparece y hasta cuándo se puede hacer)</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="task-edit-start" className="mb-1 block text-xs text-gray-600">Hora de inicio</label>
            <input
              id="task-edit-start"
              type="time"
              value={form.startTime ?? ''}
              onChange={(e) => onChange({ ...form, startTime: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="task-edit-end" className="mb-1 block text-xs text-gray-600">Hora final</label>
            <input
              id="task-edit-end"
              type="time"
              value={form.endTime ?? ''}
              onChange={(e) => onChange({ ...form, endTime: e.target.value })}
              aria-invalid={!timesAreValid}
              className={INPUT_CLASS}
            />
          </div>
        </div>
        {!timesAreValid && (
          <p role="alert" className="mt-2 text-sm font-medium text-red-600">La hora final debe ser después de la de inicio.</p>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-7xl justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-gray-200 px-4 py-2 text-gray-700 transition-colors duration-150 hover:bg-gray-300 active:scale-[0.97]"
          >
            <X size={16} aria-hidden="true" />
            Cancelar
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={!canSave}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-white transition-colors duration-150 hover:bg-indigo-700 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save size={16} aria-hidden="true" />
            {isSaving ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}

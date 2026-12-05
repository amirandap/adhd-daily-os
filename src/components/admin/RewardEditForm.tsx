import { useEffect } from 'react';
import { ChevronRight, Pencil, Save, X } from 'lucide-react';
import { IconDisplay } from '../IconDisplay';
import { getRewardColors } from '../rewardColors';
import { RewardPrerequisiteEditor } from './RewardPrerequisiteEditor';
import { RewardWindowsEditor } from './RewardWindowsEditor';
import type { Reward, RewardCategory } from '../../models/interfaces';
import type { EditFormState } from './types';

interface RewardEditFormProps {
  reward: Reward;
  categories: RewardCategory[];
  form: EditFormState;
  isSaving: boolean;
  onChange: (form: EditFormState) => void;
  onSave: () => void;
  onCancel: () => void;
}

type LimitKey = 'dailyRedeemLimit' | 'weeklyRedeemLimit' | 'globalRedeemLimit';

const LIMIT_FIELDS: ReadonlyArray<{ key: LimitKey; label: string }> = [
  { key: 'dailyRedeemLimit', label: 'Por día' },
  { key: 'weeklyRedeemLimit', label: 'Por semana' },
  { key: 'globalRedeemLimit', label: 'Global' },
];

const INPUT_CLASS =
  'w-full min-h-11 rounded-lg border border-gray-300 px-3 py-2 text-base focus:border-transparent focus:outline-none focus:ring-2 focus:ring-indigo-500';

/** Pantalla de edición de un premio: breadcrumbs, vista previa en vivo, secciones y barra de acciones fija. */
export function RewardEditForm({ reward, categories, form, isSaving, onChange, onSave, onCancel }: RewardEditFormProps) {
  const colors = getRewardColors(form.type ?? reward.rewardTypeId);
  const costIsValid = typeof form.cost === 'number' && Number.isFinite(form.cost) && form.cost >= 0;
  const canSave = !!form.name?.trim() && costIsValid && !isSaving;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const setLimit = (key: LimitKey, raw: string) =>
    onChange({ ...form, [key]: raw === '' ? null : parseInt(raw, 10) });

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
              Recompensas
            </button>
          </li>
          <ChevronRight size={14} aria-hidden="true" className="text-gray-400" />
          <li className="max-w-[10rem] truncate sm:max-w-xs">{reward.name}</li>
          <ChevronRight size={14} aria-hidden="true" className="text-gray-400" />
          <li aria-current="page" className="font-semibold text-gray-800">Editar</li>
        </ol>
      </nav>

      <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4" aria-label="Datos del premio">
        <div className="flex items-end gap-3">
          <div className="group relative shrink-0">
            <div
              className={`flex h-20 w-20 items-center justify-center rounded-2xl border-2 bg-gradient-to-br ${colors.bg} ${colors.border} shadow-sm`}
              aria-hidden="true"
            >
              <IconDisplay icon={form.emoji ?? reward.emoji} category={form.type} size={40} entityType="reward" />
            </div>
            <input
              type="text"
              value={form.emoji ?? ''}
              onChange={(e) => onChange({ ...form, emoji: e.target.value })}
              aria-label="Emoji del premio"
              title="Cambiar emoji"
              maxLength={2}
              className="absolute inset-0 h-full w-full cursor-pointer rounded-2xl bg-white/90 text-center text-4xl opacity-0
                transition-opacity duration-150 focus:cursor-text focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-indigo-500
                [@media(hover:hover)]:group-hover:opacity-100"
            />
            <Pencil size={12} aria-hidden="true" className="pointer-events-none absolute -right-1 -top-1 rounded-full bg-indigo-600 p-1 text-white box-content" />
          </div>
          <div className="min-w-0 flex-1">
            <label htmlFor="reward-edit-name" className="mb-1 block text-sm font-medium text-gray-700">Nombre</label>
            <input
              id="reward-edit-name"
              type="text"
              value={form.name ?? ''}
              onChange={(e) => onChange({ ...form, name: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="reward-edit-cost" className="mb-1 block text-sm font-medium text-gray-700">Costo 🪙</label>
            <input
              id="reward-edit-cost"
              type="number"
              inputMode="numeric"
              value={Number.isFinite(form.cost) ? form.cost : ''}
              onChange={(e) => onChange({ ...form, cost: e.target.value === '' ? undefined : parseInt(e.target.value, 10) })}
              className={INPUT_CLASS}
              min={0}
            />
          </div>
          <div>
            <label htmlFor="reward-edit-category" className="mb-1 block text-sm font-medium text-gray-700">Categoría</label>
            <select
              id="reward-edit-category"
              value={form.categoryId || 'premios'}
              onChange={(e) => onChange({ ...form, categoryId: e.target.value })}
              className={INPUT_CLASS}
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.emoji} {cat.name}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-orange-200 bg-orange-50 p-4" aria-labelledby="reward-edit-limits">
        <h3 id="reward-edit-limits" className="mb-2 text-sm font-semibold text-orange-700">
          Límites de canje <span className="font-normal">(vacío = sin límite)</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {LIMIT_FIELDS.map(({ key, label }) => (
            <div key={key}>
              <label htmlFor={`reward-edit-${key}`} className="mb-1 block text-xs text-gray-600">{label}</label>
              <input
                id={`reward-edit-${key}`}
                type="number"
                inputMode="numeric"
                value={form[key] ?? ''}
                onChange={(e) => setLimit(key, e.target.value)}
                className={INPUT_CLASS}
                min={1}
                placeholder="∞"
              />
            </div>
          ))}
        </div>
      </section>

      <RewardPrerequisiteEditor rewardId={reward.id} />
      <RewardWindowsEditor
        windows={form.unlockWindows ?? []}
        onChange={(unlockWindows) => onChange({ ...form, unlockWindows })}
      />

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

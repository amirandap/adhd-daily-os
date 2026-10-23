import { useState } from 'react';
import type { Category } from '../../models/interfaces';
import type { RoutineBlock } from '../../types/routine';

/** Textos por tipo de bloque: la tienda ofrece premios y el bloque de incentivos ofrece tareas. */
const COPY = {
  shop: { icon: '🏪', label: 'Momento de tienda', newLabel: 'Nuevo momento de tienda', offers: 'Premios que ofrece', none: 'Elige al menos una categoría de premios.' },
  incentive: { icon: '⭐', label: 'Bloque de incentivos', newLabel: 'Nuevo bloque de incentivos', offers: 'Tareas de incentivo que ofrece', none: 'Elige al menos una categoría de incentivos.' },
} as const;

interface ScheduleBlockDialogProps {
  /** Bloque a editar, o el borrador de uno nuevo (`isNew`). El tipo ('shop' | 'incentive') sale del bloque. */
  block: RoutineBlock;
  isNew: boolean;
  categories: Category[];
  saving: boolean;
  error: string | null;
  onSave: (block: RoutineBlock) => void;
  onDelete: () => void;
  onCancel: () => void;
}

const DAYS = [
  { iso: 1, label: 'L' }, { iso: 2, label: 'M' }, { iso: 3, label: 'X' }, { iso: 4, label: 'J' },
  { iso: 5, label: 'V' }, { iso: 6, label: 'S' }, { iso: 7, label: 'D' },
];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const toggle = <T,>(list: T[], value: T): T[] =>
  list.includes(value) ? list.filter(item => item !== value) : [...list, value];

/** Edita un bloque del Horario (tienda o incentivos): nombre, categorías, días y horas. */
export function ScheduleBlockDialog({ block, isNew, categories, saving, error, onSave, onDelete, onCancel }: ScheduleBlockDialogProps) {
  const copy = COPY[block.kind === 'incentive' ? 'incentive' : 'shop'];
  const [title, setTitle] = useState(block.title);
  const [categoryIds, setCategoryIds] = useState(block.categoryIds ?? []);
  const [days, setDays] = useState(block.daysOfWeek);
  const [startTime, setStartTime] = useState(block.startTime);
  const [endTime, setEndTime] = useState(block.endTime);
  const [earlyUnlock, setEarlyUnlock] = useState(block.earlyUnlock ?? false);

  const problem = !title.trim() ? 'Escribe un nombre.'
    : !categoryIds.length ? copy.none
    : !days.length ? 'Elige al menos un día.'
    : !TIME.test(startTime) || !TIME.test(endTime) || endTime <= startTime ? 'La hora final debe ser posterior al inicio.'
    : null;

  const submit = () => {
    if (problem) return;
    onSave({
      ...block,
      title: title.trim(),
      categoryIds,
      daysOfWeek: [...days].sort((a, b) => a - b),
      startTime,
      endTime,
      // Solo los bloques de incentivos la usan; en tiendas se omite para que el servidor no la rechace
      ...(block.kind === 'incentive' ? { earlyUnlock } : {}),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={copy.label}>
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-bold text-gray-800">{copy.icon} {isNew ? copy.newLabel : copy.label}</h2>

        <label className="block text-sm font-medium text-gray-700">
          Nombre
          <input
            value={title}
            onChange={event => setTitle(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        <fieldset>
          <legend className="text-sm font-medium text-gray-700">{copy.offers}</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {categories.map(category => (
              <button
                key={category.id}
                type="button"
                aria-pressed={categoryIds.includes(category.id)}
                onClick={() => setCategoryIds(toggle(categoryIds, category.id))}
                className={`rounded-full border px-3 py-1 text-sm ${
                  categoryIds.includes(category.id) ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-gray-700'
                }`}
              >
                {category.emoji} {category.name}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-gray-700">Días</legend>
          <div className="mt-1 flex gap-1.5">
            {DAYS.map(({ iso, label }) => (
              <button
                key={iso}
                type="button"
                aria-pressed={days.includes(iso)}
                onClick={() => setDays(toggle(days, iso))}
                className={`h-9 w-9 rounded-full text-sm font-medium ${days.includes(iso) ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="flex gap-3">
          <label className="flex-1 text-sm font-medium text-gray-700">
            Desde
            <input type="time" value={startTime} onChange={event => setStartTime(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="flex-1 text-sm font-medium text-gray-700">
            Hasta
            <input type="time" value={endTime} onChange={event => setEndTime(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </label>
        </div>

        {block.kind === 'incentive' && (
          <label className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <input type="checkbox" checked={earlyUnlock} onChange={event => setEarlyUnlock(event.target.checked)} className="mt-0.5" />
            <span>
              <span className="font-medium">Abrir antes si ya terminó las tareas pendientes</span>
              <span className="block text-xs text-amber-800">Si completa todas las tareas de la ruta que empiezan antes de este bloque, puede hacer sus incentivos sin esperar a la hora.</span>
            </span>
          </label>
        )}

        {(problem || error) && <p role="alert" className="text-sm text-red-600">{error ?? problem}</p>}

        <div className="flex items-center justify-between gap-2 pt-1">
          {isNew ? <span /> : (
            <button type="button" onClick={onDelete} disabled={saving} className="rounded-xl px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">
              Eliminar
            </button>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onCancel} disabled={saving} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">
              Cancelar
            </button>
            <button type="button" onClick={submit} disabled={saving || !!problem} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

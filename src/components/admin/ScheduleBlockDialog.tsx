import { useState } from 'react';
import { Button } from '../ui';
import { useModalA11y } from '../../hooks/useModalA11y';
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
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: true, onClose: saving ? undefined : onCancel });
  const [title, setTitle] = useState(block.title);
  const [categoryIds, setCategoryIds] = useState(block.categoryIds ?? []);
  const [days, setDays] = useState(block.daysOfWeek);
  const [startTime, setStartTime] = useState(block.startTime);
  const [endTime, setEndTime] = useState(block.endTime);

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
    });
  };

  return (
    <div className="fixed inset-0 z-modal flex items-center justify-center bg-slate-900/50 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={copy.label}
        tabIndex={-1}
        className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
      >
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
              <Button
                key={category.id}
                variant="toggle"
                size="sm"
                className="!rounded-full"
                aria-pressed={categoryIds.includes(category.id)}
                onClick={() => setCategoryIds(toggle(categoryIds, category.id))}
              >
                {category.emoji} {category.name}
              </Button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-gray-700">Días</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {DAYS.map(({ iso, label }) => (
              <Button
                key={iso}
                variant="toggle"
                size="sm"
                className="!h-11 !w-11 !rounded-full !px-0"
                aria-pressed={days.includes(iso)}
                onClick={() => setDays(toggle(days, iso))}
              >
                {label}
              </Button>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="flex-1 text-sm font-medium text-gray-700">
            Desde
            <input type="time" value={startTime} onChange={event => setStartTime(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="flex-1 text-sm font-medium text-gray-700">
            Hasta
            <input type="time" value={endTime} onChange={event => setEndTime(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </label>
        </div>

        {(problem || error) && <p role="alert" className="text-sm text-red-700">{error ?? problem}</p>}

        <div className="flex items-center justify-between gap-2 pt-1">
          {isNew ? <span /> : (
            <Button variant="ghost" size="sm" className="text-red-600" onClick={onDelete} disabled={saving}>
              Eliminar
            </Button>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onCancel} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="success" onClick={submit} disabled={saving || !!problem}>
              {saving ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

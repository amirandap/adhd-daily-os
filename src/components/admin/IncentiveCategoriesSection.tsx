import { useState } from 'react';
import type { FC } from 'react';
import { Link } from 'react-router-dom';
import { Maximize2, Minimize2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { IconDisplay } from '../IconDisplay';
import { CoinToken } from '../CoinToken';
import { CategoryRenameForm } from './CategoryRenameForm';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useIncentiveCategories, useTasks, useUpdateTaskCategory } from '../../hooks/reactQuery';
import { useRoutine } from '../../hooks/queries/useRoutine';
import { formatTime12h } from '../../utils/timeHelpers';
import type { Task } from '../../models/interfaces';

const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const POOL_ID = 'pool';
const categoryDropId = (id: string) => `cat:${id}`;

const slugify = (value: string) =>
  value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);

/** Tarjeta o ícono de una tarea de incentivo que se arrastra a una categoría (o de vuelta a «sin categoría»). */
const DraggableTask: FC<{ task: Task; variant: 'card' | 'icon' | 'large'; onRemove?: () => void }> = ({ task, variant, onRemove }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id });
  const dragProps = { ref: setNodeRef, ...attributes, ...listeners, style: { touchAction: 'none' } as const };

  if (variant === 'large') {
    // Tarjeta grande dentro de una categoría abierta: se arrastra entera; «Quitar» la devuelve a Sin categoría
    return (
      <div
        {...dragProps}
        role="group"
        aria-label={`${task.name}, ${task.coins} monedas`}
        className={`flex cursor-grab flex-col items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-center shadow-sm active:cursor-grabbing ${isDragging ? 'opacity-30' : ''}`}
      >
        <IconDisplay icon={task.emoji} size={64} />
        <span className="text-base font-bold leading-tight text-gray-800">{task.name}</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-sm font-extrabold tabular-nums text-amber-900">
          {task.coins} <CoinToken size={16} />
        </span>
        {onRemove && (
          <button
            type="button"
            onMouseDown={event => event.stopPropagation()}
            onTouchStart={event => event.stopPropagation()}
            onKeyDown={event => event.stopPropagation()}
            onClick={onRemove}
            className="text-sm text-red-600 hover:underline"
            aria-label={`Quitar ${task.name} de la categoría`}
          >
            Quitar
          </button>
        )}
      </div>
    );
  }

  if (variant === 'icon') {
    return (
      <button
        type="button"
        {...dragProps}
        title={`${task.name} · ${task.coins} monedas`}
        aria-label={`${task.name}, ${task.coins} monedas. Arrastra para moverla`}
        className={`flex h-11 w-11 cursor-grab items-center justify-center rounded-full border border-amber-200 bg-amber-50 shadow-sm active:cursor-grabbing ${isDragging ? 'opacity-30' : 'hover:bg-amber-100'}`}
      >
        <IconDisplay icon={task.emoji} size={26} />
      </button>
    );
  }
  return (
    <button
      type="button"
      {...dragProps}
      aria-label={`${task.name}, ${task.coins} monedas. Arrastra a una categoría`}
      className={`flex w-full cursor-grab flex-col items-center gap-1 rounded-2xl border border-amber-200 bg-amber-50 p-2 text-center shadow-sm active:cursor-grabbing ${isDragging ? 'opacity-30' : 'hover:bg-amber-100'}`}
    >
      <IconDisplay icon={task.emoji} size={36} />
      <span className="line-clamp-2 text-xs font-bold leading-tight text-gray-800">{task.name}</span>
      <span className="rounded-full bg-white px-1.5 py-0.5 text-xs font-extrabold tabular-nums text-amber-900">{task.coins} 🪙</span>
    </button>
  );
};

/** Zona donde se sueltan tareas; se resalta al pasar una por encima. */
const DropZone: FC<{ id: string; label: string; className?: string; children: React.ReactNode }> = ({ id, label, className = '', children }) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} role="group" aria-label={label} className={`${className} transition-colors ${isOver ? 'bg-amber-100 ring-2 ring-amber-400' : ''}`}>
      {children}
    </div>
  );
};

/**
 * Categorías de incentivo: agrupan tareas de incentivo (ej. "Antes de dormir") para ofrecerlas juntas
 * en un bloque «Incentivos» del Horario. Se arma arrastrando las tarjetas de las tareas a cada categoría.
 */
export function IncentiveCategoriesSection() {
  const queryClient = useQueryClient();
  const { data: categories = [] } = useIncentiveCategories();
  const { data: tasks = [] } = useTasks();
  const { data: routine } = useRoutine();
  const patchTask = useUpdateTaskCategory();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('⭐');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // Categorías abiertas: muestran sus tarjetas en grande dentro de la misma tarjeta
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const toggleOpen = (id: string) =>
    setOpenIds(current => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({});

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const incentiveTasks = tasks.filter(task => task.taskTypeId === 'incentivos');
  const unassigned = incentiveTasks.filter(task => !task.timeSlotId);
  const tasksOf = (categoryId: string) => incentiveTasks.filter(task => task.timeSlotId === categoryId);
  const blocksOf = (categoryId: string) =>
    (routine?.schedule?.blocks ?? []).filter(block => block.kind === 'incentive' && block.categoryIds?.includes(categoryId));
  const activeTask = incentiveTasks.find(task => task.id === activeTaskId) ?? null;

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.incentiveCategories });

  /** Conecta una tarea con una categoría (null la deja sin categoría). */
  const assign = async (taskId: string, categoryId: string | null) => {
    setError(null);
    try {
      await patchTask.mutateAsync({ taskId, updates: { timeSlotId: categoryId } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar la categoría de la tarea.');
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveTaskId(null);
    const task = incentiveTasks.find(item => item.id === event.active.id);
    const target = event.over?.id;
    if (!task || typeof target !== 'string') return;
    const next = target === POOL_ID ? null : target.startsWith('cat:') ? target.slice(4) : undefined;
    if (next === undefined || next === (task.timeSlotId ?? null)) return;
    void assign(task.id, next);
  };

  const create = async () => {
    const id = slugify(name);
    if (!id || !emoji.trim()) return;
    if (categories.some(category => category.id === id)) { setError('Ya existe una categoría con ese nombre.'); return; }
    setBusy(true);
    setError(null);
    try {
      await ApiService.IncentiveCategories.create({ id, name: name.trim(), emoji: emoji.trim(), orderIndex: categories.length + 1 });
      setName('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la categoría.');
    } finally {
      setBusy(false);
    }
  };

  const rename = async (id: string, newName: string, newEmoji: string) => {
    await ApiService.Categories.update(id, { name: newName, emoji: newEmoji });
    await refresh();
    setRenamingId(null);
  };

  const requestDelete = (id: string, label: string) => {
    const count = tasksOf(id).length;
    if (count > 0) {
      setDeleteErrors(current => ({ ...current, [id]: `"${label}" todavía tiene ${count} tarea${count !== 1 ? 's' : ''}: arrástralas a otra categoría o a «Sin categoría» antes de eliminarla.` }));
      return;
    }
    const blocks = blocksOf(id);
    if (blocks.length > 0) {
      setDeleteErrors(current => ({ ...current, [id]: `"${label}" la usa ${blocks.length === 1 ? 'el bloque' : 'los bloques'} ${blocks.map(block => `«${block.title}»`).join(', ')} del Horario: cámbialo o elimínalo antes de eliminarla.` }));
      return;
    }
    setDeleteErrors(current => ({ ...current, [id]: '' }));
    setPendingDeleteId(id);
  };

  const confirmDelete = async (id: string) => {
    setPendingDeleteId(null);
    try {
      await ApiService.IncentiveCategories.delete(id);
      await refresh();
    } catch (err) {
      setDeleteErrors(current => ({ ...current, [id]: err instanceof Error ? err.message : 'No se pudo eliminar la categoría.' }));
    }
  };

  return (
    <section className="space-y-3" aria-label="Categorías de incentivos">
      <h2 className="text-xl font-semibold text-gray-800">⭐ Categorías de Incentivos</h2>
      <p className="text-sm text-gray-600">
        Arrastra cada tarea de incentivo a su categoría; arrástrala de vuelta a «Sin categoría» para quitarla. Cada categoría se ofrece
        junta en un bloque «Incentivos» del Horario, que se agenda con la burbuja ⭐ de la agenda.
      </p>

      <form
        className="flex flex-wrap items-end gap-2 rounded-lg border-2 border-gray-200 bg-white p-3"
        onSubmit={event => { event.preventDefault(); void create(); }}
      >
        <label className="text-sm font-medium text-gray-700">
          Ícono
          <input value={emoji} onChange={event => setEmoji(event.target.value)} maxLength={4} className="mt-1 block w-16 rounded-lg border border-slate-300 px-2 py-2 text-center text-lg" />
        </label>
        <label className="min-w-0 flex-1 text-sm font-medium text-gray-700">
          Nombre
          <input value={name} onChange={event => setName(event.target.value)} placeholder="Antes de dormir" className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>
        <button type="submit" disabled={busy || !slugify(name)} className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:opacity-50">
          <Plus size={18} aria-hidden="true" /> Nueva categoría
        </button>
      </form>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <DndContext
        sensors={sensors}
        onDragStart={(event: DragStartEvent) => setActiveTaskId(String(event.active.id))}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveTaskId(null)}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {categories.map(category => {
            const items = tasksOf(category.id);
            const blocks = blocksOf(category.id);
            const isOpen = openIds.has(category.id);
            return (
              <div key={category.id} className={`overflow-hidden rounded-lg border-2 border-gray-200 bg-white ${isOpen ? 'sm:col-span-2' : ''}`}>
                <div className="flex items-center justify-between gap-2 p-3">
                  {renamingId === category.id ? (
                    <CategoryRenameForm name={category.name} emoji={category.emoji} onSave={(newName, newEmoji) => rename(category.id, newName, newEmoji)} onCancel={() => setRenamingId(null)} />
                  ) : (
                  <div className="flex min-w-0 items-center gap-3">
                    <button type="button" onClick={() => toggleOpen(category.id)} className="text-3xl" aria-expanded={isOpen} aria-label={isOpen ? `Cerrar las tarjetas de ${category.name}` : `Ver las tarjetas de ${category.name} en grande`} title={isOpen ? 'Cerrar las tarjetas' : 'Ver las tarjetas en grande'}>{category.emoji}</button>
                    <div className="min-w-0">
                      <h3 className="truncate text-lg font-semibold text-gray-800">{category.name}</h3>
                      <p className="truncate text-xs text-gray-600">
                        {blocks.length === 0 ? (
                          <>Sin bloque en el Horario · <Link to="/admin/tareas/agenda" className="font-medium underline">agendar</Link></>
                        ) : blocks.map(block => `⭐ ${formatTime12h(block.startTime)}–${formatTime12h(block.endTime)} · ${block.daysOfWeek.length === 7 ? 'todos los días' : block.daysOfWeek.map(day => DAY_LABELS[day - 1]).join(' ')}`).join(' | ')}
                      </p>
                    </div>
                  </div>
                  )}
                  {renamingId === category.id ? null : pendingDeleteId === category.id ? (
                    <span className="flex shrink-0 items-center gap-2">
                      <button type="button" onClick={() => void confirmDelete(category.id)} className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700">Eliminar</button>
                      <button type="button" onClick={() => setPendingDeleteId(null)} className="rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">Cancelar</button>
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center">
                      <button type="button" onClick={() => toggleOpen(category.id)} className="flex min-h-11 min-w-11 items-center justify-center rounded text-gray-600 hover:bg-gray-100" aria-expanded={isOpen} aria-label={isOpen ? `Cerrar las tarjetas de ${category.name}` : `Ver las tarjetas de ${category.name} en grande`} title={isOpen ? 'Cerrar las tarjetas' : 'Ver las tarjetas en grande'}>
                        {isOpen ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
                      </button>
                      <button type="button" onClick={() => setRenamingId(category.id)} className="flex min-h-11 min-w-11 items-center justify-center rounded text-gray-600 hover:bg-gray-100" aria-label={`Renombrar categoría ${category.name}`} title="Renombrar categoría">
                        <Pencil size={18} aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => requestDelete(category.id, category.name)} className="flex min-h-11 min-w-11 items-center justify-center rounded text-red-600 hover:bg-red-50" aria-label={`Eliminar categoría ${category.name}`} title="Eliminar categoría">
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </div>
                {deleteErrors[category.id] && (
                  <p role="alert" className="border-t border-red-100 bg-red-50 px-4 py-2 text-sm text-red-700">{deleteErrors[category.id]}</p>
                )}
                <DropZone
                  id={categoryDropId(category.id)}
                  label={`Tareas de ${category.name}`}
                  className={isOpen
                    ? 'grid min-h-16 grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3 border-t border-gray-100 bg-gray-50 p-3'
                    : 'flex min-h-16 flex-wrap content-start items-center gap-2 border-t border-gray-100 bg-gray-50 p-3'}
                >
                  {items.map(task => isOpen
                    ? <DraggableTask key={task.id} task={task} variant="large" onRemove={() => void assign(task.id, null)} />
                    : <DraggableTask key={task.id} task={task} variant="icon" />)}
                  {items.length === 0 && <span className="col-span-full text-sm text-gray-400">Arrastra tareas aquí</span>}
                  {isOpen && items.length > 0 && (
                    <p className="col-span-full text-right text-sm text-gray-500">
                      {items.length} tarea{items.length !== 1 ? 's' : ''} · {items.reduce((sum, task) => sum + (task.coins ?? 0), 0)} monedas en total
                    </p>
                  )}
                </DropZone>
              </div>
            );
          })}
        </div>

        {categories.length === 0 && (
          <p className="rounded-lg border-2 border-dashed border-gray-300 bg-white py-8 text-center text-gray-500">Todavía no hay categorías de incentivo: crea la primera arriba.</p>
        )}

        <DropZone id={POOL_ID} label="Tareas de incentivo sin categoría" className="rounded-lg border-2 border-dashed border-gray-300 bg-white p-3">
          <h3 className="mb-2 text-sm font-semibold text-gray-700">
            Sin categoría ({unassigned.length}) <span className="font-normal text-gray-500">· se ven como tareas sueltas</span>
          </h3>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
            {unassigned.map(task => <DraggableTask key={task.id} task={task} variant="card" />)}
          </div>
          {unassigned.length === 0 && <p className="text-sm text-gray-400">Todas las tareas de incentivo tienen categoría.</p>}
        </DropZone>

        <DragOverlay>
          {activeTask ? (
            <div className="flex w-24 flex-col items-center gap-1 rounded-2xl border border-amber-300 bg-amber-100 p-2 text-center shadow-xl">
              <IconDisplay icon={activeTask.emoji} size={36} />
              <span className="line-clamp-2 text-xs font-bold leading-tight text-gray-800">{activeTask.name}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </section>
  );
}

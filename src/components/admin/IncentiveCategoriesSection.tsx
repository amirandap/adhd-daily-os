import { useState } from 'react';
import { Plus, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { IconDisplay } from '../IconDisplay';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useIncentiveCategories, useTasks, useUpdateTaskCategory } from '../../hooks/reactQuery';
import { useRoutine } from '../../hooks/queries/useRoutine';
import { formatTime12h } from '../../utils/timeHelpers';

const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const slugify = (value: string) =>
  value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);

/**
 * Categorías de incentivo: agrupan tareas de incentivo (ej. "Antes de dormir") para ofrecerlas
 * juntas en un bloque "Incentivos" del Horario. Igual que las categorías de premios, pero para tareas.
 */
export function IncentiveCategoriesSection() {
  const queryClient = useQueryClient();
  const { data: categories = [] } = useIncentiveCategories();
  const { data: tasks = [] } = useTasks();
  const { data: routine } = useRoutine();
  const patchTask = useUpdateTaskCategory();
  const [taskError, setTaskError] = useState<string | null>(null);
  const incentiveTasks = tasks.filter(task => task.taskTypeId === 'incentivos');
  const unassigned = incentiveTasks.filter(task => !task.timeSlotId);
  const blocksOf = (categoryId: string) =>
    (routine?.schedule?.blocks ?? []).filter(block => block.kind === 'incentive' && block.categoryIds?.includes(categoryId));
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('⭐');
  const [error, setError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.incentiveCategories });
  /** Conecta una tarea con una categoría (null la deja sin categoría). */
  const assign = async (taskId: string, categoryId: string | null) => {
    setTaskError(null);
    try {
      await patchTask.mutateAsync({ taskId, updates: { timeSlotId: categoryId } });
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : 'No se pudo cambiar la categoría de la tarea.');
    }
  };
  const tasksOf = (categoryId: string) => tasks.filter(task => task.timeSlotId === categoryId);

  const toggle = (id: string) =>
    setExpanded(current => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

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

  const requestDelete = (id: string, label: string) => {
    const count = tasksOf(id).length;
    if (count > 0) {
      setDeleteErrors(current => ({ ...current, [id]: `"${label}" todavía tiene ${count} tarea${count !== 1 ? 's' : ''}: quítalas o muévelas antes de eliminarla.` }));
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
        Agrupan tareas de incentivo (por ejemplo, las de antes de dormir) para ofrecerlas juntas en un bloque «Incentivos» del Horario.
        Conecta aquí cada tarea con su categoría y agenda el bloque en la agenda (burbuja ⭐ Incentivos).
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

      {(error || taskError) && <p role="alert" className="text-sm text-red-600">{error ?? taskError}</p>}

      {categories.map(category => {
        const items = tasksOf(category.id);
        const isOpen = expanded.has(category.id);
        return (
          <div key={category.id} className="overflow-hidden rounded-lg border-2 border-gray-200 bg-white">
            <div className="flex items-center justify-between p-4">
              <button type="button" aria-expanded={isOpen} onClick={() => toggle(category.id)} className="flex min-w-0 flex-1 items-center gap-4 text-left">
                <span className="text-3xl" aria-hidden="true">{category.emoji}</span>
                <span>
                  <span className="block text-lg font-semibold text-gray-800">{category.name}</span>
                  <span className="block text-sm text-gray-600">{items.length} tarea{items.length !== 1 ? 's' : ''}</span>
                </span>
              </button>
              <div className="flex items-center gap-3">
                {pendingDeleteId === category.id ? (
                  <span className="flex items-center gap-2">
                    <button type="button" onClick={() => void confirmDelete(category.id)} className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700">Eliminar</button>
                    <button type="button" onClick={() => setPendingDeleteId(null)} className="rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">Cancelar</button>
                  </span>
                ) : (
                  <button type="button" onClick={() => requestDelete(category.id, category.name)} className="rounded p-2 text-red-600 hover:bg-red-50" aria-label={`Eliminar categoría ${category.name}`} title="Eliminar categoría">
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                )}
                {isOpen ? <ChevronDown size={20} aria-hidden="true" /> : <ChevronRight size={20} aria-hidden="true" />}
              </div>
            </div>
            {deleteErrors[category.id] && (
              <p role="alert" className="border-t border-red-100 bg-red-50 px-4 py-2 text-sm text-red-700">{deleteErrors[category.id]}</p>
            )}
            {isOpen && (
              <div className="space-y-3 border-t border-gray-200 bg-gray-50 p-4">
                <div>
                  <p className="mb-1 text-sm font-medium text-gray-700">Se ofrece en estos bloques del Horario</p>
                  {blocksOf(category.id).length === 0 ? (
                    <p className="text-sm text-amber-800">
                      Todavía no hay un bloque que ofrezca esta categoría.{' '}
                      <Link to="/admin/tareas/agenda" className="font-medium underline">Agéndalo en la agenda</Link> con la burbuja ⭐ Incentivos.
                    </p>
                  ) : (
                    <ul className="flex flex-wrap gap-2">
                      {blocksOf(category.id).map(block => (
                        <li key={block.id} className="rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-900">
                          ⭐ {block.title} · {formatTime12h(block.startTime)}–{formatTime12h(block.endTime)} · {block.daysOfWeek.length === 7 ? 'todos los días' : block.daysOfWeek.map(day => DAY_LABELS[day - 1]).join(' ')}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  {items.length === 0 && <p className="text-sm text-gray-500">Sin tareas todavía: agrégalas abajo.</p>}
                  {items.map(task => (
                    <div key={task.id} className="flex items-center justify-between gap-2 rounded border border-gray-200 bg-white p-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <IconDisplay icon={task.emoji} size={28} />
                        <span className="truncate font-medium text-gray-800">{task.name}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">{task.coins} 🪙</span>
                        <button type="button" onClick={() => void assign(task.id, null)} className="rounded px-2 py-1 text-sm text-red-600 hover:bg-red-50" aria-label={`Quitar ${task.name} de ${category.name}`}>Quitar</button>
                      </span>
                    </div>
                  ))}
                </div>

                <label className="block text-sm font-medium text-gray-700">
                  Agregar una tarea de incentivo
                  <select
                    value=""
                    onChange={event => { if (event.target.value) void assign(event.target.value, category.id); }}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Elige una tarea…</option>
                    {incentiveTasks.filter(task => task.timeSlotId !== category.id).map(task => (
                      <option key={task.id} value={task.id}>
                        {task.name}{task.timeSlotId ? ` (ahora en ${categories.find(item => item.id === task.timeSlotId)?.name ?? task.timeSlotId})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>
        );
      })}

      {categories.length > 0 && unassigned.length > 0 && (
        <details className="rounded-lg border-2 border-dashed border-gray-300 bg-white p-4">
          <summary className="cursor-pointer text-sm font-medium text-gray-700">
            Tareas de incentivo sin categoría ({unassigned.length}): se ven como tareas sueltas
          </summary>
          <ul className="mt-3 space-y-2">
            {unassigned.map(task => (
              <li key={task.id} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <IconDisplay icon={task.emoji} size={24} />
                  <span className="truncate text-sm text-gray-800">{task.name}</span>
                </span>
                <select
                  value=""
                  aria-label={`Categoría de ${task.name}`}
                  onChange={event => { if (event.target.value) void assign(task.id, event.target.value); }}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm"
                >
                  <option value="">Asignar a…</option>
                  {categories.map(category => <option key={category.id} value={category.id}>{category.emoji} {category.name}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </details>
      )}

      {categories.length === 0 && (
        <p className="rounded-lg border-2 border-dashed border-gray-300 bg-white py-8 text-center text-gray-500">Todavía no hay categorías de incentivo.</p>
      )}
    </section>
  );
}

import { useState } from 'react';
import { Plus, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { IconDisplay } from '../IconDisplay';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useIncentiveCategories, useTasks } from '../../hooks/reactQuery';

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
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('⭐');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.incentiveCategories });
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

  const remove = async (id: string, label: string) => {
    if (tasksOf(id).length > 0) { setError(`"${label}" todavía tiene tareas: muévelas a otra categoría antes de eliminarla.`); return; }
    if (!window.confirm(`¿Eliminar la categoría "${label}"?`)) return;
    setError(null);
    try {
      await ApiService.IncentiveCategories.delete(id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la categoría.');
    }
  };

  return (
    <section className="space-y-3" aria-label="Categorías de incentivos">
      <h2 className="text-xl font-semibold text-gray-800">⭐ Categorías de Incentivos</h2>
      <p className="text-sm text-gray-600">
        Agrupan tareas de incentivo (por ejemplo, las de antes de dormir) para ofrecerlas juntas en un bloque «Incentivos» del Horario.
        La categoría de cada tarea se elige al editarla.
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
                <button type="button" onClick={() => void remove(category.id, category.name)} className="rounded p-2 text-red-600 hover:bg-red-50" aria-label={`Eliminar categoría ${category.name}`} title="Eliminar categoría">
                  <Trash2 size={18} aria-hidden="true" />
                </button>
                {isOpen ? <ChevronDown size={20} aria-hidden="true" /> : <ChevronRight size={20} aria-hidden="true" />}
              </div>
            </div>
            {isOpen && (
              <div className="space-y-2 border-t border-gray-200 bg-gray-50 p-4">
                {items.length === 0 && <p className="text-sm text-gray-500">Sin tareas todavía: asígnalas desde «Editar» en la tarea.</p>}
                {items.map(task => (
                  <div key={task.id} className="flex items-center justify-between rounded border border-gray-200 bg-white p-3">
                    <span className="flex items-center gap-3">
                      <IconDisplay icon={task.emoji} size={28} />
                      <span className="font-medium text-gray-800">{task.name}</span>
                    </span>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">{task.coins} 🪙</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {categories.length === 0 && (
        <p className="rounded-lg border-2 border-dashed border-gray-300 bg-white py-8 text-center text-gray-500">Todavía no hay categorías de incentivo.</p>
      )}
    </section>
  );
}

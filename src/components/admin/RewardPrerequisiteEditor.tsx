import { useEffect, useState } from 'react';
import { ApiService, type PrerequisiteConfigRow } from '../../core/services/api.service';
import { useTasks } from '../../hooks/reactQuery';

const DAYS = [
  { n: 1, label: 'L' }, { n: 2, label: 'M' },
  { n: 3, label: 'X' }, { n: 4, label: 'J' },
  { n: 5, label: 'V' }, { n: 6, label: 'S' }, { n: 7, label: 'D' },
];

interface Props {
  rewardId: string;
}

/** Parent-only reusable editor. Changes are persisted through scoped backend API. */
export function RewardPrerequisiteEditor({ rewardId }: Props) {
  const { data: tasks = [] } = useTasks();
  const [rules, setRules] = useState<PrerequisiteConfigRow[]>([]);
  const [taskId, setTaskId] = useState('');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    ApiService.Rewards.getPrerequisitesConfig(rewardId)
      .then(rows => { if (live) setRules(rows); })
      .catch(err => { if (live) setError(err instanceof Error ? err.message : 'Error al cargar requisitos'); });
    return () => { live = false; };
  }, [rewardId]);

  const reload = async () => {
    const rows = await ApiService.Rewards.getPrerequisitesConfig(rewardId);
    setRules(rows);
  };

  const save = async () => {
    if (!taskId || !weekdays.length) return;
    setSaving(true);
    setError(null);
    try {
      await ApiService.Rewards.savePrerequisite(rewardId, {
        taskId, daysOfWeek: [...weekdays].sort((a, b) => a - b).join(','), enabled: true,
      });
      await reload();
      setTaskId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    setSaving(true);
    setError(null);
    try {
      await ApiService.Rewards.deletePrerequisite(rewardId, id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al eliminar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 space-y-3"
      aria-label="Prerrequisitos de esta recompensa">
      <h4 className="font-bold text-indigo-900">🔒 Actividades obligatorias antes de canjear</h4>
      <p className="text-xs text-indigo-800">El precio en monedas no sustituye estas actividades. Se verifica en el servidor.</p>
      {rules.length > 0 && (
        <ul className="space-y-2">
          {rules.map(rule => (
            <li key={rule.taskId} className="bg-white rounded-lg p-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-800">{rule.taskName}</p>
                <p className="text-xs text-gray-600">
                  {rule.daysOfWeek.split(',').map(n => DAYS.find(d => d.n === Number(n))?.label ?? n).join(' ')}
                  {rule.enabled ? '' : ' · Desactivado'}
                </p>
              </div>
              <button type="button" disabled={saving} onClick={() => remove(rule.taskId)}
                className="bg-red-50 text-red-700 text-xs font-bold px-2 py-1 rounded-lg">
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="block text-xs font-bold text-indigo-950" htmlFor={`prereq-task-${rewardId}`}>
        Vincular actividad
      </label>
      <select id={`prereq-task-${rewardId}`} value={taskId}
        onChange={e => setTaskId(e.target.value)}
        className="w-full rounded-lg border border-indigo-300 bg-white p-2 text-sm">
        <option value="">Seleccionar actividad…</option>
        {tasks.map(task => <option key={task.id} value={task.id}>{task.name}</option>)}
      </select>
      <fieldset className="flex gap-1 flex-wrap">
        <legend className="text-xs font-bold text-indigo-950 mb-1">Días aplicables</legend>
        {DAYS.map(day => (
          <label key={day.n} className="flex items-center gap-1 text-sm bg-white rounded-md border px-2 py-1">
            <input type="checkbox" checked={weekdays.includes(day.n)}
              onChange={e => setWeekdays(previous => e.target.checked
                ? [...previous, day.n] : previous.filter(n => n !== day.n))} />
            {day.label}
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="text-xs font-semibold text-red-700">{error}</p>}
      <button type="button" disabled={saving || !taskId || !weekdays.length}
        onClick={save}
        className="w-full rounded-lg bg-indigo-600 text-white font-bold px-3 py-2 disabled:opacity-40">
        {saving ? 'Guardando…' : 'Agregar o actualizar requisito'}
      </button>
    </section>
  );
}

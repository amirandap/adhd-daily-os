import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarConfig } from '../CalendarConfig';
import { ICSCalendarProvider } from '../../context/ICSCalendarProvider';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../core/services/api.service';
import { useICSCalendar } from '../../hooks/useICSCalendar';
import { useRewardCategories, useIncentiveCategories, useTasks } from '../../hooks/reactQuery';
import { useRoutine, useSaveRoutine } from '../../hooks/queries/useRoutine';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { downloadRoutineIcs } from '../../services/routineSchedule';
import type { RoutineBlock, RoutineSchedule } from '../../types/routine';
import type { ChichiCalendarEvent } from '../../types/icsCalendar';

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const FIELD = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100';
const BUTTON = 'rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';

function emptySchedule(): RoutineSchedule {
  return {
    enabled: false,
    name: 'Mi rutina',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Santo_Domingo',
    revision: 0,
    blocks: [],
  };
}

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if ((error instanceof ApiError && error.code === 'ROUTINE_MIGRATION_REQUIRED') || /migration|migraci/i.test(message)) {
    return 'El horario todavía no está disponible en el servidor. Falta aplicar su migración de base de datos; tus cambios siguen aquí. Puedes reintentar cuando esté lista.';
  }
  return message;
}

function validate(schedule: RoutineSchedule, taskIds: Set<string>, categoryIds: Set<string>, incentiveCategoryIds: Set<string>): string[] {
  const errors: string[] = [];
  if (!schedule.name.trim()) errors.push('Escribe un nombre para la rutina.');
  try {
    new Intl.DateTimeFormat('es', { timeZone: schedule.timeZone }).format();
  } catch {
    errors.push('La zona horaria no es válida. Usa una zona IANA, por ejemplo America/Santo_Domingo.');
  }
  if (schedule.enabled && !schedule.blocks.length) errors.push('Añade al menos un paso antes de activar la rutina.');
  const taskDays = new Map<string, Set<number>>();
  for (const [index, block] of schedule.blocks.entries()) {
    const label = `Paso ${index + 1}`;
    if (!block.title.trim()) errors.push(`${label}: escribe un título.`);
    if (!block.daysOfWeek.length) errors.push(`${label}: selecciona al menos un día.`);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(block.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(block.endTime) || block.endTime <= block.startTime) {
      errors.push(`${label}: la hora final debe ser posterior al inicio, dentro del mismo día.`);
    }
    if (block.kind === 'task') {
      if (!block.taskId || !taskIds.has(block.taskId)) errors.push(`${label}: elige una tarea existente.`);
      if (block.taskId) {
        const used = taskDays.get(block.taskId) ?? new Set<number>();
        if (block.daysOfWeek.some(day => used.has(day))) errors.push(`${label}: esta tarea ya está en otro paso el mismo día.`);
        block.daysOfWeek.forEach(day => used.add(day));
        taskDays.set(block.taskId, used);
      }
      if (block.calendarLink && (!block.calendarLink.uid || !Number.isInteger(block.calendarLink.offsetMinutes) || Math.abs(block.calendarLink.offsetMinutes) > 1440)) {
        errors.push(`${label}: el enlace al calendario requiere un evento y un desfase entero de hasta 1.440 minutos.`);
      }
    } else if (block.kind === 'incentive') {
      if (!block.categoryIds?.length || block.categoryIds.some(id => !incentiveCategoryIds.has(id))) {
        errors.push(`${label}: elige al menos una categoría de incentivos existente.`);
      }
    } else if (!block.categoryIds?.length || block.categoryIds.some(id => !categoryIds.has(id))) {
      errors.push(`${label}: elige al menos una categoría de tienda existente.`);
    }
  }
  return errors;
}

function RoutineScheduleForm() {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const routine = useRoutine();
  const saveRoutine = useSaveRoutine();
  const { data: tasks = [], isLoading: loadingTasks, isError: tasksFailed } = useTasks();
  const { data: categories = [], isLoading: loadingCategories, isError: categoriesFailed } = useRewardCategories();
  const { data: incentiveCategories = [] } = useIncentiveCategories();
  const { state: calendar, isConfigured, refreshEvents } = useICSCalendar();
  const [draft, setDraft] = useState<RoutineSchedule>(emptySchedule);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [calendarConfigOpen, setCalendarConfigOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const initialized = useRef(false);
  const nextId = useRef(0);
  const savedSchedule = routine.data?.schedule;

  useEffect(() => {
    if (!routine.data || dirty) return;
    setDraft(savedSchedule ? structuredClone(savedSchedule) : emptySchedule());
    initialized.current = true;
  }, [routine.data, savedSchedule, dirty]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const errors = useMemo(() => validate(draft, new Set(tasks.map(task => task.id)), new Set(categories.map(category => category.id)), new Set(incentiveCategories.map(category => category.id))), [draft, tasks, categories, incentiveCategories]);
  const remoteChanged = dirty && savedSchedule && savedSchedule.revision !== draft.revision;
  const relatedEvents = useMemo(() => {
    let today: string;
    try {
      today = new Intl.DateTimeFormat('en-CA', { timeZone: draft.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch {
      today = new Date().toISOString().slice(0, 10);
    }
    const end = new Date(`${today}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 7);
    const until = end.toISOString().slice(0, 10);
    const byUid = new Map<string, ChichiCalendarEvent>();
    for (const event of [...calendar.events].sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))) {
      if (event.date >= today && event.date <= until && !byUid.has(event.originalEventId)) byUid.set(event.originalEventId, event);
    }
    return [...byUid.values()];
  }, [calendar.events, draft.timeZone]);

  function updateSchedule(next: RoutineSchedule) {
    setDraft(next);
    setDirty(true);
    setFeedback(null);
    setSaveError(null);
  }

  function updateBlock(id: string, patch: Partial<RoutineBlock>) {
    updateSchedule({ ...draft, blocks: draft.blocks.map(block => block.id === id ? { ...block, ...patch } : block) });
  }

  function blockId() {
    nextId.current += 1;
    return `block-${Date.now()}-${nextId.current}`;
  }

  function addBlock(kind: RoutineBlock['kind']) {
    const usedTasks = new Set(draft.blocks.map(block => block.taskId));
    const availableTask = tasks.find(task => task.active !== false && task.taskTypeId !== 'incentivos' && !usedTasks.has(task.id));
    updateSchedule({ ...draft, blocks: [...draft.blocks, {
      id: blockId(), kind,
      title: kind === 'task' ? availableTask?.name || 'Nueva tarea' : kind === 'incentive' ? 'Un bloque de incentivos' : 'Un momento de tienda',
      ...(kind === 'task' ? { taskId: availableTask?.id } : { categoryIds: [] }),
      daysOfWeek: [1, 2, 3, 4, 5, 6, 7], startTime: '08:00', endTime: '23:59',
    }] });
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const blocks = [...draft.blocks];
    const other = index + direction;
    if (other < 0 || other >= blocks.length) return;
    [blocks[index], blocks[other]] = [blocks[other], blocks[index]];
    updateSchedule({ ...draft, blocks });
  }

  function importTasks() {
    const usedTasks = new Set(draft.blocks.map(block => block.taskId));
    const blocks: RoutineBlock[] = tasks
      .filter(task => task.active !== false && task.taskTypeId !== 'incentivos' && !usedTasks.has(task.id))
      .sort((a, b) => (a.displayOrder ?? a.order ?? 0) - (b.displayOrder ?? b.order ?? 0))
      .map(task => {
        const days = task.daysOfWeek?.split(',').map(Number).filter(day => day >= 1 && day <= 7) || [];
        return {
          id: blockId(), kind: 'task', taskId: task.id, title: task.name,
          daysOfWeek: days.length ? days : [1, 2, 3, 4, 5, 6, 7],
          startTime: task.startTime?.slice(0, 5) || '08:00', endTime: task.endTime?.slice(0, 5) || '23:59',
        };
      });
    if (!blocks.length) { setFeedback('Ya están incluidas todas las tareas de rutina activas.'); return; }
    updateSchedule({ ...draft, blocks: [...draft.blocks, ...blocks] });
  }

  async function save() {
    setShowErrors(true);
    if (errors.length || remoteChanged) return;
    setSaveError(null);
    setFeedback(null);
    try {
      const result = await saveRoutine.mutateAsync(draft);
      if (result.schedule) setDraft(structuredClone(result.schedule));
      setDirty(false);
      setShowErrors(false);
      setFeedback(draft.enabled ? 'Horario guardado. La vista de Chichi sigue ahora esta rutina.' : 'Borrador guardado. Activa la rutina cuando esté lista.');
    } catch (error) {
      setSaveError(errorMessage(error));
      if (error instanceof ApiError && error.status === 409) void routine.refetch();
    }
  }

  async function reload() {
    if (dirty) {
      const ok = await confirm({
        title: '¿Descartar los cambios?',
        message: 'Hay cambios sin guardar. Se perderán y se cargará el horario guardado.',
        confirmLabel: 'Sí, descartar cambios',
        destructive: true,
      });
      if (!ok) return;
    }
    setSaveError(null);
    const result = await routine.refetch();
    if (result.error) { setSaveError(errorMessage(result.error)); return; }
    setDraft(result.data?.schedule ? structuredClone(result.data.schedule) : emptySchedule());
    setDirty(false);
    setShowErrors(false);
    setFeedback('Se cargó el horario guardado.');
  }

  async function refreshCalendar() {
    setRefreshing(true);
    setRefreshError(null);
    try { await refreshEvents(); } catch (error) { setRefreshError(errorMessage(error)); }
    finally { setRefreshing(false); }
  }

  function exportCalendar() {
    setShowErrors(true);
    if (errors.length) return;
    try { downloadRoutineIcs(draft, calendar.events); }
    catch (error) { setSaveError(errorMessage(error)); }
  }

  if (routine.isLoading) return <div className="rounded-2xl bg-white p-8 text-slate-600" role="status">Cargando horario…</div>;
  if (routine.isError && !initialized.current) return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6" role="alert">
      <h2 className="font-semibold text-amber-900">No pudimos cargar el horario</h2>
      <p className="mt-2 text-sm text-amber-900">{errorMessage(routine.error)}</p>
      <button type="button" className={`${BUTTON} mt-4`} onClick={() => void routine.refetch()}>Reintentar</button>
    </div>
  );

  const busy = saveRoutine.isPending;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {confirmDialog}
      <div className="rounded-2xl border border-indigo-100 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Una rutina, paso a paso</h2>
            <p className="mt-1 max-w-xl text-sm text-slate-600">Chichi verá el paso actual y lo que viene después. Intercala tareas con momentos de tienda y elige qué categorías abrir en cada uno.</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${dirty ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'}`}>
            {dirty ? 'Cambios sin guardar' : `Revisión ${draft.revision}`}
          </span>
        </div>
        <fieldset disabled={busy} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Nombre de la rutina
            <input className={`${FIELD} mt-1`} maxLength={120} value={draft.name} onChange={event => updateSchedule({ ...draft, name: event.target.value })} />
          </label>
          <label className="text-sm font-medium text-slate-700">Zona horaria
            <input className={`${FIELD} mt-1`} value={draft.timeZone} placeholder="America/Santo_Domingo" onChange={event => updateSchedule({ ...draft, timeZone: event.target.value })} />
          </label>
          <label className="flex items-start gap-3 rounded-xl bg-indigo-50 p-3 sm:col-span-2">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={draft.enabled} onChange={event => updateSchedule({ ...draft, enabled: event.target.checked })} />
            <span><strong className="block text-sm text-indigo-900">Activar rutina lineal al guardar</strong><span className="text-sm text-indigo-800">El horario solo se aplica cuando un adulto lo activa y guarda. Puedes prepararlo sin cambiar la experiencia actual.</span></span>
          </label>
        </fieldset>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="routine-calendar-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="routine-calendar-title" className="font-semibold text-slate-900">Calendario iCalendar</h3>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BUTTON} onClick={() => setCalendarConfigOpen(true)}>{isConfigured ? 'Cambiar calendario' : 'Conectar calendario'}</button>
            <button type="button" className={BUTTON} disabled={!isConfigured || refreshing || calendar.loading} onClick={() => void refreshCalendar()}>{refreshing || calendar.loading ? 'Actualizando…' : 'Actualizar eventos'}</button>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600">Vincula una tarea al inicio o al final de un evento, con minutos de ajuste. Su duración se conserva. La tienda mantiene sus horas guardadas aunque el evento mueva una tarea.</p>
        <p className="mt-2 text-sm text-slate-600">Para exigir una tarea completada antes de canjear, configura los requisitos del premio. El servidor comprueba las horas de tienda y sus categorías; la secuencia del calendario se resuelve en este dispositivo.</p>
        <p className="mt-2 text-sm text-slate-600">La conexión o importación del calendario se guarda por perfil en este dispositivo. Guardar la rutina no comparte ese calendario con otros dispositivos. Si falta el evento o falla el feed, se usa el horario manual de respaldo.</p>
        <p className="mt-2 text-sm text-slate-600">Exportar .ics crea una copia de los próximos 28 días para importarla en tu calendario. Los cambios requieren volver a exportar; no hay sincronización bidireccional.</p>
        <p className={`mt-3 text-sm ${calendar.error || refreshError ? 'text-amber-800' : 'text-slate-600'}`} role="status">
          {calendar.error || refreshError ? `No pudimos actualizar el calendario: ${calendar.error || refreshError}. Se aplicará el horario de respaldo.` : calendar.loading ? 'Cargando calendario…' : isConfigured ? `${relatedEvents.length} eventos disponibles entre hoy y los próximos 7 días.` : 'Sin calendario conectado. Puedes usar horarios manuales.'}
        </p>
        {isConfigured && !calendar.loading && !calendar.error && !relatedEvents.length && <p className="mt-2 text-sm text-slate-500">Comprueba que el calendario tenga eventos en esos días y pulsa Actualizar eventos.</p>}
      </section>

      <section aria-labelledby="routine-steps-title">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h3 id="routine-steps-title" className="font-semibold text-slate-900">Orden de la rutina</h3><p className="text-sm text-slate-500">Las flechas cambian la secuencia; las horas definen cuándo está disponible cada paso. Los pasos vencidos dejan avanzar al siguiente sin marcarse como completados.</p></div>
          <button type="button" className={BUTTON} disabled={busy || loadingTasks || tasksFailed} onClick={importTasks}>Usar tareas actuales</button>
        </div>
        {(tasksFailed || categoriesFailed) && <p role="alert" className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">No se pudieron cargar las tareas o categorías. Recarga el panel antes de guardar para verificar las referencias.</p>}
        {!draft.blocks.length && <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white px-6 py-10 text-center text-slate-600">Empieza con tus tareas actuales o añade el primer paso. Después intercala los momentos de tienda.</div>}
        <ol className="space-y-4">
          {draft.blocks.map((block, index) => (
            <li key={block.id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <fieldset disabled={busy}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-800">{index + 1}</span><span className="text-sm font-semibold text-slate-800">{block.kind === 'task' ? 'Tarea' : block.kind === 'incentive' ? 'Bloque de incentivos' : 'Momento de tienda'}</span></div>
                  <div className="flex gap-1">
                    <button type="button" className={BUTTON} disabled={index === 0} onClick={() => moveBlock(index, -1)} aria-label={`Subir paso ${index + 1}`}>↑</button>
                    <button type="button" className={BUTTON} disabled={index === draft.blocks.length - 1} onClick={() => moveBlock(index, 1)} aria-label={`Bajar paso ${index + 1}`}>↓</button>
                    <button type="button" className={`${BUTTON} text-red-700`} onClick={() => updateSchedule({ ...draft, blocks: draft.blocks.filter(item => item.id !== block.id) })} aria-label={`Eliminar paso ${index + 1}`}>Eliminar</button>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-medium text-slate-700">Título
                    <input className={`${FIELD} mt-1`} value={block.title} maxLength={160} onChange={event => updateBlock(block.id, { title: event.target.value })} />
                  </label>
                  {block.kind === 'task' && <label className="text-sm font-medium text-slate-700">Tarea asociada
                    <select className={`${FIELD} mt-1`} value={block.taskId || ''} onChange={event => {
                      const task = tasks.find(item => item.id === event.target.value);
                      updateBlock(block.id, { taskId: task?.id, title: task?.name || block.title });
                    }}>
                      <option value="">Selecciona una tarea</option>
                      {block.taskId && !tasks.some(task => task.id === block.taskId) && <option value={block.taskId}>Tarea eliminada ({block.taskId})</option>}
                      {tasks.map(task => <option key={task.id} value={task.id} disabled={draft.blocks.some(other => other.id !== block.id && other.taskId === task.id && other.daysOfWeek.some(day => block.daysOfWeek.includes(day)))}>{task.emoji} {task.name}{task.active === false ? ' (inactiva)' : ''}</option>)}
                    </select>
                  </label>}
                  {block.kind !== 'task' && (() => {
                    const isIncentive = block.kind === 'incentive';
                    const options = isIncentive ? incentiveCategories : categories;
                    return <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm font-medium text-slate-700">{isIncentive ? 'Categorías de incentivo que se ofrecen en este bloque' : 'Categorías que se abren en este momento'}</legend>
                    <div className="flex flex-wrap gap-2">
                      {options.map(category => <label key={category.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${block.categoryIds?.includes(category.id) ? 'border-emerald-400 bg-emerald-50 text-emerald-900' : 'border-slate-200 text-slate-700'}`}>
                        <input type="checkbox" checked={block.categoryIds?.includes(category.id) || false} onChange={event => updateBlock(block.id, { categoryIds: event.target.checked ? [...(block.categoryIds || []), category.id] : block.categoryIds?.filter(id => id !== category.id) })} />{category.emoji} {category.name}
                      </label>)}
                    </div>
                    {!options.length && <p className="text-sm text-amber-800">{isIncentive ? 'Crea primero una categoría de incentivos en Categorías.' : 'Crea primero una categoría de tienda en Categorías.'}</p>}
                    {block.categoryIds?.some(id => !options.some(category => category.id === id)) && <p className="mt-2 text-sm text-red-700">Este paso tiene categorías eliminadas. Vuelve a seleccionarlas.</p>}
                    <p className="mt-2 text-xs text-slate-500">{isIncentive ? 'Chichi ve las tareas de incentivo de estas categorías y las completa ahí mismo para ganar monedas.' : 'Se abren los premios asociados a estas categorías; sus requisitos, saldo y límites siguen vigentes.'}</p>
                  </fieldset>;
                  })()}
                  <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm font-medium text-slate-700">Días de la semana</legend><div className="flex flex-wrap gap-2">
                    {DAYS.map((day, dayIndex) => <label key={day} className={`cursor-pointer rounded-lg border px-2 py-2 text-sm ${block.daysOfWeek.includes(dayIndex + 1) ? 'border-indigo-400 bg-indigo-50 text-indigo-900' : 'border-slate-200 text-slate-600'}`}><input className="mr-1.5" type="checkbox" checked={block.daysOfWeek.includes(dayIndex + 1)} onChange={event => updateBlock(block.id, { daysOfWeek: event.target.checked ? [...block.daysOfWeek, dayIndex + 1].sort((a, b) => a - b) : block.daysOfWeek.filter(value => value !== dayIndex + 1) })} />{day}</label>)}
                  </div></fieldset>
                  <label className="text-sm font-medium text-slate-700">{block.calendarLink ? 'Inicio de respaldo' : 'Hora de inicio'}<input type="time" required className={`${FIELD} mt-1`} value={block.startTime} onChange={event => updateBlock(block.id, { startTime: event.target.value })} /></label>
                  <label className="text-sm font-medium text-slate-700">{block.calendarLink ? 'Final de respaldo' : 'Hora final'}<input type="time" required className={`${FIELD} mt-1`} value={block.endTime} onChange={event => updateBlock(block.id, { endTime: event.target.value })} /></label>
                  {block.kind === 'task' && <div className="rounded-xl bg-slate-50 p-3 sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700">Vincular a evento de iCalendar
                      <select className={`${FIELD} mt-1`} value={block.calendarLink?.uid || ''} onChange={event => {
                        const selected = relatedEvents.find(item => item.originalEventId === event.target.value);
                        updateBlock(block.id, { calendarLink: selected ? { uid: selected.originalEventId, title: selected.name, anchor: block.calendarLink?.anchor || 'start', offsetMinutes: block.calendarLink?.offsetMinutes || 0, onMissing: block.calendarLink?.onMissing } : undefined });
                      }}>
                        <option value="">Sin enlace · usar horas manuales</option>
                        {block.calendarLink && !relatedEvents.some(event => event.originalEventId === block.calendarLink?.uid) && <option value={block.calendarLink.uid}>{block.calendarLink.title} (sin evento en los próximos 7 días)</option>}
                        {relatedEvents.map(event => <option key={event.originalEventId} value={event.originalEventId}>{event.name} · {event.date} {event.startTime}</option>)}
                      </select>
                    </label>
                    {block.calendarLink && <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="text-sm text-slate-700">Tomar como referencia<select className={`${FIELD} mt-1`} value={block.calendarLink.anchor} onChange={event => updateBlock(block.id, { calendarLink: { ...block.calendarLink!, anchor: event.target.value as 'start' | 'end' } })}><option value="start">Inicio del evento</option><option value="end">Final del evento</option></select></label>
                      <label className="text-sm text-slate-700 sm:col-span-2">Si el evento se cancela ese día<select className={`${FIELD} mt-1`} value={block.calendarLink.onMissing || 'fallback'} onChange={event => updateBlock(block.id, { calendarLink: { ...block.calendarLink!, onMissing: event.target.value as 'fallback' | 'skip' } })}><option value="fallback">Mantener el paso en su horario de respaldo</option><option value="skip">Omitir el paso ese día</option></select><span className="mt-1 block text-xs text-slate-500">Solo aplica cuando el calendario cargó bien. Si el calendario no responde, el paso se mantiene.</span></label>
                      <label className="text-sm text-slate-700">Ajuste en minutos<input type="number" step={1} min={-1440} max={1440} className={`${FIELD} mt-1`} value={block.calendarLink.offsetMinutes} onChange={event => updateBlock(block.id, { calendarLink: { ...block.calendarLink!, offsetMinutes: event.target.value === '' ? 0 : Number(event.target.value) } })} /><span className="mt-1 block text-xs text-slate-500">Negativo: antes del evento. Positivo: después.</span></label>
                    </div>}
                  </div>}
                </div>
              </fieldset>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={BUTTON} disabled={busy || loadingTasks || tasksFailed} onClick={() => addBlock('task')}>+ Añadir tarea</button>
          <button type="button" className={BUTTON} disabled={busy || loadingCategories || categoriesFailed} onClick={() => addBlock('shop')}>+ Añadir momento de tienda</button>
          <button type="button" className={BUTTON} disabled={busy} onClick={() => addBlock('incentive')}>+ Añadir bloque de incentivos</button>
        </div>
      </section>

      {showErrors && errors.length > 0 && <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert"><p className="font-semibold">Revisa el horario antes de continuar:</p><ul className="mt-2 list-inside list-disc">{errors.map((error, index) => <li key={index}>{error}</li>)}</ul></div>}
      {remoteChanged && <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="alert">Otro adulto guardó una versión más reciente. Tus cambios siguen visibles. Puedes exportarlos o usar «Recargar guardado» para elegir descartar este borrador y cargar la última versión.</div>}
      {saveError && <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">{saveError}<p className="mt-1">Tus cambios no se han descartado. Si hay un conflicto de revisión, recarga el horario guardado para resolverlo.</p></div>}
      {feedback && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900" role="status">{feedback}</p>}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-lg">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON} disabled={busy} onClick={exportCalendar}>Exportar .ics · 28 días</button>
          <button type="button" className={BUTTON} disabled={busy || routine.isFetching} onClick={() => void reload()}>{routine.isFetching ? 'Cargando…' : 'Recargar guardado'}</button>
        </div>
        <button type="button" className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50" disabled={busy || !dirty || !!remoteChanged || tasksFailed || categoriesFailed} onClick={() => void save()}>{busy ? 'Guardando…' : draft.enabled ? 'Guardar y activar' : 'Guardar borrador'}</button>
      </div>
      {calendarConfigOpen && <CalendarConfig isOpen onClose={() => setCalendarConfigOpen(false)} />}
    </div>
  );
}

export function RoutineScheduleEditor() {
  const { user, betterAuthSession } = useAuth();
  const identity = `${betterAuthSession?.user.id || ''}:${user?.id || ''}:${user?.childId || ''}`;
  return <ICSCalendarProvider key={identity}><RoutineScheduleForm /></ICSCalendarProvider>;
}

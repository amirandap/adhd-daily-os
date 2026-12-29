import type { Task } from '../../models';
import { formatClock12h } from '../../utils/timeHelpers';
import { ReadAloudButton, TaskGlyph } from '../ui';
import { joinSpeechParts } from '../../utils/speech';
import { StepTimeCue } from './StepTimeCue';
import type { RoutineBlock } from '../../types/routine';
import type { ResolvedRoutineBlock } from '../../services/routineSchedule';

interface LinearRoutineProps {
  name: string;
  timeZone: string;
  blocks: ResolvedRoutineBlock[];
  tasks: Task[];
  calendarNotice?: string;
  onTaskClick: (taskId: string) => void;
  onOpenShop: (block: RoutineBlock) => void;
  onSkipShop: (blockId: string) => void;
  canOpenShop: (blockId: string) => boolean;
  busy?: boolean;
  error?: string | null;
  shopHasPurchase?: boolean;
}

export function LinearRoutine({
  name, timeZone, blocks, tasks, calendarNotice,
  onTaskClick, onOpenShop, onSkipShop, canOpenShop, busy, error, shopHasPurchase,
}: LinearRoutineProps) {
  const active = blocks.find(item => item.status === 'current')
    ?? blocks.find(item => item.status === 'waiting' || item.status === 'upcoming');
  const activeIndex = active ? blocks.indexOf(active) : -1;
  const next = blocks.slice(activeIndex + 1).find(item =>
    item.status !== 'completed' && item.status !== 'expired');
  const completed = blocks.filter(item => item.status === 'completed').length;
  const expired = blocks.filter(item => item.status === 'expired').length;
  const task = active?.block.taskId ? tasks.find(item => item.id === active.block.taskId) : undefined;
  const isCurrent = active?.status === 'current';
  const isShop = active?.block.kind === 'shop';
  const shopAllowed = !!active && isCurrent && canOpenShop(active.block.id);
  const time = (date: Date) => formatClock12h(date, timeZone);
  const canAct = !busy && isCurrent && (isShop ? shopAllowed : !!task && task.active !== false);

  return (
    <main className="flex-1 min-h-0 overflow-y-auto px-1 pb-5" data-section="linear-routine">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 sm:gap-5">
        <div className="px-2 pt-2">
          <div className="mb-2 flex items-center justify-between gap-3 text-sm font-semibold text-slate-600 sm:text-base">
            <p className="truncate">{name || 'Mi rutina de hoy'}</p>
            <p className="shrink-0">{completed} de {blocks.length} pasos</p>
          </div>
          <div role="progressbar" aria-label="Pasos completados de la rutina" aria-valuemin={0} aria-valuemax={Math.max(blocks.length, 1)} aria-valuenow={completed} className="h-3 overflow-hidden rounded-full bg-white shadow-inner">
            <div className="h-full rounded-full bg-teal-500 transition-all duration-500" style={{ width: `${blocks.length ? completed / blocks.length * 100 : 0}%` }} />
          </div>
        </div>

        <section aria-live="polite" aria-atomic="true" className="rounded-4xl border-2 border-white bg-white p-6 text-center shadow-xl shadow-purple-100/70 sm:p-10">
          {active ? (
            <>
              <p className={`mb-4 text-sm font-bold uppercase tracking-widest ${isCurrent ? 'text-teal-700' : 'text-slate-500'}`}>
                {isCurrent ? 'Ahora' : 'Mi próximo paso'} · {activeIndex + 1} de {blocks.length}
              </p>
              <TaskGlyph emoji={isShop ? '🏪' : task?.emoji} name={isShop ? undefined : active.block.title} className="mb-5" />
              <div className="flex items-center justify-center gap-3">
                <h1 className="text-3xl font-extrabold leading-tight text-slate-800 sm:text-5xl">{active.block.title}</h1>
                <ReadAloudButton text={joinSpeechParts(active.block.title, task?.description)} />
              </div>
              <p className="mt-4 text-lg font-semibold text-slate-500">
                {time(active.start)} – {time(active.end)}
              </p>
              <StepTimeCue blockId={active.block.id} start={active.start} end={active.end} isCurrent={isCurrent} nextTitle={next?.block.title} />
              {task?.description && <p lang="es" className="mx-auto mt-4 max-w-[60ch] text-lg leading-normal text-slate-600">{task.description}</p>}
              {isCurrent && !isShop && task && task.coins > 0 && <p className="mt-4 text-lg font-bold text-amber-700">+{task.coins} 🪙</p>}
              {!isCurrent && <p className="mt-5 text-lg text-slate-600">Cuando sea la hora, seguimos con este paso.</p>}
              {isCurrent && !isShop && (!task || task.active === false) && <p className="mt-5 text-slate-600">Pide ayuda a un adulto para revisar esta actividad.</p>}
              {isCurrent && isShop && !shopAllowed && <p className="mt-5 text-slate-600">Estamos comprobando este espacio de tienda…</p>}
              <button
                type="button"
                disabled={!canAct}
                onClick={() => {
                  if (!active || !canAct) return;
                  if (isShop && shopHasPurchase) onSkipShop(active.block.id);
                  else if (isShop) onOpenShop(active.block);
                  else if (task) onTaskClick(task.id);
                }}
                className="mt-7 min-h-16 w-full rounded-2xl bg-teal-600 px-6 py-4 text-xl font-bold text-white shadow-lg shadow-teal-100 transition hover:bg-teal-700 focus-visible:outline-solid focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-teal-600 disabled:cursor-default disabled:bg-slate-100 disabled:text-slate-500 disabled:shadow-none sm:text-2xl"
              >
                {busy ? 'Un momento…' : !isCurrent ? `A las ${time(active.start)}` : isShop ? shopHasPurchase ? 'Seguir mi rutina' : 'Abrir mi tienda' : '¡Ya lo hice!'}
              </button>
              {isCurrent && isShop && shopAllowed && <button type="button" disabled={busy} onClick={() => shopHasPurchase ? onOpenShop(active.block) : onSkipShop(active.block.id)} className="mt-3 min-h-12 rounded-xl px-5 py-3 text-base font-semibold text-slate-600 underline decoration-slate-300 underline-offset-4 hover:bg-slate-50 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-teal-600 disabled:opacity-50">{shopHasPurchase ? 'Volver a la tienda' : 'Seguir sin premio'}</button>}
            </>
          ) : (
            <>
              <div aria-hidden="true" className="mb-5 text-8xl">{blocks.length ? '🌈' : '☀️'}</div>
              <h1 className="text-3xl font-extrabold text-slate-800 sm:text-4xl">{blocks.length ? completed === blocks.length ? '¡Terminaste tu rutina!' : 'Por hoy terminamos' : 'Hoy tienes un día libre'}</h1>
              <p className="mt-4 text-lg text-slate-600">{completed > 0 ? `Completaste ${completed} ${completed === 1 ? 'paso' : 'pasos'}. ¡Buen trabajo!` : 'Tu próximo paso aparecerá aquí cuando corresponda.'}</p>
              {expired > 0 && <p className="mt-3 text-sm text-slate-500">Un adulto puede revisar los pasos que quedaron pendientes.</p>}
            </>
          )}
        </section>

        {next && <aside className="flex items-center gap-4 rounded-2xl border border-purple-100 bg-white/70 p-4 sm:p-5" aria-label="Después">
          <span aria-hidden="true" className="text-3xl">{next.block.kind === 'shop' ? '🏪' : tasks.find(item => item.id === next.block.taskId)?.emoji || '🌟'}</span>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-500">Después · {time(next.start)}</p><p className="mt-1 text-lg font-bold text-slate-700">{next.block.title}</p></div>
          <span aria-hidden="true" className="text-2xl text-purple-300">→</span>
        </aside>}
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-center text-rose-800">{error}</p>}
        {calendarNotice && <p role="status" className="px-4 text-center text-xs leading-relaxed text-slate-500">Para un adulto: {calendarNotice}</p>}
      </div>
    </main>
  );
}

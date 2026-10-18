import { useMemo } from 'react';
import { ICSCalendarProvider } from '../context/ICSCalendarProvider';
import { useICSCalendar } from '../hooks/useICSCalendar';
import { useNow } from '../hooks/useNow';
import { cancelledRoutineBlocks, resolveRoutine } from '../services/routineSchedule';
import { LinearRoutine } from './mvp/LinearRoutine';
import type { RoutineSchedule, RoutineBlock } from '../types/routine';
import type { Task } from '../models';

interface RoutineFlowProps {
  schedule: RoutineSchedule;
  tasks: Task[];
  completedTaskIds: string[];
  completedBlockIds: string[];
  shopAccess: Array<{ blockId: string; categoryIds: string[] }>;
  onTaskClick: (taskId: string) => void;
  onOpenShop: (block: RoutineBlock) => void;
  onSkipShop: (blockId: string) => void;
  busy?: boolean;
  error?: string | null;
  shopHasPurchase?: boolean;
}

function ConnectedRoutineFlow(props: RoutineFlowProps) {
  const { state, isConfigured } = useICSCalendar();
  const now = useNow(15_000);
  // Solo con el calendario cargado sin error se puede afirmar que un evento "no existe hoy".
  const calendarReady = isConfigured && !state.error && !state.loading;
  const events = useMemo(() => (calendarReady ? state.events : []), [calendarReady, state.events]);
  const blocks = useMemo(() => resolveRoutine(
    props.schedule, events, now, props.completedTaskIds, props.completedBlockIds, calendarReady,
  ), [props.schedule, props.completedTaskIds, props.completedBlockIds, events, calendarReady, now]);
  const cancelled = useMemo(
    () => cancelledRoutineBlocks(props.schedule, events, now, calendarReady),
    [props.schedule, events, calendarReady, now],
  );
  const usesCalendar = props.schedule.blocks.some(block => !!block.calendarLink);
  const calendarNotice = !usesCalendar ? undefined
    : !isConfigured ? 'El calendario no está conectado. Se usa el horario de respaldo.'
    : state.error ? 'No se pudo actualizar el calendario. Se usa el horario de respaldo.'
    : state.loading ? 'Se está actualizando el calendario. Se usa el horario de respaldo.'
    : cancelled.length ? `El calendario canceló hoy: ${cancelled.map(item => item.title).join(', ')}. Se omite en la rutina.`
    : blocks.some(item => item.calendarMissing) ? 'Falta un evento vinculado. Ese paso usa su horario de respaldo.'
    : undefined;

  return <LinearRoutine
    name={props.schedule.name}
    timeZone={props.schedule.timeZone}
    blocks={blocks}
    tasks={props.tasks}
    calendarNotice={calendarNotice}
    onTaskClick={props.onTaskClick}
    onOpenShop={props.onOpenShop}
    onSkipShop={props.onSkipShop}
    canOpenShop={blockId => props.shopAccess.some(access => access.blockId === blockId)}
    busy={props.busy}
    error={props.error}
    shopHasPurchase={props.shopHasPurchase}
  />;
}

/** Calendar requests are mounted only while the linear schedule is enabled. */
export function RoutineFlow(props: RoutineFlowProps) {
  return <ICSCalendarProvider><ConnectedRoutineFlow {...props} /></ICSCalendarProvider>;
}

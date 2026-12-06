import { barHeight, dayName, type SummaryDay } from './summaryUtils';

/**
 * Barras simples en CSS: cada día muestra lo completado; la marca punteada es lo programado.
 * Colores calmados (índigo/gris), sin rojo. La tabla equivalente va en SummaryTab.
 */
export function SummaryChart({ days }: { days: SummaryDay[] }) {
  const max = Math.max(1, ...days.map(d => Math.max(d.completed, d.scheduled)));
  return (
    <div
      role="img"
      aria-label={`Tareas completadas por día: ${days.map(d => `${dayName(d.date)} ${d.completed}`).join(', ')}`}
      className="flex items-end gap-2 h-40"
    >
      {days.map(day => (
        <div key={day.date} className="flex-1 flex flex-col items-center justify-end h-full min-w-0">
          <span className="text-xs text-gray-600 mb-1 tabular-nums">{day.isFuture ? '' : day.completed}</span>
          <div className="relative w-full flex-1 flex items-end">
            {day.scheduled > 0 && (
              <div
                className="absolute inset-x-0 bottom-0 rounded-t-md border-2 border-dashed border-indigo-200"
                style={{ height: `${barHeight(day.scheduled, max)}%` }}
              />
            )}
            <div
              className={`relative w-full rounded-t-md ${day.isFuture ? 'bg-gray-100' : 'bg-indigo-400'}`}
              style={{ height: `${day.isFuture ? 4 : barHeight(day.completed, max)}%` }}
            />
          </div>
          <span className="text-xs text-gray-500 mt-1 capitalize">{dayName(day.date)}</span>
        </div>
      ))}
    </div>
  );
}

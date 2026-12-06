import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../services/apiFetch';
import { Button, EmptyState, ErrorState, LoadingState } from '../ui';
import { SummaryChart } from './SummaryChart';
import {
  dayName, formatPercent, formatRange, shiftWeek, shortDate,
  type SummaryTaskCount, type WeeklySummaryData,
} from './summaryUtils';

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="bg-white rounded-2xl border border-gray-200 p-4">
    <h3 className="text-sm font-semibold text-gray-700 mb-3">{title}</h3>
    {children}
  </section>
);

const Stat = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div className="bg-indigo-50 rounded-2xl p-4">
    <p className="text-xs text-indigo-700">{label}</p>
    <p className="text-2xl font-bold text-indigo-900 tabular-nums">{value}</p>
    {hint && <p className="text-xs text-indigo-700/80 mt-0.5">{hint}</p>}
  </div>
);

const TaskList = ({ items, unit, empty }: { items: SummaryTaskCount[]; unit: string; empty: string }) =>
  items.length === 0 ? (
    <p className="text-sm text-gray-500">{empty}</p>
  ) : (
    <ol className="space-y-2">
      {items.map(item => (
        <li key={item.taskId ?? item.name} className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0 truncate">{item.emoji} {item.name}</span>
          <span className="shrink-0 text-gray-600 tabular-nums">{item.count} {unit}{item.count === 1 ? '' : 's'}</span>
        </li>
      ))}
    </ol>
  );

/** Pestaña "Resumen": semana lunes–domingo de la niña, pensada para leerse con calma. */
export function SummaryTab() {
  const [week, setWeek] = useState<string | null>(null); // null = semana actual
  const [showTable, setShowTable] = useState(false);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['stats', 'weekly-summary', week],
    queryFn: () => apiFetch<WeeklySummaryData>(`/api/stats/weekly-summary${week ? `?week=${week}` : ''}`),
    staleTime: 60_000,
  });

  const nav = (
    <div className="flex items-center justify-between gap-2">
      <Button variant="secondary" size="sm" onClick={() => setWeek(shiftWeek(data!.weekStart, -1))} disabled={!data}>
        ← Semana anterior
      </Button>
      <p className="text-sm font-semibold text-gray-700" aria-live="polite">
        {data ? formatRange(data.weekStart, data.weekEnd) : 'Resumen semanal'}
      </p>
      <Button variant="secondary" size="sm" onClick={() => setWeek(shiftWeek(data!.weekStart, 1))} disabled={!data || data.days.some(d => d.isFuture)}>
        Semana siguiente →
      </Button>
    </div>
  );

  if (isLoading) return <LoadingState message="Preparando el resumen..." />;
  if (isError || !data) {
    return <ErrorState message="No pudimos cargar el resumen de la semana." onRetry={() => void refetch()} />;
  }

  const { totals } = data;
  const nothing = totals.completed === 0 && totals.coinsEarned === 0 && totals.coinsSpent === 0 && data.rewardsRedeemed.length === 0;

  return (
    <div className="space-y-4" aria-busy={isFetching}>
      {nav}

      {nothing ? (
        <EmptyState title="Sin actividad esta semana" description="Cuando haya tareas completadas o premios canjeados, los verás aquí." icon="🌱" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Tareas completadas" value={String(totals.completed)} hint={totals.scheduled > 0 ? `de ${totals.scheduled} programadas` : undefined} />
            <Stat label="Cumplimiento" value={formatPercent(totals.completionRate)} />
            <Stat label="Monedas ganadas" value={`🪙 ${totals.coinsEarned}`} hint={`gastadas: ${totals.coinsSpent}`} />
            <Stat label="Racha actual" value={`${data.streak.current} día${data.streak.current === 1 ? '' : 's'}`} hint={`mejor: ${data.streak.best}`} />
          </div>

          <Card title="Tareas por día">
            <SummaryChart days={data.days} />
            <p className="text-xs text-gray-500 mt-2">Barra sólida: completadas. Contorno punteado: programadas.</p>
            <div className="mt-2">
              <Button variant="ghost" size="sm" aria-expanded={showTable} aria-controls="summary-table" onClick={() => setShowTable(v => !v)}>
                {showTable ? 'Ocultar tabla' : 'Ver como tabla'}
              </Button>
            </div>
            <div id="summary-table" className={showTable ? 'overflow-x-auto' : 'sr-only'}>
              <table className="w-full text-sm">
                <caption className="sr-only">Tareas completadas y programadas por día</caption>
                <thead>
                  <tr className="text-left text-gray-600">
                    <th scope="col" className="py-1 pr-4">Día</th>
                    <th scope="col" className="py-1 pr-4">Completadas</th>
                    <th scope="col" className="py-1">Programadas</th>
                  </tr>
                </thead>
                <tbody>
                  {data.days.map(day => (
                    <tr key={day.date} className="border-t border-gray-100">
                      <th scope="row" className="py-1 pr-4 font-normal capitalize">{dayName(day.date)} {shortDate(day.date)}</th>
                      <td className="py-1 pr-4 tabular-nums">{day.isFuture ? '—' : day.completed}</td>
                      <td className="py-1 tabular-nums">{day.isFuture ? '—' : day.scheduled}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Para darles una mano (más omitidas)">
              <TaskList items={data.mostSkipped} unit="vez" empty="No se omitió ninguna tarea. ¡Buen trabajo!" />
            </Card>
            <Card title="Les costaron más (marcadas como difíciles)">
              <TaskList items={data.hardest} unit="vez" empty="Nada se marcó como difícil esta semana." />
            </Card>
          </div>

          <Card title="Premios canjeados">
            {data.rewardsRedeemed.length === 0 ? (
              <p className="text-sm text-gray-500">No se canjeó ningún premio esta semana.</p>
            ) : (
              <ul className="space-y-2">
                {data.rewardsRedeemed.map(r => (
                  <li key={r.name} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">🎁 {r.name}</span>
                    <span className="shrink-0 text-gray-600 tabular-nums">×{r.count} · 🪙 {r.coins}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

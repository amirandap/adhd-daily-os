import { useTimerSettings } from '../../hooks/useTimerSettings';

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} className="mt-1 h-5 w-5 accent-teal-600" />
      <span><span className="block font-semibold text-slate-900">{label}</span><span className="block text-sm text-slate-600">{hint}</span></span>
    </label>
  );
}

/** Ajustes provisionales (por dispositivo) del temporizador y los avisos de transición. */
export function TimerSettings() {
  const [settings, update] = useTimerSettings();
  return (
    <section aria-labelledby="timer-settings-title" className="rounded-2xl border border-indigo-100 bg-white p-5 sm:p-6">
      <h2 id="timer-settings-title" className="text-xl font-bold text-slate-900">Tiempo y avisos</h2>
      <p className="mt-1 text-sm text-slate-600">Se guardan en este dispositivo.</p>
      <div className="mt-3 divide-y divide-slate-100">
        <Toggle label="Temporizador visual" hint="Un círculo que se vacía muestra cuánto falta del paso actual." checked={settings.timerEnabled} onChange={value => update({ timerEnabled: value })} />
        <Toggle label="Avisos de transición" hint="Un mensaje suave 5 y 1 minuto antes de que termine el paso." checked={settings.warningsEnabled} onChange={value => update({ warningsEnabled: value })} />
      </div>
    </section>
  );
}

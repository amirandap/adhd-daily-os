import { useEffect, useState } from 'react';
import { Button, ErrorState, LoadingState } from '../ui';
import { Celebration } from '../Celebration';
import { useSensoryProfile, useSetSensoryProfile } from '../../hooks/queries/useSensoryProfile';
import { soundPlayer } from '../../utils/sounds';
import {
  setSensoryPreview,
  type SensoryLevel,
  type SensoryProfile,
} from '../../utils/sensory';

const LEVELS: { id: SensoryLevel; title: string; description: string }[] = [
  { id: 'calmo', title: 'Calmo', description: 'Sin sonidos, sin confeti, sin vibración ni animaciones. Al terminar una tarea solo aparece un ✓ y una frase corta.' },
  { id: 'normal', title: 'Normal', description: 'Sonidos suaves, confeti y celebración al completar tareas. Sin animaciones que se repitan solas.' },
  { id: 'festivo', title: 'Festivo', description: 'Todo el ambiente de fiesta: sonidos, confeti, celebraciones y animaciones que se repiten.' },
];

const TOGGLES: { key: Exclude<keyof SensoryProfile, 'level'>; label: string; hint: string }[] = [
  { key: 'sounds', label: 'Sonidos', hint: 'Melodías al completar tareas, canjear premios o equivocarse.' },
  { key: 'confetti', label: 'Confeti', hint: 'Papelitos de colores en la pantalla.' },
  { key: 'celebrations', label: 'Animaciones de celebración', hint: 'La pantalla grande con emojis volando. Apagada, se muestra solo un ✓.' },
  { key: 'haptics', label: 'Vibración', hint: 'Una vibración corta en tablets y celulares que la tengan.' },
  { key: 'largeText', label: 'Texto grande', hint: 'Letras más grandes y más espacio entre líneas en toda la app.' },
];

const same = (a: SensoryProfile, b: SensoryProfile) =>
  a.level === b.level && TOGGLES.every(({ key }) => a[key] === b[key]);

export function SensoryTab() {
  const { profile: saved, isLoading, isError, refetch } = useSensoryProfile();
  const save = useSetSensoryProfile();
  const [draft, setDraft] = useState<SensoryProfile | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const current = draft ?? saved;
  const dirty = draft !== null && !same(draft, saved);

  useEffect(() => () => setSensoryPreview(null), []);

  if (isLoading) return <LoadingState message="Cargando perfil sensorial..." />;
  if (isError) return <ErrorState message="No se pudo cargar el perfil sensorial." onRetry={() => void refetch()} />;

  const update = (patch: Partial<SensoryProfile>) => setDraft({ ...current, ...patch });

  const runPreview = () => {
    setSensoryPreview(current);
    soundPlayer.playTaskComplete();
    setCelebrating(true);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <header>
        <h2 className="text-xl font-bold text-gray-800">Control sensorial</h2>
        <p className="text-sm text-gray-600">
          Elige cuánta estimulación tiene la app para esta niña. Si el dispositivo tiene activado
          “reducir movimiento”, la app siempre se mantiene en lo más calmado.
        </p>
      </header>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold text-gray-700">Nivel de estimulación</legend>
        {LEVELS.map(({ id, title, description }) => (
          <label
            key={id}
            className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border-2 p-3 ${current.level === id ? 'border-indigo-600 bg-indigo-50' : 'border-gray-200 bg-white'}`}
          >
            <input
              type="radio"
              name="sensory-level"
              value={id}
              checked={current.level === id}
              onChange={() => update({ level: id })}
              className="mt-1 h-5 w-5"
            />
            <span>
              <span className="block font-semibold text-gray-800">{title}</span>
              <span className="block text-sm text-gray-600">{description}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <section aria-labelledby="sensory-toggles" className="space-y-2">
        <h3 id="sensory-toggles" className="text-sm font-semibold text-gray-700">Ajustes individuales</h3>
        {current.level === 'calmo' && (
          <p className="text-sm text-gray-500">En nivel Calmo, sonidos, confeti, celebraciones y vibración quedan apagados.</p>
        )}
        {TOGGLES.map(({ key, label, hint }) => {
          const on = current[key];
          const labelId = `sensory-${key}`;
          return (
            <div key={key} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3">
              <div>
                <div id={labelId} className="font-semibold text-gray-800">{label}</div>
                <div className="text-sm text-gray-600">{hint}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-labelledby={labelId}
                onClick={() => update({ [key]: !on })}
                className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? 'bg-indigo-600' : 'bg-gray-300'}`}
              >
                <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow-sm transition-all ${on ? 'left-7' : 'left-1'}`} />
              </button>
            </div>
          );
        })}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={runPreview} disabled={celebrating}>Probar celebración</Button>
        <Button onClick={() => draft && save.mutate(draft, { onSuccess: () => setDraft(null) })} disabled={!dirty} loading={save.isPending}>
          Guardar
        </Button>
        {dirty && <Button variant="ghost" onClick={() => setDraft(null)}>Descartar</Button>}
        {save.isError && <p role="alert" className="text-sm text-red-600">No se pudo guardar. Revisa la conexión e intenta de nuevo.</p>}
        {save.isSuccess && !dirty && <p role="status" className="text-sm text-green-700">Guardado.</p>}
      </div>

      <Celebration
        isVisible={celebrating}
        onComplete={() => { setCelebrating(false); setSensoryPreview(null); }}
      />
    </div>
  );
}

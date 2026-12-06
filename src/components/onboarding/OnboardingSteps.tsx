import { useState } from 'react';
import { Button, Field } from '../ui';
import {
  EMOJI_CHOICES, MAX_CHILD_NAME, PIN_LENGTH, sanitizePin, validateChildName, validatePin,
} from './onboardingLogic';
import type { OnboardingTemplate } from '../../hooks/queries/useOnboarding';

export const INPUT_CLASS =
  'w-full min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-base text-slate-900 ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

interface NavProps {
  busy: boolean;
  onBack?: () => void;
}

function Nav({ busy, onBack, submitLabel }: NavProps & { submitLabel: string }) {
  return (
    <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
      {onBack ? <Button variant="ghost" onClick={onBack} disabled={busy}>Atrás</Button> : <span />}
      <Button type="submit" loading={busy}>{submitLabel}</Button>
    </div>
  );
}

export function ChildStep({ initialName, initialEmoji, onSubmit, onBack, busy }: NavProps & {
  initialName: string; initialEmoji: string; onSubmit: (name: string, emoji: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [emoji, setEmoji] = useState(initialEmoji);
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      onSubmit={e => {
        e.preventDefault();
        const err = validateChildName(name);
        setError(err ?? undefined);
        if (!err) onSubmit(name.trim(), emoji);
      }}
    >
      <Field label="¿Cómo se llama?" error={error}>
        <input
          className={INPUT_CLASS} value={name} maxLength={MAX_CHILD_NAME} autoComplete="off"
          onChange={e => setName(e.target.value)} autoFocus
        />
      </Field>
      <fieldset className="mt-5">
        <legend className="mb-2 text-sm font-semibold text-gray-700">Elige un emoji</legend>
        <div className="grid grid-cols-4 gap-2 min-[360px]:grid-cols-6">
          {EMOJI_CHOICES.map(e => (
            <Button key={e} variant="toggle" aria-pressed={emoji === e} onClick={() => setEmoji(e)} className="text-2xl">
              {e}
            </Button>
          ))}
        </div>
      </fieldset>
      <Nav busy={busy} onBack={onBack} submitLabel="Continuar" />
    </form>
  );
}

export function TemplateStep({ templates, initial, onSubmit, onBack, busy }: NavProps & {
  templates: OnboardingTemplate[]; initial: string; onSubmit: (id: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form onSubmit={e => { e.preventDefault(); onSubmit(value); }}>
      <fieldset>
        <legend className="mb-3 text-sm font-semibold text-gray-700">¿Con qué quieres empezar?</legend>
        <div className="flex flex-col gap-3">
          {templates.map(t => (
            <label
              key={t.id}
              className="flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500"
            >
              <input
                type="radio" name="template" value={t.id} checked={value === t.id}
                onChange={() => setValue(t.id)} className="mt-1 h-5 w-5 accent-indigo-600"
              />
              <span>
                <span className="block font-semibold text-slate-900">{t.name}</span>
                <span className="block text-sm text-slate-600">{t.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 text-sm text-slate-600">Todo se puede cambiar después desde el panel de administración.</p>
      <Nav busy={busy} onBack={onBack} submitLabel="Crear perfil" />
    </form>
  );
}

export function PinStep({ label, hint, forbidden, onSubmit, onBack, busy, serverError, submitLabel, secret }: NavProps & {
  label: string; hint: string; forbidden?: string; serverError?: string; submitLabel: string; secret: boolean;
  onSubmit: (pin: string) => void;
}) {
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string>();
  const shown = error ?? serverError;
  const type = secret ? 'password' : 'text';
  const common = { className: INPUT_CLASS, inputMode: 'numeric' as const, pattern: '[0-9]*', maxLength: PIN_LENGTH, autoComplete: 'off' };
  return (
    <form
      noValidate
      onSubmit={e => {
        e.preventDefault();
        const err = validatePin(pin, confirm, forbidden);
        setError(err ?? undefined);
        if (!err) onSubmit(pin);
      }}
    >
      <p className="mb-4 text-sm text-slate-600">{hint}</p>
      <div className="flex flex-col gap-4">
        <Field label={label}>
          <input {...common} type={type} value={pin} onChange={e => setPin(sanitizePin(e.target.value))} autoFocus />
        </Field>
        <Field label="Repite el PIN" error={shown}>
          <input {...common} type={type} value={confirm} onChange={e => setConfirm(sanitizePin(e.target.value))} />
        </Field>
      </div>
      <Nav busy={busy} onBack={onBack} submitLabel={submitLabel} />
    </form>
  );
}

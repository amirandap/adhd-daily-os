import { Plus, Trash2 } from 'lucide-react';
import type { UnlockWindow } from '../../models/interfaces';
import { Button, IconButton } from '../ui';

const DAY_LABELS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: 'L' },
  { value: 2, label: 'M' },
  { value: 3, label: 'X' },
  { value: 4, label: 'J' },
  { value: 5, label: 'V' },
  { value: 6, label: 'S' },
  { value: 7, label: 'D' },
];

interface RewardWindowsEditorProps {
  windows: UnlockWindow[];
  onChange: (windows: UnlockWindow[]) => void;
}

/** Editor de reglas de ventana horaria. Sin días marcados = todos los días. */
export function RewardWindowsEditor({ windows, onChange }: RewardWindowsEditorProps) {
  const update = (index: number, patch: Partial<UnlockWindow>) =>
    onChange(windows.map((w, i) => (i === index ? { ...w, ...patch } : w)));

  const toggleDay = (index: number, day: number) => {
    const current = windows[index].days ?? [];
    const days = current.includes(day) ? current.filter(d => d !== day) : [...current, day].sort();
    update(index, { days: days.length ? days : undefined });
  };

  return (
    <div className="border border-blue-200 rounded-lg p-3 bg-blue-50">
      <p className="text-xs font-semibold text-blue-700 mb-2">
        🕒 Ventanas de desbloqueo (sin reglas = siempre disponible)
      </p>
      <div className="space-y-2">
        {windows.map((w, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 bg-white rounded-sm p-2 border border-blue-100">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Días que aplica la regla">
              {DAY_LABELS.map(({ value, label }) => (
                <Button
                  key={value}
                  variant="toggle"
                  size="sm"
                  className="h-11! w-11! rounded-full! px-0!"
                  aria-pressed={w.days?.includes(value) ?? false}
                  onClick={() => toggleDay(i, value)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <label className="text-xs text-gray-600 flex items-center gap-1">
              Desde
              <input
                type="time"
                value={w.from ?? ''}
                onChange={(e) => update(i, { from: e.target.value || undefined })}
                className="border border-gray-300 rounded-sm px-2 min-h-11 text-sm"
              />
            </label>
            <label className="text-xs text-gray-600 flex items-center gap-1">
              Hasta
              <input
                type="time"
                value={w.until ?? ''}
                onChange={(e) => update(i, { until: e.target.value || undefined })}
                className="border border-gray-300 rounded-sm px-2 min-h-11 text-sm"
              />
            </label>
            <IconButton label="Quitar regla" tone="danger" className="ml-auto" onClick={() => onChange(windows.filter((_, j) => j !== i))}>
              <Trash2 size={14} aria-hidden="true" />
            </IconButton>
          </div>
        ))}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="mt-2 text-blue-700"
        leftIcon={<Plus size={14} aria-hidden="true" />}
        onClick={() => onChange([...windows, { from: '14:00' }])}
      >
        Agregar regla
      </Button>
    </div>
  );
}

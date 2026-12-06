import { useState } from 'react';
import { Button } from '../ui';
import type { FC } from 'react';

interface CategoryRenameFormProps {
  name: string;
  emoji: string;
  /** Guarda el nombre y el ícono; si lanza, el mensaje se muestra y el formulario sigue abierto. */
  onSave: (name: string, emoji: string) => Promise<void>;
  onCancel: () => void;
}

/** Edita el nombre y el ícono de una categoría en su propia tarjeta (el id no cambia, así que nada queda huérfano). */
export const CategoryRenameForm: FC<CategoryRenameFormProps> = ({ name, emoji, onSave, onCancel }) => {
  const [draftName, setDraftName] = useState(name);
  const [draftEmoji, setDraftEmoji] = useState(emoji);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = draftName.trim().length > 0 && draftEmoji.trim().length > 0;

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(draftName.trim(), draftEmoji.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo renombrar la categoría.');
      setSaving(false);
    }
  };

  return (
    <form
      className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
      onClick={event => event.stopPropagation()}
      onSubmit={event => { event.preventDefault(); void submit(); }}
      onKeyDown={event => { if (event.key === 'Escape') onCancel(); }}
    >
      <input aria-label="Ícono de la categoría" value={draftEmoji} onChange={event => setDraftEmoji(event.target.value)} maxLength={4} className="w-14 rounded-lg border border-slate-300 px-2 py-1.5 text-center text-lg" />
      <input aria-label="Nombre de la categoría" value={draftName} onChange={event => setDraftName(event.target.value)} maxLength={60} autoFocus className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
      <Button type="submit" variant="success" size="sm" disabled={!valid || saving}>
        {saving ? 'Guardando…' : 'Guardar'}
      </Button>
      <Button variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
        Cancelar
      </Button>
      {error && <p role="alert" className="w-full text-sm text-red-600">{error}</p>}
    </form>
  );
};

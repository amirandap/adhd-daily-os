import { IconButton } from './IconButton';
import { useSpeech } from '../../hooks/useSpeech';

interface ReadAloudButtonProps {
  text: string;
  /** Preferencia sensorial "lectura en voz alta" (por defecto activada). */
  enabled?: boolean;
  className?: string;
}

/** Botón "Escuchar": lee el texto; un segundo toque lo detiene. Se oculta si no hay TTS. */
export function ReadAloudButton({ text, enabled = true, className = '' }: ReadAloudButtonProps) {
  const { isSupported, speaking, speak, stop } = useSpeech();
  if (!enabled || !isSupported || !text.trim()) return null;
  return (
    <IconButton
      label={speaking ? 'Detener' : 'Escuchar'}
      aria-pressed={speaking}
      onClick={(e) => { e.stopPropagation(); if (speaking) stop(); else speak(text); }}
      className={`h-12! w-12! text-2xl ${speaking ? 'bg-teal-100 text-teal-700 ring-2 ring-teal-500 animate-pulse' : 'bg-slate-100 text-slate-700'} ${className}`}
    >
      <span aria-hidden="true">{speaking ? '⏹️' : '🔊'}</span>
    </IconButton>
  );
}

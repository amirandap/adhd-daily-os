export interface VoiceLike { lang: string; name: string; localService?: boolean }

const PREFERRED = ['es-do', 'es-mx', 'es-us', 'es-es'];

/** Elige la mejor voz en español: es-DO > es-MX > es-US > es-ES > cualquier es-*. */
export function pickSpanishVoice<T extends VoiceLike>(voices: readonly T[]): T | null {
  const es = voices.filter(v => /^es([-_]|$)/i.test(v.lang));
  if (!es.length) return null;
  for (const pref of PREFERRED) {
    const matches = es.filter(v => v.lang.toLowerCase().replace('_', '-') === pref);
    if (matches.length) return matches.find(v => v.localService) ?? matches[0];
  }
  return es.find(v => v.localService) ?? es[0];
}

/** Une partes de texto no vacías en una sola frase para leer. */
export function joinSpeechParts(...parts: Array<string | null | undefined>): string {
  return parts.map(p => (p ?? '').trim()).filter(Boolean).join('. ');
}

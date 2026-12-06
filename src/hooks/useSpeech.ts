import { useCallback, useEffect, useRef, useState } from 'react';
import { pickSpanishVoice } from '../utils/speech';

const supported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

/** Lectura en voz alta con la voz del dispositivo (sin red). */
export function useSpeech() {
  const isSupported = supported();
  const [speaking, setSpeaking] = useState(false);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const tokenRef = useRef(0);

  useEffect(() => {
    if (!isSupported) return;
    const synth = window.speechSynthesis;
    const tokens = tokenRef;
    const load = () => { voiceRef.current = pickSpanishVoice(synth.getVoices()); };
    load();
    synth.addEventListener?.('voiceschanged', load);
    return () => {
      synth.removeEventListener?.('voiceschanged', load);
      tokens.current += 1;
      synth.cancel();
    };
  }, [isSupported]);

  const stop = useCallback(() => {
    if (!isSupported) return;
    tokenRef.current++;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [isSupported]);

  const speak = useCallback((text: string) => {
    if (!isSupported || !text.trim()) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const token = ++tokenRef.current;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voiceRef.current?.lang ?? 'es-MX';
    if (voiceRef.current) u.voice = voiceRef.current;
    u.rate = 0.9;
    const done = () => { if (tokenRef.current === token) setSpeaking(false); };
    u.onend = done;
    u.onerror = done;
    setSpeaking(true);
    synth.speak(u);
  }, [isSupported]);

  return { isSupported, speaking, speak, stop };
}

import { useEffect, useRef } from 'react';
import { ApiClient } from '../core/services/api.service';
import { Logger } from '../utils/logger';
import { isEmbedSession } from '../services/embedSession';

const STORAGE_KEY = 'chichirutinas_browser_fingerprint';

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for non-secure contexts (HTTP over LAN)
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getOrCreateFingerprint(): string {
  let fp = localStorage.getItem(STORAGE_KEY);
  if (!fp) {
    fp = generateUUID();
    localStorage.setItem(STORAGE_KEY, fp);
  }
  return fp;
}

function collectSessionData() {
  const screen = window.screen;
  const orientationType = screen.orientation?.type ?? '';

  return {
    fingerprint: getOrCreateFingerprint(),
    userAgent: navigator.userAgent,
    screenWidth: screen.width,
    screenHeight: screen.height,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
    orientation: orientationType.includes('portrait') ? 'portrait' : 'landscape',
    touchSupport: 'ontouchstart' in window || navigator.maxTouchPoints > 0,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  };
}

export function useBrowserSession() {
  const sent = useRef(false);

  useEffect(() => {
    // El iframe de solo lectura de HA no reporta sesiones (es un POST).
    if (isEmbedSession()) return;

    // El reporte inicial se envía una sola vez; los listeners se re-adjuntan en
    // cada montaje (StrictMode ejecuta cleanup y vuelve a montar el efecto).
    if (!sent.current) {
      sent.current = true;
      ApiClient.post('/api/browser-sessions', collectSessionData()).catch((err: unknown) => {
        Logger.warn('Failed to report browser session:', err);
      });
    }

    // Also report on resize/orientation change (debounced)
    let timeout: ReturnType<typeof setTimeout>;
    const handleChange = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        const updated = collectSessionData();
        ApiClient.post('/api/browser-sessions', updated).catch((err: unknown) => {
          Logger.warn('Failed to update browser session:', err);
        });
      }, 2000);
    };

    window.addEventListener('resize', handleChange);
    window.addEventListener('orientationchange', handleChange);

    return () => {
      clearTimeout(timeout);
      window.removeEventListener('resize', handleChange);
      window.removeEventListener('orientationchange', handleChange);
    };
  }, []);
}

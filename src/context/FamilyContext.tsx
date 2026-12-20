import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { apiFetch } from '../services/apiFetch';
import { ApiError } from '../core/services/api.service';
import { isEmbedSession } from '../services/embedSession';

interface FamilyChild {
  id: number;
  name: string;
  emoji?: string;
}

interface FamilyInfo {
  id: string;
  name: string;
  slug: string;
  logo?: string;
  children: FamilyChild[];
  defaultChildId: number | null;
}

interface FamilyContextValue {
  family: FamilyInfo | null;
  currentSlug: string | null;
  currentChildId: number | null;
  isLoading: boolean;
  error: string | null;
  setSlug: (slug: string) => void;
}

const FamilyContext = createContext<FamilyContextValue | null>(null);

export const FAMILY_PATH = '/api/family';
export const LAST_FAMILY_SLUG_KEY = 'chichi:lastFamilySlug';

async function fetchFamily(slug: string, signal?: AbortSignal): Promise<FamilyInfo> {
  try {
    return await apiFetch<FamilyInfo>(`${FAMILY_PATH}/${encodeURIComponent(slug)}`, { signal, retries: 1 });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) throw new Error('Familia no encontrada');
    throw new Error(err instanceof Error ? err.message : 'Error al cargar la familia');
  }
}

export function FamilyProvider({ children }: { children: ReactNode }) {
  const [family, setFamily] = useState<FamilyInfo | null>(null);
  const [currentSlug, setCurrentSlug] = useState<string | null>(
    () => (isEmbedSession() ? null : localStorage.getItem(LAST_FAMILY_SLUG_KEY))
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setSlug = (slug: string) => {
    setCurrentSlug(slug);
    // Se recuerda para que un marcador directo a /login (sin slug en la URL)
    // sepa de qué familia mostrar los niños.
    try { localStorage.setItem(LAST_FAMILY_SLUG_KEY, slug); } catch { /* modo privado */ }
  };

  useEffect(() => {
    if (!currentSlug) return;
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    fetchFamily(currentSlug, controller.signal)
      .then(f => { if (!controller.signal.aborted) setFamily(f); })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'Error al cargar la familia');
        setFamily(null);
      })
      .finally(() => { if (!controller.signal.aborted) setIsLoading(false); });
    return () => controller.abort();
  }, [currentSlug]);

  return (
    <FamilyContext.Provider value={{
      family,
      currentSlug,
      currentChildId: family?.defaultChildId ?? null,
      isLoading,
      error,
      setSlug,
    }}>
      {children}
    </FamilyContext.Provider>
  );
}

export function useFamily() {
  const ctx = useContext(FamilyContext);
  if (!ctx) throw new Error('useFamily must be used within FamilyProvider');
  return ctx;
}

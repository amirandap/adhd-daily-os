import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';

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

const API_KEY = import.meta.env.VITE_API_KEY || '';

async function fetchFamily(slug: string): Promise<FamilyInfo> {
  const res = await fetch(`/api/family/${slug}`, {
    headers: { 'X-API-Key': API_KEY }
  });
  if (!res.ok) {
    if (res.status === 404) throw new Error('Familia no encontrada');
    throw new Error('Error al cargar la familia');
  }
  return res.json();
}

export function FamilyProvider({ children }: { children: ReactNode }) {
  const [family, setFamily] = useState<FamilyInfo | null>(null);
  const [currentSlug, setCurrentSlug] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setSlug = (slug: string) => {
    setCurrentSlug(slug);
  };

  useEffect(() => {
    if (!currentSlug) return;
    setIsLoading(true);
    setError(null);
    fetchFamily(currentSlug)
      .then(f => { setFamily(f); })
      .catch(e => { setError(e.message); setFamily(null); })
      .finally(() => setIsLoading(false));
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

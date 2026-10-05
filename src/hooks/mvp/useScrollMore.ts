import { useCallback, useEffect, useState } from 'react';

const BOTTOM_TOLERANCE_PX = 8;

/**
 * Indica si un contenedor con scroll tiene más contenido por debajo.
 * Se usa para mostrar la pista visual "hay más" al final de la lista.
 * `setRef` es un callback ref porque el contenedor se monta después del loading.
 */
export function useScrollMore() {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const setRef = useCallback((node: HTMLDivElement | null) => setElement(node), []);

  useEffect(() => {
    if (!element) return;

    const update = () => {
      const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
      setHasMore(remaining > BOTTOM_TOLERANCE_PX);
    };

    update();
    element.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    Array.from(element.children).forEach(child => observer.observe(child));

    return () => {
      element.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [element]);

  return { setRef, hasMore };
}

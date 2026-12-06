import { useEffect } from 'react';
import { useSensoryProfile } from '../hooks/queries/useSensoryProfile';
import { applySensoryToDocument, setSensoryProfile, useSensoryFlags } from '../utils/sensory';

/** Sin UI: vuelca el perfil sensorial al store global y a las clases de <html>. */
export function SensorySync() {
  const { data } = useSensoryProfile();
  useEffect(() => {
    if (data) setSensoryProfile(data);
  }, [data]);
  const flags = useSensoryFlags();
  useEffect(() => { applySensoryToDocument(flags); }, [flags]);
  return null;
}

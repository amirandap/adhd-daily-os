import { CheckCircle, XCircle, Plus, SkipForward } from 'lucide-react';
import type { MatchStatus, ParseStatus } from './types';

// ─── Status UI config ─────────────────────────────────────────────────────────

export const MATCH_CFG: Record<MatchStatus, { label: string; bg: string; text: string; icon: React.ReactNode }> = {
  AUTO_MATCHED:   { label: 'Auto', bg: 'bg-green-100', text: 'text-green-800', icon: <CheckCircle size={12} /> },
  MANUAL_MATCHED: { label: 'Manual', bg: 'bg-blue-100', text: 'text-blue-800', icon: <CheckCircle size={12} /> },
  NEW_PRODUCT:    { label: 'Nuevo', bg: 'bg-orange-100', text: 'text-orange-800', icon: <Plus size={12} /> },
  UNMATCHED:      { label: 'Sin match', bg: 'bg-red-100', text: 'text-red-800', icon: <XCircle size={12} /> },
  SKIPPED:        { label: 'Omitir', bg: 'bg-gray-100', text: 'text-gray-500', icon: <SkipForward size={12} /> },
};

export const PARSE_CFG: Record<ParseStatus, { label: string; dot: string }> = {
  PENDING: { label: 'Pendiente', dot: 'bg-yellow-400' },
  PARSED:  { label: 'Parseado', dot: 'bg-green-400' },
  PARTIAL: { label: 'Parcial', dot: 'bg-orange-400' },
  ERROR:   { label: 'Error', dot: 'bg-red-500' },
};

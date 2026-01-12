/**
 * ICS Calendar Hook
 * Hook para usar el contexto del calendario ICS
 */
import { useContext } from 'react';
import { ICSCalendarContext } from '../context/ICSCalendarContext';
import type { ICSCalendarContextType } from '../context/ICSCalendarContext';

export function useICSCalendar(): ICSCalendarContextType {
  const context = useContext(ICSCalendarContext);
  if (context === undefined || context === null) {
    throw new Error('useICSCalendar debe ser usado dentro de un ICSCalendarProvider');
  }
  return context;
}
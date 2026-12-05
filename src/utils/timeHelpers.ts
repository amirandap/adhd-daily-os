/**
 * Hora en formato 12 h con AM/PM. Acepta "HH:MM" o "HH:MM:SS".
 * Ejemplo: "15:15:00" -> "3:15 PM"
 */
export function formatTime12h(time: string | null | undefined): string {
  if (!time) return '';
  const [hours, minutes] = time.split(':').map(Number);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return '';
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHours}:${String(minutes).padStart(2, '0')} ${period}`;
}

/** Hora de un instante (Date) en 12 h con AM/PM, opcionalmente en una zona horaria. */
export function formatClock12h(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone,
  }).format(date);
}

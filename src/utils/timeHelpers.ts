/**
 * Formatea una hora en formato HH:MM a formato de 12 horas AM/PM
 * Ejemplo: "15:00" -> "3:00pm"
 */
export function formatTimeToKidFriendly(time: string | null | undefined): string {
  if (!time) return '';
  
  const [hours, minutes] = time.split(':').map(Number);
  
  if (isNaN(hours) || isNaN(minutes)) return '';
  
  const period = hours >= 12 ? 'pm' : 'am';
  const displayHours = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
  
  return `${displayHours}:${String(minutes).padStart(2, '0')}${period}`;
}

/**
 * Obtiene la categoría activa según la hora actual
 */
export interface CategoryWithTime {
  id: string;
  startHour?: string | null;
  endHour?: string | null;
}

export function getCurrentActiveCategory<T extends CategoryWithTime>(
  categories: T[]
): T | undefined {
  const now = new Date();
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  
  return categories.find(cat => {
    if (!cat.startHour || !cat.endHour) return false;
    return currentTime >= cat.startHour && currentTime < cat.endHour;
  });
}

/**
 * Verifica si una hora está dentro de un rango de tiempo
 */
export function isTimeInRange(
  startHour: string | null | undefined,
  endHour: string | null | undefined
): boolean {
  if (!startHour || !endHour) return false;
  
  const now = new Date();
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  
  return currentTime >= startHour && currentTime < endHour;
}

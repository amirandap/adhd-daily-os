/** Zona horaria del hogar (`VITE_TIMEZONE`). Debe coincidir con `APP_TIMEZONE` del backend. */
export const APP_TIME_ZONE: string = import.meta.env.VITE_TIMEZONE?.trim() || 'America/Santo_Domingo';

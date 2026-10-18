-- Migration: 014_reward_unlock_windows.sql
-- Ventanas horarias de desbloqueo por premio.
--
-- rewards.unlock_windows es un arreglo JSON de reglas:
--   [{ "days": [1,2,3,4,7], "from": "14:15", "until": "20:00" }]
--   - days:  1=Lunes … 7=Domingo (mismo convenio que tasks.days_of_week).
--            Omitido/vacío = todos los días.
--   - from:  "HH:MM" inclusive. Omitido = desde las 00:00.
--   - until: "HH:MM" exclusivo. Omitido = hasta las 24:00.
-- Semántica: si ninguna regla aplica al día de hoy, el premio no tiene
-- restricción ese día. Si alguna aplica, la hora actual debe caer dentro de
-- al menos una de las que aplican. NULL o [] = sin restricción.
--
-- Ejemplos:
--   Helado, no antes de las 2:15 PM:
--     [{"from":"14:15"}]
--   YouTube, no después de las 8 PM de domingo a jueves (vie/sáb libre):
--     [{"days":[7,1,2,3,4],"until":"20:00"}]
ALTER TABLE rewards
  ADD COLUMN IF NOT EXISTS unlock_windows JSON NULL
    COMMENT 'Reglas de ventana horaria para canjear. NULL = sin restricción';

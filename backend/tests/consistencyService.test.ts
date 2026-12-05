/**
 * Tests de `src/services/consistencyService.ts` — la capa con I/O del bonus
 * por constancia. La aritmética pura vive en `services/consistency.ts` y se
 * testea aparte; acá lo que importa son las decisiones alrededor de la DB:
 *
 *   · FALLA CERRADO si la migración 008 no corrió. Sin el valor
 *     'consistency_bonus' en el ENUM de activity_log.action, MySQL en modo no
 *     estricto guarda action='' EN SILENCIO en vez de fallar — el mismo bug
 *     que documenta fix_activity_log_action_enum_missing_apply.sql. Por eso
 *     ante cualquier duda no se paga el bonus.
 *   · Idempotencia por día: descompletar y volver a completar no paga dos veces.
 *   · El día de hoy cuenta sin depender de que la fila de hoy ya sea visible.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const execute = vi.fn();

vi.mock('../src/services/database.js', () => ({
  pool: { execute: (...args: unknown[]) => execute(...args) },
}));

const {
  awardConsistencyBonus,
  getConsistencyOverview,
  loadConsistencySettings,
} = await import('../src/services/consistencyService.js');

/** Encuentra la llamada cuyo SQL matchea, para no depender del orden. */
function callMatching(pattern: RegExp): [string, unknown[]] | undefined {
  return execute.mock.calls.find(([sql]) => pattern.test(String(sql))) as
    | [string, unknown[]]
    | undefined;
}

const CHILD = 2;

beforeEach(() => {
  vi.useRealTimers();
  execute.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

// ── Config ────────────────────────────────────────────────────────────────

describe('loadConsistencySettings', () => {
  it('lee enabled y ventana desde dynamic_pricing_config', async () => {
    execute.mockResolvedValue([[{ consistency_bonus_enabled: 1, consistency_window_days: 7 }], []]);

    expect(await loadConsistencySettings(CHILD)).toEqual({ enabled: true, windowDays: 7 });
  });

  it('FALLA CERRADO si la columna no existe todavía (migración 008 sin correr)', async () => {
    // MySQL tira ER_BAD_FIELD_ERROR. Pagar el bonus igual metería filas con
    // action='' en activity_log, corruptas y silenciosas.
    execute.mockRejectedValue(Object.assign(new Error('Unknown column'), { code: 'ER_BAD_FIELD_ERROR' }));

    expect(await loadConsistencySettings(CHILD)).toEqual({ enabled: false, windowDays: 7 });
  });

  it('FALLA CERRADO si el niño no tiene fila de config', async () => {
    execute.mockResolvedValue([[], []]);

    expect((await loadConsistencySettings(CHILD)).enabled).toBe(false);
  });

  it('el flag apagado desactiva el bonus', async () => {
    execute.mockResolvedValue([[{ consistency_bonus_enabled: 0, consistency_window_days: 7 }], []]);

    expect((await loadConsistencySettings(CHILD)).enabled).toBe(false);
  });

  it('una ventana inválida cae al default de 7 días', async () => {
    execute.mockResolvedValue([[{ consistency_bonus_enabled: 1, consistency_window_days: 0 }], []]);

    expect((await loadConsistencySettings(CHILD)).windowDays).toBe(7);
  });
});

// ── Otorgar el bonus ──────────────────────────────────────────────────────

/**
 * Cablea las 3 queries del camino feliz.
 * @param priorDays  Días DISTINTOS ya completados en la ventana, sin contar hoy.
 * @param yaPagado   Si ya existe un bonus de esta tarea hoy.
 */
function wireDb(opts: {
  enabled?: boolean;
  priorDays?: number;
  yaPagado?: boolean;
}) {
  const { enabled = true, priorDays = 0, yaPagado = false } = opts;

  execute.mockImplementation(async (sql: string) => {
    if (/consistency_bonus_enabled/i.test(sql)) {
      return [[{ consistency_bonus_enabled: enabled ? 1 : 0, consistency_window_days: 7 }], []];
    }
    if (/COUNT\(\*\) AS ya_pagado/i.test(sql)) {
      return [[{ ya_pagado: yaPagado ? 1 : 0 }], []];
    }
    if (/AS ts\s+FROM activity_log/i.test(sql)) {
      // Un 'complete' por cada uno de los `priorDays` días previos (a mediodía UTC = 8 AM local).
      return [Array.from({ length: priorDays }, (_, i) => ({
        ts: new Date(Date.now() - (i + 1) * 86_400_000).toISOString().slice(0, 10) + ' 16:00:00',
      })), []];
    }
    if (/INSERT INTO activity_log/i.test(sql)) {
      return [{ affectedRows: 1, insertId: 99 }, []];
    }
    return [[], []];
  });
}

const award = (daysOfWeek: string | null = null) =>
  awardConsistencyBonus({
    childId: CHILD,
    taskId: 'cepillarse-dientes',
    taskName: 'Cepillarse los dientes',
    daysOfWeek,
  });

describe('awardConsistencyBonus', () => {
  it('cuenta el día de hoy sin depender de filas previas visibles', async () => {
    // La fila de 'complete' puede no estar visible todavía. Si contáramos
    // desde la DB, hoy podría no estar todavía. Se cuentan los días PREVIOS
    // y se suma 1 por el de hoy.
    wireDb({ priorDays: 6 }); // 6 previos + hoy = 7/7 → semana perfecta

    expect((await award()).bonusCoins).toBe(3);
  });

  it('4 de 7 días paga el escalón intermedio', async () => {
    wireDb({ priorDays: 3 }); // 3 + hoy = 4 → ratio 0.57

    expect((await award()).bonusCoins).toBe(2);
  });

  it('2 días alcanzan para el escalón de entrada', async () => {
    // El umbral bajó a 2 días el 2026-08-26: medido contra el uso real, el
    // 50 % anterior no se alcanzaba nunca y el bonus no disparaba jamás.
    wireDb({ priorDays: 1 }); // 1 + hoy = 2

    expect((await award()).bonusCoins).toBe(1);
  });

  it('primer día de una tarea nueva no paga bonus', async () => {
    wireDb({ priorDays: 0 }); // 0 + hoy = 1 de 7

    expect((await award()).bonusCoins).toBe(0);
  });

  it('no escribe ninguna fila cuando el bonus es 0', async () => {
    wireDb({ priorDays: 0 });

    await award();

    expect(callMatching(/INSERT INTO activity_log/i)).toBeUndefined();
  });

  it('escribe el bonus con action=consistency_bonus y monedas POSITIVAS', async () => {
    wireDb({ priorDays: 6 });

    await award();

    const [sql, params] = callMatching(/INSERT INTO activity_log/i)!;
    expect(sql).toMatch(/'consistency_bonus'/);
    expect(sql).toMatch(/'task'/);
    // El monto va parametrizado y es positivo: este mecanismo sólo suma.
    expect(params).toContain(3);
    expect(params.some(p => typeof p === 'number' && p < 0)).toBe(false);
  });

  it('IDEMPOTENTE: si ya se pagó el bonus hoy, no paga de nuevo', async () => {
    // Descompletar y recompletar la misma tarea no debe pagar dos veces.
    wireDb({ priorDays: 6, yaPagado: true });

    const resultado = await award();

    expect(resultado.bonusCoins).toBe(0);
    expect(callMatching(/INSERT INTO activity_log/i)).toBeUndefined();
  });

  it('con el bonus desactivado no consulta nada más ni escribe', async () => {
    wireDb({ enabled: false, priorDays: 6 });

    expect((await award()).bonusCoins).toBe(0);
    expect(callMatching(/INSERT INTO activity_log/i)).toBeUndefined();
  });

  it('scopea la consulta de días por child_id Y task_id (multi-tenant)', async () => {
    wireDb({ priorDays: 3 });

    await award();

    const [sql, params] = callMatching(/AS ts\s+FROM activity_log/i)!;
    expect(sql).toMatch(/child_id = \?/);
    expect(sql).toMatch(/task_id = \?/);
    expect(params).toContain(CHILD);
    expect(params).toContain('cepillarse-dientes');
  });

  it('excluye HOY del conteo previo (si no, hoy contaría doble)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-18T02:00:00Z')); // 17-oct 22:00 local: ya es el 18 en UTC
    wireDb({ priorDays: 3 });

    await award();

    const [sql, params] = callMatching(/AS ts\s+FROM activity_log/i)!;
    // Límite superior = medianoche LOCAL de hoy (bind), no CURDATE() de la BD.
    expect(sql).toMatch(/timestamp < \?/i);
    expect(sql).not.toMatch(/CURDATE|CURRENT_DATE/i);
    expect(params[3]).toBe('2026-10-17 04:00:00');
  });

  it('una completación NOCTURNA de ayer (ya es mañana en UTC) cuenta como el día de ayer', async () => {
    // 16-oct 21:00 local = 17-oct 01:00 UTC. Con DATE(timestamp) contaba en el
    // 17 (= "hoy") y se excluía como no-previa: el bonus se perdía.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-18T02:00:00Z')); // 17-oct 22:00 local
    execute.mockImplementation(async (sql: string) => {
      if (/consistency_bonus_enabled/i.test(sql)) return [[{ consistency_bonus_enabled: 1, consistency_window_days: 7 }], []];
      if (/AS ts\s+FROM activity_log/i.test(sql)) {
        return [[{ ts: '2026-10-17 01:00:00' }, { ts: '2026-10-16 15:00:00' }], []]; // ambas = 16-oct local
      }
      if (/INSERT INTO activity_log/i.test(sql)) return [{ affectedRows: 1 }, []];
      return [[{ ya_pagado: 0 }], []];
    });

    // 1 día previo distinto (16-oct) + hoy = 2 → escalón de entrada.
    expect((await award()).bonusCoins).toBe(1);
  });

  it('escribe el bonus con la hora JS (UTC), no con NOW() de la BD', async () => {
    wireDb({ priorDays: 6 });

    await award();

    const [sql, params] = callMatching(/INSERT INTO activity_log/i)!;
    expect(sql).not.toMatch(/NOW\(\)/i);
    expect(params.filter(p => typeof p === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(p))).toHaveLength(2);
  });

  it('IDEMPOTENCIA por día local: la consulta de "ya pagado" usa la ventana [inicio, fin) del día local', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-18T02:00:00Z'));
    wireDb({ priorDays: 6, yaPagado: true });

    await award();

    const [sql, params] = callMatching(/AS ya_pagado/i)!;
    expect(sql).not.toMatch(/CURDATE/i);
    expect(params).toEqual([CHILD, 'cepillarse-dientes', '2026-10-17 04:00:00', '2026-10-18 04:00:00']);
  });

  it('una tarea de 2 días por semana hecha completa SÍ cobra', async () => {
    // Fútbol martes y jueves hecho ambos días son 2 días de esfuerzo real, no
    // una completación trivial. Quien filtra lo trivial ahora es el piso de
    // 2 días del escalón de entrada, no el mínimo de días programados.
    wireDb({ priorDays: 1 }); // 1 + hoy = 2 de 2 programados

    expect((await award('2,4')).bonusCoins).toBeGreaterThan(0);
  });

  it('una tarea de 1 día por semana sigue sin cobrar', async () => {
    // 1 solo día completado no llega al piso de 2 del escalón de entrada.
    wireDb({ priorDays: 0 }); // 0 + hoy = 1

    expect((await award('3')).bonusCoins).toBe(0);
  });

  it('NO propaga errores de DB: el bonus es un extra, la tarea ya está guardada', async () => {
    execute.mockRejectedValue(new Error('DB caída'));

    await expect(award()).resolves.toEqual(
      expect.objectContaining({ bonusCoins: 0 })
    );
  });

  it('devuelve la etiqueta del escalón para que la UI explique el extra', async () => {
    wireDb({ priorDays: 6 });

    expect((await award()).label).toBeTruthy();
  });
});

// ── Panel / timeline: la tira de días ─────────────────────────────────────

describe('getConsistencyOverview', () => {
  const wireOverview = (completedDays: string[]) =>
    execute.mockImplementation(async (sql: string) => {
      if (/consistency_bonus_enabled/i.test(sql)) {
        return [[{ consistency_bonus_enabled: 1, consistency_window_days: 7 }], []];
      }
      if (/FROM tasks/i.test(sql)) {
        return [[{ id: 'quitarse-uniforme', name: 'Quitarse el uniforme', emoji: '👕', days_of_week: '1,2,3,4,5' }], []];
      }
      if (/FROM activity_log/i.test(sql)) {
        // Cada día completado llega como el texto UTC de la BD (mediodía local = 16:00 UTC).
        return [completedDays.map(dia => ({ task_id: 'quitarse-uniforme', ts: `${dia} 16:00:00` })), []];
      }
      return [[], []];
    });

  it('pide la fecha ya formateada: un DATE como objeto Date se corre un día según la zona del servidor', async () => {
    // mysql2 entrega DATE como Date a medianoche UTC; toISODate lo lee en hora
    // local, así que en America/Santo_Domingo (UTC-4) el lunes 19 pasaba a ser
    // el domingo 18 y la completación de ayer aparecía como día fallado.
    wireOverview([]);

    await getConsistencyOverview(CHILD, new Date(2026, 9, 20, 12));

    expect(callMatching(/FROM activity_log/i)?.[0]).toMatch(/DATE_FORMAT\(\s*timestamp\s*,\s*'%Y-%m-%d %H:%i:%s'\s*\)\s+AS\s+ts/i);
  });

  it('marca como completado el día que trae la query, sin correrlo', async () => {
    wireOverview(['2026-10-19']);

    const [tarea] = await getConsistencyOverview(CHILD, new Date(2026, 9, 20, 12));
    const lunes = tarea.days.find(d => d.date === '2026-10-19');

    expect(lunes).toEqual({ date: '2026-10-19', scheduled: true, completed: true });
  });
});

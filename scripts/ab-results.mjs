#!/usr/bin/env node
/**
 * Resultados de las pruebas A/B de la landing, leídos de Umami.
 *
 * Uso (las credenciales salen de Doppler, nunca del repo):
 *   doppler run --project <proyecto> --config prd -- node scripts/ab-results.mjs [días]
 *
 * Variables: UMAMI_URL, UMAMI_CLAUDE_USER, UMAMI_CLAUDE_PASSWORD, UMAMI_WEBSITE_ID_CHICHI.
 * Por prueba (headline, cta) y variante cuenta exposiciones (`ab-exposure`) y clics
 * (`cta-signup`) y calcula la tasa y un z-test de dos proporciones. Cuenta cargas de
 * página, no visitantes únicos: un visitante que vuelve cuenta otra vez.
 */

const DAYS = Number(process.argv[2] ?? 14);
const TESTS = ['headline', 'cta'];
const VARIANTS = ['A', 'B'];
const MIN_PER_VARIANT = 100; // por debajo de esto no se declara ganadora
const Z_95 = 1.96;

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Falta ${name}. Ejecuta con: doppler run --project <proyecto> --config prd -- node scripts/ab-results.mjs`);
    process.exit(1);
  }
  return value;
}

const BASE = requireEnv('UMAMI_URL').replace(/\/$/, '');
const WEBSITE_ID = requireEnv('UMAMI_WEBSITE_ID_CHICHI');

async function api(path, token, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status}`);
  return res.json();
}

async function login() {
  const { token } = await api('/api/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ username: requireEnv('UMAMI_CLAUDE_USER'), password: requireEnv('UMAMI_CLAUDE_PASSWORD') }),
  });
  if (!token) throw new Error('Login en Umami sin token');
  return token;
}

/** Conteo por valor de una propiedad de evento: { A: n, B: n }. */
async function countByValue(token, event, property, startAt, endAt) {
  const rows = await api(
    `/api/websites/${WEBSITE_ID}/event-data/values?event=${event}&propertyName=${property}&startAt=${startAt}&endAt=${endAt}`,
    token,
  );
  return Object.fromEntries(rows.map(r => [r.value, Number(r.total)]));
}

/** z de dos proporciones; null si no hay datos suficientes para calcularlo. */
function zScore(c1, n1, c2, n2) {
  if (n1 === 0 || n2 === 0) return null;
  const pooled = (c1 + c2) / (n1 + n2);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  return se === 0 ? null : (c2 / n2 - c1 / n1) / se;
}

function verdict(exposures, clicks, z) {
  if (VARIANTS.some(v => (exposures[v] ?? 0) < MIN_PER_VARIANT)) {
    return `faltan datos (mínimo ${MIN_PER_VARIANT} exposiciones por variante)`;
  }
  if (z === null || Math.abs(z) < Z_95) return 'sin diferencia significativa (95%)';
  return `gana ${z > 0 ? 'B' : 'A'} (95%)`;
}

const token = await login();
const endAt = Date.now();
const startAt = endAt - DAYS * 24 * 60 * 60 * 1000;

console.log(`Pruebas A/B de la landing — últimos ${DAYS} días\n`);
for (const test of TESTS) {
  const exposures = await countByValue(token, 'ab-exposure', test, startAt, endAt);
  const clicks = await countByValue(token, 'cta-signup', test, startAt, endAt);
  const z = zScore(clicks.A ?? 0, exposures.A ?? 0, clicks.B ?? 0, exposures.B ?? 0);

  console.log(`Prueba "${test}"`);
  for (const v of VARIANTS) {
    const n = exposures[v] ?? 0;
    const c = clicks[v] ?? 0;
    const rate = n ? ((c / n) * 100).toFixed(1) : '—';
    console.log(`  ${v}: ${n} exposiciones, ${c} clics, ${rate}%`);
  }
  console.log(`  → ${verdict(exposures, clicks, z)}\n`);
}

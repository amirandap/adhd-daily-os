import { useState, useEffect } from 'react';
import { Home, CheckCircle, XCircle, Loader2, Clock } from 'lucide-react';
import { useHomeAssistantConfig } from '../../hooks/useHomeAssistantConfig';
import { environment } from '../../core/config/environment';
import { useTaskDeadlineEnforcement, useSetTaskDeadlineEnforcement } from '../../hooks/reactQuery';

// ─── Home Assistant Config Panel ─────────────────────────────────────────────

export function HAConfigPanel() {
  const { config, updateConfig, testing, testResult, testConnection } = useHomeAssistantConfig();

  // ─── Task Deadline Enforcement toggle ─────────────────────────────────────
  const { data: deadlineConfig, isLoading: deadlineLoading } = useTaskDeadlineEnforcement();
  const setDeadlineEnforcement = useSetTaskDeadlineEnforcement();
  const enforceTaskDeadline = !!deadlineConfig?.enforceTaskDeadline;

  // ─── Env-suggested URLs (from server .env) ───────────────────────────────
  const [envUrls, setEnvUrls] = useState<{ internalUrl: string | null; externalUrl: string | null; token: string | null } | null>(null);
  const suggestedUrl = envUrls?.internalUrl || envUrls?.externalUrl || null;

  useEffect(() => {
    fetch(`${environment.apiUrl}/api/monitoring/homeassistant/env-urls`, {
      headers: { 'x-api-key': import.meta.env.VITE_API_KEY || '' },
    })
      .then(r => r.json())
      .then((d: { internalUrl: string | null; externalUrl: string | null; token: string | null }) => {
        setEnvUrls(d);
        // Auto-apply if browser config is blank or still has the old homeassistant.local default
        const url = d.internalUrl || d.externalUrl;
        const token = d.token;
        if (url && token) {
          const currentConfig = JSON.parse(localStorage.getItem('ha_browser_config') || '{}');
          const isDefault = !currentConfig.url || currentConfig.url === 'http://homeassistant.local:8123';
          if (isDefault) {
            updateConfig({ url, token, enabled: true });
          }
        }
      })
      .catch(() => {/* silently ignore */});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Server-side HA network mode ─────────────────────────────────────────
  const [haNetworkMode, setHaNetworkMode] = useState<'internal' | 'external' | 'auto' | null>(null);
  const [haModeLoading, setHaModeLoading] = useState(false);

  useEffect(() => {
    fetch(`${environment.apiUrl}/api/monitoring/homeassistant/network-mode`, {
      headers: { 'x-api-key': import.meta.env.VITE_API_KEY || '' },
    })
      .then(r => r.json())
      .then((d: { networkMode: 'internal' | 'external' | 'auto' }) => setHaNetworkMode(d.networkMode))
      .catch(() => {/* silently ignore */});
  }, []);

  const changeHaNetworkMode = async (mode: 'internal' | 'external' | 'auto') => {
    setHaModeLoading(true);
    try {
      await fetch(`${environment.apiUrl}/api/monitoring/homeassistant/network-mode`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': import.meta.env.VITE_API_KEY || '',
        },
        body: JSON.stringify({ mode }),
      });
      setHaNetworkMode(mode);
    } finally {
      setHaModeLoading(false);
    }
  };

  // ─── WhatsApp Scheduler toggle ────────────────────────────────────────────
  const [waEnabled, setWaEnabled] = useState<boolean | null>(null);
  const [waLoading, setWaLoading] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${environment.apiUrl}/api/supermercado/stages/scheduler-config`, {
      headers: { 'x-api-key': import.meta.env.VITE_API_KEY || '' },
    })
      .then(r => r.json())
      .then((d: { whatsappEnabled: boolean }) => setWaEnabled(d.whatsappEnabled))
      .catch(() => setWaError('No se pudo leer el estado'));
  }, []);

  const toggleWhatsapp = async () => {
    if (waEnabled === null) return;
    setWaLoading(true);
    setWaError(null);
    try {
      const next = !waEnabled;
      const res = await fetch(`${environment.apiUrl}/api/supermercado/stages/scheduler-config`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': import.meta.env.VITE_API_KEY || '',
        },
        body: JSON.stringify({ whatsappEnabled: next }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      setWaEnabled(next);
    } catch (e) {
      setWaError(e instanceof Error ? e.message : 'Error');
    } finally {
      setWaLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <Home size={24} className="text-indigo-600" />
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Home Assistant</h2>
            <p className="text-sm text-gray-500">
              El navegador llama a HA directamente — funciona en la red local
            </p>
          </div>
        </div>

        {/* Toggle enable */}
        <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg mb-4">
          <div>
            <p className="font-medium text-gray-800">Activar integración</p>
            <p className="text-xs text-gray-500">Al canjear un premio con acción HA, el browser la ejecuta</p>
          </div>
          <button
            onClick={() => updateConfig({ enabled: !config.enabled })}
            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
              config.enabled ? 'bg-indigo-600' : 'bg-gray-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                config.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* URL */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            URL de Home Assistant
          </label>
          {suggestedUrl && config.url !== suggestedUrl && (
            <div className="flex items-center gap-2 mb-2 p-2 bg-blue-50 border border-blue-200 rounded-lg">
              <span className="text-xs text-blue-700 flex-1">
                💡 Sugerido desde .env: <code className="font-mono">{suggestedUrl}</code>
              </span>
              <button
                onClick={() => updateConfig({ url: suggestedUrl, ...(envUrls?.token ? { token: envUrls.token } : {}) })}
                className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
              >
                Usar esta URL
              </button>
            </div>
          )}
          <input
            type="url"
            value={config.url}
            onChange={e => updateConfig({ url: e.target.value })}
            placeholder={suggestedUrl || 'https://home.example.com'}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none font-mono"
          />
          <p className="text-xs text-gray-400 mt-1">
            El <strong>navegador</strong> llama a esta URL — debe ser accesible desde la red local (ej: <code className="bg-gray-100 px-0.5 rounded">https://home.example.com</code>)
          </p>
        </div>

        {/* Token */}
        <div className="mb-5">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Long-Lived Access Token
          </label>
          <textarea
            value={config.token}
            onChange={e => updateConfig({ token: e.target.value })}
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
            rows={3}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none font-mono resize-none"
          />
          <p className="text-xs text-gray-400 mt-1">
            Perfil HA → Long-Lived Access Tokens → Crear token
          </p>
        </div>

        {/* Test button + result */}
        <div className="flex items-center gap-3">
          <button
            onClick={testConnection}
            disabled={testing || !config.url || !config.token}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {testing ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Home size={16} />
            )}
            Probar conexión
          </button>

          {testResult && (
            <div className={`flex items-center gap-2 text-sm font-medium ${
              testResult.ok ? 'text-green-600' : 'text-red-600'
            }`}>
              {testResult.ok
                ? <CheckCircle size={16} />
                : <XCircle size={16} />
              }
              {testResult.message}
            </div>
          )}
        </div>
      </div>

      {/* Server-side HA network mode */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <span className="text-xl">🌐</span>
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Red del servidor → HA</h2>
            <p className="text-sm text-gray-500">
              Controla qué URL usa el <strong>servidor</strong> para disparar scripts de HA al canjear premios
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['external', 'internal', 'auto'] as const).map(mode => {
            const labels = { external: '🌍 External', internal: '🏠 Internal', auto: '🔄 Auto' };
            const descs = {
              external: 'HA_URL_EXTERNAL (Nabu Casa / IP pública)',
              internal: 'HA_URL_INTERNAL (homeassistant.local)',
              auto: 'Intenta external primero, luego internal',
            };
            const active = haNetworkMode === mode;
            return (
              <button
                key={mode}
                onClick={() => changeHaNetworkMode(mode)}
                disabled={haModeLoading || haNetworkMode === null}
                className={`p-3 rounded-lg border-2 text-left transition-all disabled:opacity-50 ${
                  active
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-gray-200 bg-gray-50 hover:border-indigo-300'
                }`}
              >
                <p className={`font-semibold text-sm ${active ? 'text-indigo-700' : 'text-gray-700'}`}>
                  {labels[mode]}
                </p>
                <p className="text-xs text-gray-400 mt-0.5 leading-tight">{descs[mode]}</p>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-gray-400 mt-3">
          Configura las URLs en <code className="bg-gray-100 px-1 rounded">backend/.env</code>:
          {' '}<code className="bg-gray-100 px-1 rounded">HA_URL_EXTERNAL</code> y{' '}
          <code className="bg-gray-100 px-1 rounded">HA_URL_INTERNAL</code>
        </p>
      </div>

      {/* Task Deadline Enforcement Toggle */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <Clock size={24} className="text-indigo-600" />
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Hora máxima de tareas</h2>
            <p className="text-sm text-gray-500">Si una tarea tiene hora de fin, ¿bloquea completarla una vez vencida?</p>
          </div>
        </div>

        <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
          <div>
            <p className="font-medium text-gray-800">
              {deadlineLoading ? 'Cargando...' : enforceTaskDeadline ? '🔒 Bloquea al vencer' : '🔓 Sin límite de hora'}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              {enforceTaskDeadline
                ? 'Pasada la hora de fin, la tarea queda bloqueada hasta el día siguiente'
                : 'Las tareas se pueden completar en cualquier momento, aunque tengan hora de fin'}
            </p>
          </div>
          <button
            onClick={() => setDeadlineEnforcement.mutate(!enforceTaskDeadline)}
            disabled={setDeadlineEnforcement.isPending || deadlineLoading}
            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors disabled:opacity-50 ${
              enforceTaskDeadline ? 'bg-indigo-600' : 'bg-gray-300'
            }`}
          >
            {setDeadlineEnforcement.isPending ? (
              <Loader2 size={14} className="animate-spin mx-auto text-white" />
            ) : (
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  enforceTaskDeadline ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            )}
          </button>
        </div>
      </div>

      {/* WhatsApp Scheduler Toggle */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <span className="text-2xl">💬</span>
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Recordatorios WhatsApp</h2>
            <p className="text-sm text-gray-500">Crons del supermercado (DRAFT 8:45 AM + cada 5 min)</p>
          </div>
        </div>

        <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
          <div>
            <p className="font-medium text-gray-800">
              {waEnabled === null ? 'Cargando...' : waEnabled ? '🟢 Activo' : '🔕 Desactivado'}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              {waEnabled
                ? 'Los crons están enviando mensajes a WhatsApp'
                : 'Sin mensajes hasta que lo actives'}
            </p>
          </div>
          <button
            onClick={toggleWhatsapp}
            disabled={waLoading || waEnabled === null}
            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors disabled:opacity-50 ${
              waEnabled ? 'bg-green-500' : 'bg-gray-300'
            }`}
          >
            {waLoading ? (
              <Loader2 size={14} className="animate-spin mx-auto text-white" />
            ) : (
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  waEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            )}
          </button>
        </div>

        {waError && (
          <p className="mt-2 text-sm text-red-600 flex items-center gap-1">
            <XCircle size={14} /> {waError}
          </p>
        )}
      </div>

      {/* Info box */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800 space-y-2">
        <p className="font-semibold">¿Cómo configurar un premio con acción HA?</p>
        <p>Los premios con campo <code className="bg-blue-100 px-1 rounded">homeAssistantAction</code> en la base de datos se ejecutan automáticamente al canjearse.</p>
        <p className="font-medium mt-2">Ejemplo para "30 min TV Bonus":</p>
        <pre className="bg-white rounded p-2 text-xs overflow-x-auto border border-blue-200">{`{"type":"increment_sensor","entity_id":"sensor.tv_current_balance","value":30}`}</pre>
        <p className="font-medium mt-2">Ejemplo para "YouTube + 30 min TV":</p>
        <pre className="bg-white rounded p-2 text-xs overflow-x-auto border border-blue-200">{`{"type":"composite","entity_id":"","actions":[{"type":"increment_sensor","entity_id":"sensor.tv_current_balance","value":30},{"type":"call_service","entity_id":"switch.youtube_lock","service":"switch.turn_off"}]}`}</pre>
        <p className="text-xs text-blue-600 mt-2">
          Edita el campo <code>ha_action</code> directamente en MySQL o pide al admin que lo configure.
        </p>
      </div>
    </div>
  );
}

export default HAConfigPanel;

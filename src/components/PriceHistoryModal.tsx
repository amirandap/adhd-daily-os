import { useEffect, useId, useState, type FC } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';
import { apiFetch } from '../services/apiFetch';
import type { PriceHistoryEntry, PricingConfigDTO, RewardPriceHistoryEntry } from '../models';
import { Logger } from '../utils/logger';

interface PriceHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface PricingSettings {
  config: PricingConfigDTO | null;
  taskHistory: PriceHistoryEntry[];
  rewardHistory: RewardPriceHistoryEntry[];
}

const HISTORY_LIMIT = 50;
const PRICING_PATH = `/api/settings/pricing?historyLimit=${HISTORY_LIMIT}`;

const REASON_LABEL: Record<string, string> = {
  low_completion: '📉 Poco completada',
  high_completion: '📈 Muy completada',
  difficult_feedback: '😡 Difícil',
  easy_feedback: '😊 Fácil',
  high_redemption: '🛒 Muy redimida',
  low_redemption: '🪂 Poco redimida',
  idle_boost: '⏳ Inactiva',
  cooldown_to_base: '🌬️ Cooldown→base',
  combined: '🎯 Combinado',
  no_change: '➖ Sin cambio',
};

/**
 * Modal del padre con:
 *   1. Tabla de historial de cambios de precio dinámico (tareas Y rewards)
 *   2. Configuración fine-tuning del algoritmo (pesos, umbrales, cooldown, idle, hora cron)
 *   3. Botón "Ejecutar ahora" para disparar manualmente
 *
 * Ver docs/DYNAMIC_PRICING.md
 */
export const PriceHistoryModal: FC<PriceHistoryModalProps> = ({ isOpen, onClose }) => {
  const [history, setHistory] = useState<PriceHistoryEntry[]>([]);
  const [rewardHistory, setRewardHistory] = useState<RewardPriceHistoryEntry[]>([]);
  const [config, setConfig] = useState<PricingConfigDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'tasks' | 'rewards'>('tasks');
  const titleId = useId();
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen, onClose });

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    apiFetch<PricingSettings>(PRICING_PATH)
      .then(data => {
        if (cancelled) return;
        setHistory(data.taskHistory);
        setConfig(data.config);
        setRewardHistory(data.rewardHistory);
      })
      .catch(err => Logger.error('Error loading pricing data', err))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [isOpen]);

  const handleRunNow = async () => {
    setRunning(true);
    try {
      await apiFetch('/api/settings/pricing/run', { method: 'POST', body: '{}' });
      const fresh = await apiFetch<PricingSettings>(PRICING_PATH);
      setHistory(fresh.taskHistory);
      setRewardHistory(fresh.rewardHistory);
    } catch (err) {
      Logger.error('Error running pricing', err);
    } finally {
      setRunning(false);
    }
  };

  const handleConfigChange = (field: keyof PricingConfigDTO, value: string | number | boolean) => {
    if (!config) return;
    setConfig({ ...config, [field]: value });
  };

  const handleSave = async () => {
    if (!config) return;
    try {
      const pricing: Partial<PricingConfigDTO> = {
        enabled: config.enabled,
        rewardsEnabled: config.rewardsEnabled,
        lookbackDays: Number(config.lookbackDays),
        weightCompletion: Number(config.weightCompletion),
        weightDifficulty: Number(config.weightDifficulty),
        weightRedemption: Number(config.weightRedemption),
        completionThresholdLow: Number(config.completionThresholdLow),
        completionThresholdHigh: Number(config.completionThresholdHigh),
        rewardThresholdLow: Number(config.rewardThresholdLow),
        rewardThresholdHigh: Number(config.rewardThresholdHigh),
        minMultiplier: Number(config.minMultiplier),
        maxMultiplier: Number(config.maxMultiplier),
        maxDailyChange: Number(config.maxDailyChange),
        cooldownDays: Number(config.cooldownDays),
        cooldownStrength: Number(config.cooldownStrength),
        idleBoostAfterDays: Number(config.idleBoostAfterDays),
        idleBoostStrength: Number(config.idleBoostStrength),
        cronExpression: String(config.cronExpression),
        cronTimezone: String(config.cronTimezone),
      };
      await apiFetch('/api/settings', { method: 'PATCH', body: JSON.stringify({ pricing }) });
      setSavedAt(Date.now());
      setTimeout(() => setSavedAt(null), 2500);
    } catch (err) {
      Logger.error('Error saving pricing config', err);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-modal-top bg-slate-900/50 flex items-center justify-center p-4 overflow-auto">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full max-h-[90dvh] overflow-y-auto"
      >
        <div className="sticky top-0 bg-indigo-600 text-white p-5 flex items-center justify-between rounded-t-3xl">
          <div>
            <h2 id={titleId} className="text-xl font-bold">🪙 Precios dinámicos</h2>
            <p className="text-sm text-indigo-100">Historial y configuración del algoritmo</p>
          </div>
          <button
            onClick={onClose}
            className="bg-white/20 hover:bg-white/30 rounded-full px-4 min-h-11 text-sm font-bold"
          >
            Cerrar ✕
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* CONFIG */}
          <section>
            <h3 className="text-lg font-bold text-gray-800 mb-3">⚙️ Configuración (fine-tuning)</h3>
            {!config ? (
              <p className="text-gray-500 text-sm">Cargando configuración...</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!!config.enabled}
                    onChange={e => handleConfigChange('enabled', e.target.checked)}
                  />
                  <span className="font-semibold">Habilitar ajuste automático (tareas)</span>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!!config.rewardsEnabled}
                    onChange={e => handleConfigChange('rewardsEnabled', e.target.checked)}
                  />
                  <span className="font-semibold">Habilitar ajuste en rewards</span>
                </label>

                <Field label="Ventana (días)" value={config.lookbackDays} onChange={v => handleConfigChange('lookbackDays', v)} step={1} min={1} max={30} />
                <Field label="Peso completación (w₁)" value={config.weightCompletion} onChange={v => handleConfigChange('weightCompletion', v)} step={0.05} min={0} max={1} />
                <Field label="Peso dificultad (w₂)" value={config.weightDifficulty} onChange={v => handleConfigChange('weightDifficulty', v)} step={0.05} min={0} max={1} />
                <Field label="Peso redención rewards (w₃)" value={config.weightRedemption} onChange={v => handleConfigChange('weightRedemption', v)} step={0.05} min={0} max={2} />
                <Field label="Umbral bajo tareas (sube si <)" value={config.completionThresholdLow} onChange={v => handleConfigChange('completionThresholdLow', v)} step={0.05} min={0} max={1} />
                <Field label="Umbral alto tareas (baja si >)" value={config.completionThresholdHigh} onChange={v => handleConfigChange('completionThresholdHigh', v)} step={0.05} min={0} max={1} />
                <Field label="Umbral bajo rewards (red/día)" value={config.rewardThresholdLow} onChange={v => handleConfigChange('rewardThresholdLow', v)} step={0.05} min={0} max={5} />
                <Field label="Umbral alto rewards (red/día)" value={config.rewardThresholdHigh} onChange={v => handleConfigChange('rewardThresholdHigh', v)} step={0.05} min={0} max={5} />
                <Field label="Multiplicador mínimo" value={config.minMultiplier} onChange={v => handleConfigChange('minMultiplier', v)} step={0.05} min={0.1} max={1} />
                <Field label="Multiplicador máximo" value={config.maxMultiplier} onChange={v => handleConfigChange('maxMultiplier', v)} step={0.1} min={1} max={5} />
                <Field label="Cambio máximo diario" value={config.maxDailyChange} onChange={v => handleConfigChange('maxDailyChange', v)} step={0.05} min={0.05} max={1} />
                <Field label="Cooldown (días sin cambio)" value={config.cooldownDays} onChange={v => handleConfigChange('cooldownDays', v)} step={1} min={0} max={30} />
                <Field label="Cooldown intensidad (→base)" value={config.cooldownStrength} onChange={v => handleConfigChange('cooldownStrength', v)} step={0.05} min={0} max={1} />
                <Field label="Idle boost: días sin completar" value={config.idleBoostAfterDays} onChange={v => handleConfigChange('idleBoostAfterDays', v)} step={1} min={0} max={60} />
                <Field label="Idle boost: intensidad" value={config.idleBoostStrength} onChange={v => handleConfigChange('idleBoostStrength', v)} step={0.01} min={0} max={0.5} />

                <label className="flex flex-col text-sm">
                  <span className="font-semibold mb-1">Cron (cuándo corre)</span>
                  <input
                    type="text"
                    value={config.cronExpression}
                    onChange={e => handleConfigChange('cronExpression', e.target.value)}
                    className="px-2 py-1 border rounded font-mono text-xs"
                    placeholder="0 0 * * *"
                  />
                  <span className="text-[10px] text-gray-500 mt-1">Ej: <code>0 0 * * *</code> = medianoche</span>
                </label>

                <label className="flex flex-col text-sm">
                  <span className="font-semibold mb-1">Zona horaria</span>
                  <input
                    type="text"
                    value={config.cronTimezone}
                    onChange={e => handleConfigChange('cronTimezone', e.target.value)}
                    className="px-2 py-1 border rounded font-mono text-xs"
                    placeholder="America/Santo_Domingo"
                  />
                </label>
              </div>
            )}

            <div className="flex flex-wrap gap-2 mt-4">
              <button
                onClick={handleSave}
                disabled={!config}
                className="bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white font-bold px-4 py-2 rounded-xl shadow"
              >
                💾 Guardar configuración
              </button>
              <button
                onClick={handleRunNow}
                disabled={running}
                className="bg-pink-500 hover:bg-pink-600 disabled:opacity-40 text-white font-bold px-4 py-2 rounded-xl shadow"
              >
                {running ? '⏳ Ejecutando...' : '▶️ Ejecutar ahora'}
              </button>
              {savedAt && <span className="text-green-600 text-sm font-semibold self-center">✅ Guardado</span>}
            </div>
          </section>

          {/* HISTORIAL */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-bold text-gray-800">📜 Historial reciente</h3>
              <div className="flex gap-1 bg-gray-100 rounded-full p-1">
                <button
                  onClick={() => setActiveTab('tasks')}
                  className={`px-3 py-1 text-xs font-bold rounded-full ${activeTab === 'tasks' ? 'bg-white shadow' : 'text-gray-500'}`}
                >
                  📋 Tareas ({history.length})
                </button>
                <button
                  onClick={() => setActiveTab('rewards')}
                  className={`px-3 py-1 text-xs font-bold rounded-full ${activeTab === 'rewards' ? 'bg-white shadow' : 'text-gray-500'}`}
                >
                  🎁 Rewards ({rewardHistory.length})
                </button>
              </div>
            </div>
            {loading ? (
              <p className="text-gray-500 text-sm">Cargando historial...</p>
            ) : activeTab === 'tasks' ? (
              history.length === 0 ? (
                <p className="text-gray-500 text-sm italic">
                  Aún no hay cambios registrados. El cron se ejecuta automáticamente
                  según la configuración de arriba.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-100 text-gray-700">
                        <th className="text-left p-2">Tarea</th>
                        <th className="text-right p-2">🪙 Antes → Después</th>
                        <th className="text-left p-2">Razón</th>
                        <th className="text-right p-2">Cumpl.</th>
                        <th className="text-right p-2">Dificultad</th>
                        <th className="text-right p-2">Cuándo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map(h => {
                        const trendIcon = h.newCoins > h.oldCoins ? '🔺' : h.newCoins < h.oldCoins ? '🔻' : '➖';
                        const cls = h.newCoins > h.oldCoins ? 'text-red-600' : h.newCoins < h.oldCoins ? 'text-green-600' : 'text-gray-500';
                        return (
                          <tr key={h.id} className="border-b hover:bg-gray-50">
                            <td className="p-2">
                              <span className="mr-1">{h.taskEmoji || '📝'}</span>
                              <span className="font-medium">{h.taskName || h.taskId}</span>
                            </td>
                            <td className={`p-2 text-right font-mono font-bold ${cls}`}>
                              {h.oldCoins} → {h.newCoins} {trendIcon}
                            </td>
                            <td className="p-2 text-xs">{REASON_LABEL[h.reason] ?? h.reason}</td>
                            <td className="p-2 text-right text-xs">
                              {h.completionRate7d != null ? `${Math.round(h.completionRate7d * 100)}%` : '–'}
                            </td>
                            <td className="p-2 text-right text-xs">
                              {h.avgDifficulty != null ? h.avgDifficulty.toFixed(2) : '–'}
                            </td>
                            <td className="p-2 text-right text-xs text-gray-500">
                              {new Date(h.appliedAt).toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              rewardHistory.length === 0 ? (
                <p className="text-gray-500 text-sm italic">
                  Aún no hay cambios de precio en rewards. Se ajustan en la misma
                  ejecución del cron usando la señal de redenciones.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-100 text-gray-700">
                        <th className="text-left p-2">Reward</th>
                        <th className="text-right p-2">🪙 Antes → Después</th>
                        <th className="text-left p-2">Razón</th>
                        <th className="text-right p-2">Red/día</th>
                        <th className="text-right p-2">Cuándo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rewardHistory.map(h => {
                        const trendIcon = h.newCost > h.oldCost ? '🔺' : h.newCost < h.oldCost ? '🔻' : '➖';
                        const cls = h.newCost > h.oldCost ? 'text-red-600' : h.newCost < h.oldCost ? 'text-green-600' : 'text-gray-500';
                        return (
                          <tr key={h.id} className="border-b hover:bg-gray-50">
                            <td className="p-2">
                              <span className="mr-1">{h.rewardEmoji || '🎁'}</span>
                              <span className="font-medium">{h.rewardName || h.rewardId}</span>
                            </td>
                            <td className={`p-2 text-right font-mono font-bold ${cls}`}>
                              {h.oldCost} → {h.newCost} {trendIcon}
                            </td>
                            <td className="p-2 text-xs">{REASON_LABEL[h.reason] ?? h.reason}</td>
                            <td className="p-2 text-right text-xs">
                              {h.redemptionRate7d != null ? h.redemptionRate7d.toFixed(2) : '–'}
                            </td>
                            <td className="p-2 text-right text-xs text-gray-500">
                              {new Date(h.appliedAt).toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

interface FieldProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
}

const Field: FC<FieldProps> = ({ label, value, onChange, step, min, max }) => (
  <label className="flex flex-col text-sm">
    <span className="font-semibold mb-1">{label}</span>
    <input
      type="number"
      value={Number.isFinite(value) ? value : ''}
      onChange={e => {
        const parsed = parseFloat(e.target.value);
        if (Number.isFinite(parsed)) onChange(parsed);
      }}
      step={step}
      min={min}
      max={max}
      className="px-2 py-1 border rounded font-mono text-sm"
    />
  </label>
);

export default PriceHistoryModal;

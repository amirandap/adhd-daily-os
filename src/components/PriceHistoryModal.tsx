import { useEffect, useState, type FC } from 'react';
import { TaskRepository } from '../core/services/api.service';
import type { PriceHistoryEntry, PricingConfigDTO } from '../models';
import { Logger } from '../utils/logger';

interface PriceHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const REASON_LABEL: Record<string, string> = {
  low_completion: '📉 Poco completada',
  high_completion: '📈 Muy completada',
  difficult_feedback: '😡 Difícil',
  easy_feedback: '😊 Fácil',
  combined: '🎯 Combinado',
  no_change: '➖ Sin cambio',
};

/**
 * Modal del padre con:
 *   1. Tabla de historial de cambios de precio dinámico (últimos 50)
 *   2. Configuración fine-tuning del algoritmo (pesos, umbrales, hora cron)
 *   3. Botón "Ejecutar ahora" para disparar manualmente
 *
 * Ver docs/DYNAMIC_PRICING.md
 */
export const PriceHistoryModal: FC<PriceHistoryModalProps> = ({ isOpen, onClose }) => {
  const [history, setHistory] = useState<PriceHistoryEntry[]>([]);
  const [config, setConfig] = useState<PricingConfigDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([TaskRepository.getPriceHistory(50), TaskRepository.getPricingConfig()])
      .then(([h, c]) => {
        if (cancelled) return;
        setHistory(h);
        setConfig(c);
      })
      .catch(err => Logger.error('Error loading pricing data', err))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [isOpen]);

  const handleRunNow = async () => {
    setRunning(true);
    try {
      await TaskRepository.runPricingNow();
      const fresh = await TaskRepository.getPriceHistory(50);
      setHistory(fresh);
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
      await TaskRepository.updatePricingConfig({
        enabled: config.enabled,
        lookbackDays: Number(config.lookbackDays),
        weightCompletion: Number(config.weightCompletion),
        weightDifficulty: Number(config.weightDifficulty),
        completionThresholdLow: Number(config.completionThresholdLow),
        completionThresholdHigh: Number(config.completionThresholdHigh),
        minMultiplier: Number(config.minMultiplier),
        maxMultiplier: Number(config.maxMultiplier),
        maxDailyChange: Number(config.maxDailyChange),
        cronExpression: String(config.cronExpression),
        cronTimezone: String(config.cronTimezone),
      });
      setSavedAt(Date.now());
      setTimeout(() => setSavedAt(null), 2500);
    } catch (err) {
      Logger.error('Error saving pricing config', err);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[10000] bg-black/60 flex items-center justify-center p-4 overflow-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-gradient-to-r from-purple-600 to-pink-500 text-white p-5 flex items-center justify-between rounded-t-3xl">
          <div>
            <h2 className="text-xl font-bold">🪙 Precios dinámicos</h2>
            <p className="text-sm text-white/80">Historial y configuración del algoritmo</p>
          </div>
          <button
            onClick={onClose}
            className="bg-white/20 hover:bg-white/30 rounded-full px-3 py-1 text-sm font-bold"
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
                  <span className="font-semibold">Habilitar ajuste automático</span>
                </label>

                <Field label="Ventana (días)" value={config.lookbackDays} onChange={v => handleConfigChange('lookbackDays', v)} step={1} min={1} max={30} />
                <Field label="Peso completación (w₁)" value={config.weightCompletion} onChange={v => handleConfigChange('weightCompletion', v)} step={0.05} min={0} max={1} />
                <Field label="Peso dificultad (w₂)" value={config.weightDifficulty} onChange={v => handleConfigChange('weightDifficulty', v)} step={0.05} min={0} max={1} />
                <Field label="Umbral bajo (sube precio si <)" value={config.completionThresholdLow} onChange={v => handleConfigChange('completionThresholdLow', v)} step={0.05} min={0} max={1} />
                <Field label="Umbral alto (baja precio si >)" value={config.completionThresholdHigh} onChange={v => handleConfigChange('completionThresholdHigh', v)} step={0.05} min={0} max={1} />
                <Field label="Multiplicador mínimo" value={config.minMultiplier} onChange={v => handleConfigChange('minMultiplier', v)} step={0.05} min={0.1} max={1} />
                <Field label="Multiplicador máximo" value={config.maxMultiplier} onChange={v => handleConfigChange('maxMultiplier', v)} step={0.1} min={1} max={5} />
                <Field label="Cambio máximo diario" value={config.maxDailyChange} onChange={v => handleConfigChange('maxDailyChange', v)} step={0.05} min={0.05} max={1} />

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
            <h3 className="text-lg font-bold text-gray-800 mb-3">📜 Historial reciente</h3>
            {loading ? (
              <p className="text-gray-500 text-sm">Cargando historial...</p>
            ) : history.length === 0 ? (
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

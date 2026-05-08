/**
 * useHomeAssistantConfig
 * Hook para leer y persistir la configuración de Home Assistant en localStorage.
 */
import { useState, useCallback } from 'react';
import {
  getHAConfig,
  saveHAConfig,
  testHAConnection,
  type HABrowserConfig,
} from '../services/homeassistant.browser';

export function useHomeAssistantConfig() {
  const [config, setConfigState] = useState<HABrowserConfig>(getHAConfig);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const updateConfig = useCallback((partial: Partial<HABrowserConfig>) => {
    setConfigState(prev => {
      const next = { ...prev, ...partial };
      saveHAConfig(next);
      return next;
    });
  }, []);

  const testConnection = useCallback(async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testHAConnection();
      setTestResult(result);
    } finally {
      setTesting(false);
    }
  }, []);

  return { config, updateConfig, testing, testResult, testConnection };
}

/**
 * Calendar Config Component
 * Componente para configurar la URL del feed ICS del calendario
 */
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Calendar, Save, X, AlertCircle, CheckCircle } from 'lucide-react';
import { useICSCalendar } from '../hooks/useICSCalendar';

interface CalendarConfigProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CalendarConfig: React.FC<CalendarConfigProps> = ({ isOpen, onClose }) => {
  const { setFeedUrl, refreshEvents, isConfigured, feedUrl } = useICSCalendar();
  const [inputUrl, setInputUrl] = useState(feedUrl || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSave = async () => {
    if (!inputUrl.trim()) {
      setError('Por favor ingresa una URL válida');
      return;
    }

    // Validar que sea una URL válida
    try {
      new URL(inputUrl);
    } catch {
      setError('La URL no es válida');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      setFeedUrl(inputUrl.trim());
      await refreshEvents();
      setSuccess(true);
      
      // Cerrar modal después de 1 segundo
      setTimeout(() => {
        onClose();
        setSuccess(false);
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al conectar con el calendario');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setInputUrl(feedUrl || '');
    setError(null);
    setSuccess(false);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center">
              <Calendar size={24} className="text-purple-600" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-900">
                Configurar Calendario
              </h2>
              <p className="text-sm text-gray-500">
                Conecta con tu calendario ICS
              </p>
            </div>
          </div>
          <button
            onClick={handleCancel}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <X size={20} className="text-gray-500" />
          </button>
        </div>

        {/* Form */}
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              URL del Feed ICS
            </label>
            <input
              type="url"
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
              placeholder="https://calendar.google.com/calendar/ical/..."
              className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent outline-none"
            />
            <p className="text-xs text-gray-500 mt-2">
              Pega aquí la URL pública del calendario ICS de tu hijo/a
            </p>
          </div>

          {/* Estado actual */}
          {isConfigured && (
            <div className="bg-green-50 border border-green-200 rounded-xl p-3">
              <div className="flex items-center gap-2">
                <CheckCircle size={16} className="text-green-600" />
                <span className="text-sm text-green-800">
                  Calendario configurado correctamente
                </span>
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3">
              <div className="flex items-center gap-2">
                <AlertCircle size={16} className="text-red-600" />
                <span className="text-sm text-red-800">{error}</span>
              </div>
            </div>
          )}

          {/* Success */}
          {success && (
            <div className="bg-green-50 border border-green-200 rounded-xl p-3">
              <div className="flex items-center gap-2">
                <CheckCircle size={16} className="text-green-600" />
                <span className="text-sm text-green-800">
                  ¡Calendario conectado exitosamente!
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-3 mt-6">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleCancel}
            className="flex-1 px-4 py-3 border border-gray-200 rounded-xl text-gray-700 font-medium hover:bg-gray-50 transition-colors"
          >
            Cancelar
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleSave}
            disabled={saving || success}
            className="flex-1 px-4 py-3 bg-purple-600 text-white rounded-xl font-medium hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            {saving ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Conectando...
              </>
            ) : success ? (
              <>
                <CheckCircle size={16} />
                Conectado
              </>
            ) : (
              <>
                <Save size={16} />
                Guardar
              </>
            )}
          </motion.button>
        </div>

        {/* Help */}
        <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-xl">
          <p className="text-xs text-blue-800">
            💡 <strong>¿Cómo obtener la URL?</strong><br />
            En Google Calendar: Configuración → Calendarios → [Tu calendario] → Integrar calendario → URL ICS pública
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
};
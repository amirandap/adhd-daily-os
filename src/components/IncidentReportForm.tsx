import { useState, useEffect, useRef } from 'react';
import { X, Save, AlertCircle, CheckCircle2, FileText, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { IncidentRepository } from '../core/services/api.service';
import { Logger } from '../utils/logger';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

import { INITIAL_FORM_DATA, LUGARES, PERSONAS, type IncidentFormData } from './incident/incidentFormData';
import { IncidentDetailSections, type CheckboxField } from './incident/IncidentDetailSections';
import { useChildName } from '../hooks/useChildName';

export const IncidentReportForm: React.FC = () => {
  const navigate = useNavigate();
  const childName = useChildName();
  const { confirm, dialog } = useConfirmDialog();
  const [formData, setFormData] = useState<IncidentFormData>(INITIAL_FORM_DATA);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error' | 'draft'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [showDraftsList, setShowDraftsList] = useState(false);
  const [savedDrafts, setSavedDrafts] = useState<Array<{id: string, fecha: string, preview: string}>>([]);
  const [showFullForm, setShowFullForm] = useState(false);

  // Cargar borradores guardados y último borrador al iniciar
  useEffect(() => {
    // Cargar lista de borradores
    // (un borrador corrupto en localStorage no debe tumbar el formulario)
    try {
      const draftsJson = localStorage.getItem('incident_drafts_list');
      if (draftsJson) {
        setSavedDrafts(JSON.parse(draftsJson));
      }
    } catch {
      localStorage.removeItem('incident_drafts_list');
    }

    // Cargar último borrador si existe
    try {
      const lastDraft = localStorage.getItem('incident_current_draft');
      if (lastDraft) {
        setFormData(JSON.parse(lastDraft));
      }
    } catch {
      localStorage.removeItem('incident_current_draft');
    }
  }, []);

  // Último estado del formulario para el autoguardado (el intervalo es estable)
  const formDataRef = useRef(formData);
  useEffect(() => { formDataRef.current = formData; }, [formData]);

  // Auto-guardar borrador cada 30 segundos
  useEffect(() => {
    const autoSaveInterval = setInterval(() => {
      const current = formDataRef.current;
      if (current.descripcionComportamiento || current.fecha !== INITIAL_FORM_DATA.fecha) {
        localStorage.setItem('incident_current_draft', JSON.stringify(current));
      }
    }, 30000); // 30 segundos

    return () => clearInterval(autoSaveInterval);
  }, []);

  const handleInputChange = (field: keyof IncidentFormData, value: string | number | string[]) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleCheckboxChange = (field: CheckboxField, value: string) => {
    setFormData(prev => {
      const current = prev[field] as string[];
      if (current.includes(value)) {
        return { ...prev, [field]: current.filter(v => v !== value) };
      } else {
        return { ...prev, [field]: [...current, value] };
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmitStatus('idle');
    setErrorMessage('');

    try {
      // id/child_id/timestamps are assigned server-side — only send the form fields.
      await IncidentRepository.create({
        fecha: formData.fecha,
        horaInicio: formData.horaInicio,
        duracion: formData.duracion === '' ? null : formData.duracion,
        lugar: formData.lugar,
        personasPresentes: formData.personasPresentes,
        actividadAntes: formData.actividadAntes,
        disparador: formData.disparador,
        descripcionComportamiento: formData.descripcionComportamiento,
        emocionesObservadas: formData.emocionesObservadas,
        intensidad: formData.intensidad === '' ? null : formData.intensidad,
        pudoComunicar: formData.pudoComunicar,
        comunicacionDetalle: formData.comunicacionDetalle,
        estrategiasUsadas: formData.estrategiasUsadas,
        eficaciaEstrategia: formData.eficaciaEstrategia,
        intervencionDisciplinaria: formData.intervencionDisciplinaria,
        consecuenciaInmediata: formData.consecuenciaInmediata,
        lesionDano: formData.lesionDano,
        descripcionLesion: formData.descripcionLesion,
        testigosExternos: formData.testigosExternos,
        factorFisico: formData.factorFisico,
        notasAdicionales: formData.notasAdicionales,
        accionesSeguimiento: formData.accionesSeguimiento,
        detalleAccion: formData.detalleAccion,
        responsable: formData.responsable,
      });

      setSubmitStatus('success');
      // Limpiar borrador guardado
      localStorage.removeItem('incident_current_draft');
      // Resetear formulario después de 2 segundos
      setTimeout(() => {
        setFormData(INITIAL_FORM_DATA);
        setSubmitStatus('idle');
      }, 2000);

    } catch (error) {
      Logger.error('Error al enviar formulario de incidente:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Error desconocido');
      setSubmitStatus('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveDraft = () => {
    try {
      const draftId = formData.id || `DRAFT-${Date.now()}`;
      const preview = formData.descripcionComportamiento
        ? formData.descripcionComportamiento.substring(0, 50) + '...'
        : `Incidente del ${formData.fecha}`;

      // Guardar borrador actual
      const draftData = { ...formData, id: draftId };
      localStorage.setItem(`incident_draft_${draftId}`, JSON.stringify(draftData));
      localStorage.setItem('incident_current_draft', JSON.stringify(draftData));

      // Actualizar lista de borradores
      const draftsJson = localStorage.getItem('incident_drafts_list');
      const existingDrafts = draftsJson ? JSON.parse(draftsJson) : [];

      const newDraft = { id: draftId, fecha: formData.fecha, preview };
      const updatedDrafts = [newDraft, ...existingDrafts.filter((d: {id: string}) => d.id !== draftId)];

      localStorage.setItem('incident_drafts_list', JSON.stringify(updatedDrafts));
      setSavedDrafts(updatedDrafts);

      setSubmitStatus('draft');
      setTimeout(() => setSubmitStatus('idle'), 2000);
    } catch (error) {
      Logger.error('Error guardando borrador:', error);
      setErrorMessage('Error al guardar borrador');
      setSubmitStatus('error');
    }
  };

  const handleLoadDraft = (draftId: string) => {
    try {
      const draftJson = localStorage.getItem(`incident_draft_${draftId}`);
      if (draftJson) {
        setFormData(JSON.parse(draftJson));
        setShowDraftsList(false);
        setSubmitStatus('idle');
      }
    } catch (error) {
      Logger.error('Error cargando borrador:', error);
    }
  };

  const handleDeleteDraft = (draftId: string) => {
    try {
      localStorage.removeItem(`incident_draft_${draftId}`);
      const updatedDrafts = savedDrafts.filter(d => d.id !== draftId);
      localStorage.setItem('incident_drafts_list', JSON.stringify(updatedDrafts));
      setSavedDrafts(updatedDrafts);
    } catch (error) {
      Logger.error('Error eliminando borrador:', error);
    }
  };

  const handleReset = async () => {
    const accepted = await confirm({
      title: '¿Limpiar el formulario?',
      message: 'Se perderán los datos que no hayas guardado.',
      confirmLabel: 'Sí, limpiar formulario',
      destructive: true,
    });
    if (!accepted) return;
    setFormData(INITIAL_FORM_DATA);
    setSubmitStatus('idle');
    setErrorMessage('');
    localStorage.removeItem('incident_current_draft');
  };

  return (
    <div className="w-full min-h-dvh bg-linear-to-br from-purple-50 via-blue-50 to-pink-50 p-4 md:p-8">
      <div className="max-w-4xl mx-auto pb-20">
        {/* Header con navegación */}
        <div className="bg-white rounded-2xl shadow-lg p-6 mb-6">
          <div className="flex items-start justify-between mb-4">
            <div className="flex-1">
              <h1 className="text-3xl font-bold text-gray-800 mb-2">
                📋 Registro de Incidentes
              </h1>
              <p className="text-gray-600">
                Formulario para documentar incidentes de comportamiento de {childName}
              </p>
            </div>
            <button
              onClick={() => navigate('/')}
              className="min-h-11 min-w-11 flex items-center justify-center bg-gray-100 rounded-full hover:bg-gray-200 transition-colors"
              aria-label="Volver al inicio"
            >
              <ArrowLeft size={24} className="text-gray-700" aria-hidden="true" />
            </button>
          </div>

          {/* Botones de acción rápida */}
          <div className="flex gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setShowDraftsList(!showDraftsList)}
              className="px-4 py-2 bg-blue-100 text-blue-700 rounded-lg hover:bg-blue-200 transition-colors flex items-center gap-2"
            >
              <FileText size={18} />
              Ver borradores ({savedDrafts.length})
            </button>
            <button
              type="button"
              onClick={handleSaveDraft}
              className="px-4 py-2 bg-amber-100 text-amber-700 rounded-lg hover:bg-amber-200 transition-colors flex items-center gap-2"
            >
              <Save size={18} />
              Guardar borrador
            </button>
          </div>
        </div>

        {/* Lista de borradores guardados */}
        {showDraftsList && savedDrafts.length > 0 && (
          <div className="bg-white rounded-2xl shadow-lg p-6 mb-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">📝 Borradores Guardados</h2>
            <div className="space-y-3">
              {savedDrafts.map(draft => (
                <div key={draft.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div className="flex-1">
                    <p className="font-semibold text-gray-800">{draft.fecha}</p>
                    <p className="text-sm text-gray-600">{draft.preview}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadDraft(draft.id)}
                      className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
                    >
                      Cargar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDraft(draft.id)}
                      className="px-3 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Status Messages */}
        {submitStatus === 'success' && (
          <div className="bg-green-50 border-2 border-green-200 rounded-xl p-4 mb-6 flex items-center gap-3">
            <CheckCircle2 className="text-green-600" size={24} />
            <p className="text-green-800 font-medium">✅ Incidente registrado exitosamente</p>
          </div>
        )}

        {submitStatus === 'draft' && (
          <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-4 mb-6 flex items-center gap-3">
            <Save className="text-blue-600" size={24} />
            <p className="text-blue-800 font-medium">💾 Borrador guardado exitosamente</p>
          </div>
        )}

        {submitStatus === 'error' && (
          <div className="bg-red-50 border-2 border-red-200 rounded-xl p-4 mb-6 flex items-center gap-3">
            <AlertCircle className="text-red-600" size={24} />
            <div>
              <p className="text-red-800 font-medium">❌ Error al registrar incidente</p>
              <p className="text-red-600 text-sm">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-lg p-6 md:p-8">
          {/* Sección 1: Información Básica */}
          <div className="mb-8">
            <h2 className="text-xl font-bold text-purple-700 mb-4 pb-2 border-b-2 border-purple-200">
              📅 Información Básica
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="inc-f-1" className="block text-sm font-semibold text-gray-700 mb-2">
                  Fecha *
                </label>
                <input id="inc-f-1"
                  type="date"
                  value={formData.fecha}
                  onChange={(e) => handleInputChange('fecha', e.target.value)}
                  required
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                />
              </div>

              <div>
                <label htmlFor="inc-f-2" className="block text-sm font-semibold text-gray-700 mb-2">
                  Hora de inicio *
                </label>
                <input id="inc-f-2"
                  type="time"
                  value={formData.horaInicio}
                  onChange={(e) => handleInputChange('horaInicio', e.target.value)}
                  required
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                />
              </div>

              <div>
                <label htmlFor="inc-f-3" className="block text-sm font-semibold text-gray-700 mb-2">
                  Duración aproximada (minutos)
                </label>
                <input id="inc-f-3"
                  type="number"
                  value={formData.duracion}
                  onChange={(e) => handleInputChange('duracion', e.target.value ? parseInt(e.target.value) : '')}
                  min="0"
                  placeholder="0"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                />
              </div>

              <div>
                <label htmlFor="inc-f-4" className="block text-sm font-semibold text-gray-700 mb-2">
                  Lugar *
                </label>
                <select id="inc-f-4"
                  value={formData.lugar}
                  onChange={(e) => handleInputChange('lugar', e.target.value)}
                  required
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                >
                  <option value="">Seleccionar...</option>
                  {LUGARES.map(lugar => (
                    <option key={lugar} value={lugar}>{lugar}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="inc-f-5" className="block text-sm font-semibold text-gray-700 mb-2">
                  Responsable del registro *
                </label>
                <input id="inc-f-5"
                  type="text"
                  value={formData.responsable}
                  onChange={(e) => handleInputChange('responsable', e.target.value)}
                  required
                  placeholder="Tu nombre"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                />
              </div>
            </div>

            <div className="mt-4">
              <label id="inc-f-6" className="block text-sm font-semibold text-gray-700 mb-2">
                Personas presentes
              </label>
              <div role="group" aria-labelledby="inc-f-6" className="flex flex-wrap gap-2">
                {PERSONAS.map(persona => (
                  <label key={persona} className="inline-flex items-center px-4 py-2 bg-gray-50 rounded-lg cursor-pointer hover:bg-purple-50 transition-colors">
                    <input
                      type="checkbox"
                      checked={formData.personasPresentes.includes(persona)}
                      onChange={() => handleCheckboxChange('personasPresentes', persona)}
                      className="mr-2 w-4 h-4 text-purple-600"
                    />
                    <span className="text-sm font-medium text-gray-700">{persona}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Sección 2: Contexto del Incidente - VERSIÓN CORTA */}
          <div className="mb-8">
            <h2 className="text-xl font-bold text-blue-700 mb-4 pb-2 border-b-2 border-blue-200">
              🔍 Contexto del Incidente
            </h2>

            <div className="space-y-4">
              <div>
                <label htmlFor="inc-f-7" className="block text-sm font-semibold text-gray-700 mb-2">
                  Descripción objetiva del comportamiento *
                </label>
                <textarea id="inc-f-7"
                  value={formData.descripcionComportamiento}
                  onChange={(e) => handleInputChange('descripcionComportamiento', e.target.value)}
                  required
                  rows={4}
                  placeholder="Qué hizo: gritos, golpes, tirar objetos, cierres, correr, etc."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-blue-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 resize-none"
                />
              </div>

              <div>
                <label htmlFor="inc-f-8" className="block text-sm font-semibold text-gray-700 mb-2">
                  Intensidad (1-10)
                </label>
                <input id="inc-f-8"
                  type="number"
                  value={formData.intensidad}
                  onChange={(e) => handleInputChange('intensidad', e.target.value ? parseInt(e.target.value) : '')}
                  min="1"
                  max="10"
                  placeholder="1-10"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-blue-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                />
              </div>
            </div>

            {/* Botón para expandir/contraer formulario completo */}
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => setShowFullForm(!showFullForm)}
                className="px-6 py-3 bg-linear-to-r from-blue-500 to-purple-500 text-white rounded-xl font-semibold hover:from-blue-600 hover:to-purple-600 transition-all shadow-lg flex items-center gap-2 mx-auto"
              >
                {showFullForm ? '📝 Ocultar detalles adicionales' : '📋 Completar todos los detalles'}
              </button>
            </div>
          </div>

          {/* SECCIONES ADICIONALES - Solo si showFullForm es true */}
          {showFullForm && (
            <IncidentDetailSections
              childName={childName}
              formData={formData}
              onInputChange={handleInputChange}
              onCheckboxChange={handleCheckboxChange}
            />
          )}

          {/* Botones de Acción */}
          <div className="flex flex-col sm:flex-row gap-4 pt-6 border-t-2 border-gray-200">
            <button
              type="button"
              onClick={handleReset}
              disabled={isSubmitting}
              className="flex-1 px-6 py-3 bg-gray-200 text-gray-700 rounded-xl font-semibold hover:bg-gray-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <X size={20} />
              Limpiar formulario
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 px-6 py-3 bg-linear-to-r from-purple-600 to-pink-600 text-white rounded-xl font-semibold hover:from-purple-700 hover:to-pink-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg"
            >
              {isSubmitting ? (
                <>
                  <div className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent"></div>
                  Guardando...
                </>
              ) : (
                <>
                  <Save size={20} />
                  Guardar incidente
                </>
              )}
            </button>
          </div>
        </form>

        {/* Footer info */}
        <div className="mt-6 text-center text-sm text-gray-500">
          Los campos marcados con * son obligatorios
        </div>
      </div>
      {dialog}
    </div>
  );
};

export default IncidentReportForm;

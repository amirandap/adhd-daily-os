import React, { useState, useEffect } from 'react';
import { X, Save, AlertCircle, CheckCircle2, FileText, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface IncidentFormData {
  id: string;
  fecha: string;
  horaInicio: string;
  duracion: number | '';
  lugar: 'Casa' | 'Escuela' | 'Parque' | 'Otro' | '';
  personasPresentes: string[];
  actividadAntes: string;
  disparador: string;
  descripcionComportamiento: string;
  emocionesObservadas: string[];
  intensidad: number | '';
  pudoComunicar: 'Sí' | 'No' | 'Parcial' | '';
  comunicacionDetalle: string;
  estrategiasUsadas: string[];
  eficaciaEstrategia: 'Muy eficaz' | 'Algo eficaz' | 'Poco eficaz' | 'No funcionó' | '';
  intervencionDisciplinaria: string;
  consecuenciaInmediata: string;
  lesionDano: 'No' | 'Sí' | '';
  descripcionLesion: string;
  testigosExternos: string;
  factorFisico: string[];
  notasAdicionales: string;
  accionesSeguimiento: string[];
  detalleAccion: string;
  responsable: string;
}

const INITIAL_FORM_DATA: IncidentFormData = {
  id: '',
  fecha: new Date().toISOString().split('T')[0],
  horaInicio: new Date().toTimeString().slice(0, 5),
  duracion: '',
  lugar: '',
  personasPresentes: [],
  actividadAntes: '',
  disparador: '',
  descripcionComportamiento: '',
  emocionesObservadas: [],
  intensidad: '',
  pudoComunicar: '',
  comunicacionDetalle: '',
  estrategiasUsadas: [],
  eficaciaEstrategia: '',
  intervencionDisciplinaria: '',
  consecuenciaInmediata: '',
  lesionDano: '',
  descripcionLesion: '',
  testigosExternos: '',
  factorFisico: [],
  notasAdicionales: '',
  accionesSeguimiento: [],
  detalleAccion: '',
  responsable: ''
};

const LUGARES = ['Casa', 'Escuela', 'Parque', 'Otro'];
const PERSONAS = ['Papá', 'Mamá', 'Nana', 'Maestro/a', 'Vecinito', 'Otros'];
const EMOCIONES = ['Enojo', 'Frustración', 'Vergüenza', 'Miedo', 'Tristeza', 'Otro'];
const ESTRATEGIAS = [
  'Tiempo de calma guiada',
  'Retiro a espacio seguro',
  'Oferta de opción',
  'Cambio de actividad',
  'Redirección',
  'Contacto físico breve y seguro',
  'Respiración guiada',
  'Otra'
];
const EFICACIA = ['Muy eficaz', 'Algo eficaz', 'Poco eficaz', 'No funcionó'];
const FACTORES_FISICOS = ['Hambre', 'Sueño', 'Dolor', 'Medicación', 'Cambio de rutina', 'Ninguno'];
const ACCIONES = [
  'Reforzamiento positivo planificado',
  'Revisar medicación con médico',
  'Ajustar rutina',
  'Reunión con escuela',
  'Evaluación psicológica',
  'Otra'
];

export const IncidentReportForm: React.FC = () => {
  const navigate = useNavigate();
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
    const draftsJson = localStorage.getItem('incident_drafts_list');
    if (draftsJson) {
      setSavedDrafts(JSON.parse(draftsJson));
    }

    // Cargar último borrador si existe
    const lastDraft = localStorage.getItem('incident_current_draft');
    if (lastDraft) {
      setFormData(JSON.parse(lastDraft));
    }
  }, []);

  // Auto-guardar borrador cada 30 segundos
  useEffect(() => {
    const autoSaveInterval = setInterval(() => {
      if (formData.descripcionComportamiento || formData.fecha !== INITIAL_FORM_DATA.fecha) {
        localStorage.setItem('incident_current_draft', JSON.stringify(formData));
      }
    }, 30000); // 30 segundos

    return () => clearInterval(autoSaveInterval);
  }, [formData]);

  // Permitir scroll en esta vista
  useEffect(() => {
    document.body.style.overflow = 'auto';
    return () => {
      document.body.style.overflow = 'hidden';
    };
  }, []);

  const handleInputChange = (field: keyof IncidentFormData, value: string | number | string[]) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleCheckboxChange = (field: 'personasPresentes' | 'emocionesObservadas' | 'estrategiasUsadas' | 'factorFisico' | 'accionesSeguimiento', value: string) => {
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
      // Preparar datos para Airtable
      const airtableData = {
        fields: {
          'ID': formData.id || `INC-${Date.now()}`,
          'Fecha': formData.fecha,
          'Hora de inicio': `${formData.fecha}T${formData.horaInicio}:00`,
          'Duración aproximada (min)': formData.duracion || 0,
          'Lugar': formData.lugar,
          'Personas presentes': formData.personasPresentes,
          'Actividad inmediata antes': formData.actividadAntes,
          'Posible disparador': formData.disparador,
          'Descripción objetiva del comportamiento': formData.descripcionComportamiento,
          'Emociones observadas': formData.emocionesObservadas,
          'Intensidad (1-10)': formData.intensidad || 0,
          '¿Pudo comunicar por palabra?': formData.pudoComunicar,
          'Comunicación verbal (detalle)': formData.comunicacionDetalle,
          'Estrategias de contención usadas': formData.estrategiasUsadas,
          'Eficacia de la estrategia': formData.eficaciaEstrategia,
          'Intervención disciplinaria aplicada': formData.intervencionDisciplinaria,
          'Consecuencia inmediata': formData.consecuenciaInmediata,
          'Lesión o daño material': formData.lesionDano,
          'Descripción lesión/daño': formData.descripcionLesion,
          'Testigos externos': formData.testigosExternos,
          'Posible factor físico': formData.factorFisico,
          'Notas adicionales': formData.notasAdicionales,
          'Acción sugerida / seguimiento': formData.accionesSeguimiento,
          'Detalle acción sugerida': formData.detalleAccion,
          'Responsable del registro': formData.responsable
        }
      };

      // Enviar a Airtable
      const response = await fetch('https://api.airtable.com/v0/appXXXXXXXXXXXXXX/Registro%20de%20Incidentes', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ***REDACTED-AIRTABLE-TOKEN***',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(airtableData)
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || 'Error al guardar el incidente');
      }

      setSubmitStatus('success');
      // Limpiar borrador guardado
      localStorage.removeItem('incident_current_draft');
      // Resetear formulario después de 2 segundos
      setTimeout(() => {
        setFormData(INITIAL_FORM_DATA);
        setSubmitStatus('idle');
      }, 2000);

    } catch (error) {
      console.error('Error al enviar formulario:', error);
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
      console.error('Error guardando borrador:', error);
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
      console.error('Error cargando borrador:', error);
    }
  };

  const handleDeleteDraft = (draftId: string) => {
    try {
      localStorage.removeItem(`incident_draft_${draftId}`);
      const updatedDrafts = savedDrafts.filter(d => d.id !== draftId);
      localStorage.setItem('incident_drafts_list', JSON.stringify(updatedDrafts));
      setSavedDrafts(updatedDrafts);
    } catch (error) {
      console.error('Error eliminando borrador:', error);
    }
  };

  const handleReset = () => {
    if (window.confirm('¿Estás seguro de limpiar el formulario? Se perderán los datos no guardados.')) {
      setFormData(INITIAL_FORM_DATA);
      setSubmitStatus('idle');
      setErrorMessage('');
      localStorage.removeItem('incident_current_draft');
    }
  };

  return (
    <div className="w-full min-h-screen bg-gradient-to-br from-purple-50 via-blue-50 to-pink-50 p-4 md:p-8">
      <div className="max-w-4xl mx-auto pb-20">
        {/* Header con navegación */}
        <div className="bg-white rounded-2xl shadow-lg p-6 mb-6">
          <div className="flex items-start justify-between mb-4">
            <div className="flex-1">
              <h1 className="text-3xl font-bold text-gray-800 mb-2">
                📋 Registro de Incidentes
              </h1>
              <p className="text-gray-600">
                Formulario para documentar incidentes de comportamiento de Chichi
              </p>
            </div>
            <button
              onClick={() => navigate('/')}
              className="p-3 bg-gray-100 rounded-full hover:bg-gray-200 transition-colors"
              title="Volver al inicio"
            >
              <ArrowLeft size={24} className="text-gray-700" />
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
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  ID del Incidente
                </label>
                <input
                  type="text"
                  value={formData.id}
                  onChange={(e) => handleInputChange('id', e.target.value)}
                  placeholder="Dejar vacío para auto-generar"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Fecha *
                </label>
                <input
                  type="date"
                  value={formData.fecha}
                  onChange={(e) => handleInputChange('fecha', e.target.value)}
                  required
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Hora de inicio *
                </label>
                <input
                  type="time"
                  value={formData.horaInicio}
                  onChange={(e) => handleInputChange('horaInicio', e.target.value)}
                  required
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Duración aproximada (minutos)
                </label>
                <input
                  type="number"
                  value={formData.duracion}
                  onChange={(e) => handleInputChange('duracion', e.target.value ? parseInt(e.target.value) : '')}
                  min="0"
                  placeholder="0"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Lugar *
                </label>
                <select
                  value={formData.lugar}
                  onChange={(e) => handleInputChange('lugar', e.target.value)}
                  required
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-none"
                >
                  <option value="">Seleccionar...</option>
                  {LUGARES.map(lugar => (
                    <option key={lugar} value={lugar}>{lugar}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Responsable del registro *
                </label>
                <input
                  type="text"
                  value={formData.responsable}
                  onChange={(e) => handleInputChange('responsable', e.target.value)}
                  required
                  placeholder="Tu nombre"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Personas presentes
              </label>
              <div className="flex flex-wrap gap-2">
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
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Descripción objetiva del comportamiento *
                </label>
                <textarea
                  value={formData.descripcionComportamiento}
                  onChange={(e) => handleInputChange('descripcionComportamiento', e.target.value)}
                  required
                  rows={4}
                  placeholder="Qué hizo: gritos, golpes, tirar objetos, cierres, correr, etc."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-blue-400 focus:outline-none resize-none"
                />
              </div>
              
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Intensidad (1-10)
                </label>
                <input
                  type="number"
                  value={formData.intensidad}
                  onChange={(e) => handleInputChange('intensidad', e.target.value ? parseInt(e.target.value) : '')}
                  min="1"
                  max="10"
                  placeholder="1-10"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-blue-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Botón para expandir/contraer formulario completo */}
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => setShowFullForm(!showFullForm)}
                className="px-6 py-3 bg-gradient-to-r from-blue-500 to-purple-500 text-white rounded-xl font-semibold hover:from-blue-600 hover:to-purple-600 transition-all shadow-lg flex items-center gap-2 mx-auto"
              >
                {showFullForm ? '📝 Ocultar detalles adicionales' : '📋 Completar todos los detalles'}
              </button>
            </div>
          </div>

          {/* SECCIONES ADICIONALES - Solo si showFullForm es true */}
          {showFullForm && (
            <>
          {/* Sección 2B: Más Contexto del Incidente */}
          <div className="mb-8">
            <h2 className="text-xl font-bold text-blue-700 mb-4 pb-2 border-b-2 border-blue-200">
              🔍 Más Contexto del Incidente
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Actividad inmediata antes (antecedente)
                </label>
                <input
                  type="text"
                  value={formData.actividadAntes}
                  onChange={(e) => handleInputChange('actividadAntes', e.target.value)}
                  placeholder="ej. almuerzo, tarea, pantalla, transición"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-blue-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Posible disparador
                </label>
                <input
                  type="text"
                  value={formData.disparador}
                  onChange={(e) => handleInputChange('disparador', e.target.value)}
                  placeholder="ej. 'se lo pedí', 'otro niño le quitó un juguete'"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-blue-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Descripción objetiva del comportamiento *
                </label>
                <textarea
                  value={formData.descripcionComportamiento}
                  onChange={(e) => handleInputChange('descripcionComportamiento', e.target.value)}
                  required
                  rows={4}
                  placeholder="Qué hizo: gritos, golpes, tirar objetos, cierres, correr, etc."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-blue-400 focus:outline-none resize-none"
                />
              </div>
            </div>
          </div>

          {/* Sección 3: Estado Emocional */}
          <div className="mb-8">
            <h2 className="text-xl font-bold text-pink-700 mb-4 pb-2 border-b-2 border-pink-200">
              💭 Estado Emocional
            </h2>

            <div className="mb-4">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Emociones observadas (según Chichi)
              </label>
              <div className="flex flex-wrap gap-2">
                {EMOCIONES.map(emocion => (
                  <label key={emocion} className="inline-flex items-center px-4 py-2 bg-gray-50 rounded-lg cursor-pointer hover:bg-pink-50 transition-colors">
                    <input
                      type="checkbox"
                      checked={formData.emocionesObservadas.includes(emocion)}
                      onChange={() => handleCheckboxChange('emocionesObservadas', emocion)}
                      className="mr-2 w-4 h-4 text-pink-600"
                    />
                    <span className="text-sm font-medium text-gray-700">{emocion}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Intensidad (1-10)
                </label>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={formData.intensidad || 5}
                  onChange={(e) => handleInputChange('intensidad', parseInt(e.target.value))}
                  className="w-full"
                />
                <div className="text-center text-2xl font-bold text-pink-600 mt-2">
                  {formData.intensidad || 5}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  ¿Pudo comunicar por palabra lo que sentía?
                </label>
                <select
                  value={formData.pudoComunicar}
                  onChange={(e) => handleInputChange('pudoComunicar', e.target.value)}
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-pink-400 focus:outline-none"
                >
                  <option value="">Seleccionar...</option>
                  <option value="Sí">Sí</option>
                  <option value="No">No</option>
                  <option value="Parcial">Parcial</option>
                </select>
              </div>
            </div>

            {formData.pudoComunicar && formData.pudoComunicar !== 'No' && (
              <div className="mt-4">
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  ¿Qué dijo exactamente?
                </label>
                <textarea
                  value={formData.comunicacionDetalle}
                  onChange={(e) => handleInputChange('comunicacionDetalle', e.target.value)}
                  rows={2}
                  placeholder="Descripción de lo que comunicó..."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-pink-400 focus:outline-none resize-none"
                />
              </div>
            )}
          </div>

          {/* Sección 4: Intervención */}
          <div className="mb-8">
            <h2 className="text-xl font-bold text-green-700 mb-4 pb-2 border-b-2 border-green-200">
              🛡️ Intervención y Estrategias
            </h2>

            <div className="mb-4">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Estrategias de contención usadas
              </label>
              <div className="flex flex-wrap gap-2">
                {ESTRATEGIAS.map(estrategia => (
                  <label key={estrategia} className="inline-flex items-center px-4 py-2 bg-gray-50 rounded-lg cursor-pointer hover:bg-green-50 transition-colors">
                    <input
                      type="checkbox"
                      checked={formData.estrategiasUsadas.includes(estrategia)}
                      onChange={() => handleCheckboxChange('estrategiasUsadas', estrategia)}
                      className="mr-2 w-4 h-4 text-green-600"
                    />
                    <span className="text-sm font-medium text-gray-700">{estrategia}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Eficacia de la estrategia
                </label>
                <select
                  value={formData.eficaciaEstrategia}
                  onChange={(e) => handleInputChange('eficaciaEstrategia', e.target.value)}
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-green-400 focus:outline-none"
                >
                  <option value="">Seleccionar...</option>
                  {EFICACIA.map(eficacia => (
                    <option key={eficacia} value={eficacia}>{eficacia}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Intervención disciplinaria aplicada
                </label>
                <input
                  type="text"
                  value={formData.intervencionDisciplinaria}
                  onChange={(e) => handleInputChange('intervencionDisciplinaria', e.target.value)}
                  placeholder="Límites aplicados y cómo (evitar castigos)"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-green-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Consecuencia inmediata (qué pasó después)
                </label>
                <textarea
                  value={formData.consecuenciaInmediata}
                  onChange={(e) => handleInputChange('consecuenciaInmediata', e.target.value)}
                  rows={3}
                  placeholder="Calmó, cayó al suelo, se fue a su cuarto, etc."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-green-400 focus:outline-none resize-none"
                />
              </div>
            </div>
          </div>

          {/* Sección 5: Factores Adicionales */}
          <div className="mb-8">
            <h2 className="text-xl font-bold text-orange-700 mb-4 pb-2 border-b-2 border-orange-200">
              ⚠️ Factores Adicionales
            </h2>

            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Lesión o daño material
                  </label>
                  <select
                    value={formData.lesionDano}
                    onChange={(e) => handleInputChange('lesionDano', e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-orange-400 focus:outline-none"
                  >
                    <option value="">Seleccionar...</option>
                    <option value="No">No</option>
                    <option value="Sí">Sí</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Testigos externos
                  </label>
                  <input
                    type="text"
                    value={formData.testigosExternos}
                    onChange={(e) => handleInputChange('testigosExternos', e.target.value)}
                    placeholder="Otros niños, vecinos, etc."
                    className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-orange-400 focus:outline-none"
                  />
                </div>
              </div>

              {formData.lesionDano === 'Sí' && (
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Descripción de lesión o daño
                  </label>
                  <textarea
                    value={formData.descripcionLesion}
                    onChange={(e) => handleInputChange('descripcionLesion', e.target.value)}
                    rows={2}
                    placeholder="Describir la lesión o daño material..."
                    className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-orange-400 focus:outline-none resize-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Posibles factores físicos
                </label>
                <div className="flex flex-wrap gap-2">
                  {FACTORES_FISICOS.map(factor => (
                    <label key={factor} className="inline-flex items-center px-4 py-2 bg-gray-50 rounded-lg cursor-pointer hover:bg-orange-50 transition-colors">
                      <input
                        type="checkbox"
                        checked={formData.factorFisico.includes(factor)}
                        onChange={() => handleCheckboxChange('factorFisico', factor)}
                        className="mr-2 w-4 h-4 text-orange-600"
                      />
                      <span className="text-sm font-medium text-gray-700">{factor}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Sección 6: Seguimiento */}
          <div className="mb-8">
            <h2 className="text-xl font-bold text-indigo-700 mb-4 pb-2 border-b-2 border-indigo-200">
              📌 Notas y Seguimiento
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Notas adicionales / Observaciones del adulto
                </label>
                <textarea
                  value={formData.notasAdicionales}
                  onChange={(e) => handleInputChange('notasAdicionales', e.target.value)}
                  rows={4}
                  placeholder="Cualquier observación adicional que consideres relevante..."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-indigo-400 focus:outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Acción sugerida / Seguimiento
                </label>
                <div className="flex flex-wrap gap-2">
                  {ACCIONES.map(accion => (
                    <label key={accion} className="inline-flex items-center px-4 py-2 bg-gray-50 rounded-lg cursor-pointer hover:bg-indigo-50 transition-colors">
                      <input
                        type="checkbox"
                        checked={formData.accionesSeguimiento.includes(accion)}
                        onChange={() => handleCheckboxChange('accionesSeguimiento', accion)}
                        className="mr-2 w-4 h-4 text-indigo-600"
                      />
                      <span className="text-sm font-medium text-gray-700">{accion}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Detalle de acción sugerida
                </label>
                <textarea
                  value={formData.detalleAccion}
                  onChange={(e) => handleInputChange('detalleAccion', e.target.value)}
                  rows={3}
                  placeholder="Descripción específica de las acciones de seguimiento..."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-indigo-400 focus:outline-none resize-none"
                />
              </div>
            </div>
          </div>
          </>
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
              className="flex-1 px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 text-white rounded-xl font-semibold hover:from-purple-700 hover:to-pink-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg"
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
    </div>
  );
};

export default IncidentReportForm;

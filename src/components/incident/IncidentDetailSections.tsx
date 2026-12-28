import type { IncidentFormData } from './incidentFormData';
import {
  EMOCIONES,
  ESTRATEGIAS,
  EFICACIA,
  FACTORES_FISICOS,
  ACCIONES
} from './incidentFormData';

export type CheckboxField =
  | 'personasPresentes'
  | 'emocionesObservadas'
  | 'estrategiasUsadas'
  | 'factorFisico'
  | 'accionesSeguimiento';

interface IncidentDetailSectionsProps {
  childName: string;
  formData: IncidentFormData;
  onInputChange: (field: keyof IncidentFormData, value: string | number | string[]) => void;
  onCheckboxChange: (field: CheckboxField, value: string) => void;
}

/** Secciones adicionales del formulario (visibles solo al expandir "todos los detalles"). */
export const IncidentDetailSections: React.FC<IncidentDetailSectionsProps> = ({
  childName,
  formData,
  onInputChange: handleInputChange,
  onCheckboxChange: handleCheckboxChange
}) => (
  <>
          {/* Sección 2B: Más Contexto del Incidente */}
          <div className="mb-8">
            <h2 className="text-xl font-bold text-blue-700 mb-4 pb-2 border-b-2 border-blue-200">
              🔍 Más Contexto del Incidente
            </h2>

            <div className="space-y-4">
              <div>
                <label htmlFor="inc-d-1" className="block text-sm font-semibold text-gray-700 mb-2">
                  Actividad inmediata antes (antecedente)
                </label>
                <input id="inc-d-1"
                  type="text"
                  value={formData.actividadAntes}
                  onChange={(e) => handleInputChange('actividadAntes', e.target.value)}
                  placeholder="ej. almuerzo, tarea, pantalla, transición"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-blue-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                />
              </div>

              <div>
                <label htmlFor="inc-d-2" className="block text-sm font-semibold text-gray-700 mb-2">
                  Posible disparador
                </label>
                <input id="inc-d-2"
                  type="text"
                  value={formData.disparador}
                  onChange={(e) => handleInputChange('disparador', e.target.value)}
                  placeholder="ej. 'se lo pedí', 'otro niño le quitó un juguete'"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-blue-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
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
              <label id="inc-d-3" className="block text-sm font-semibold text-gray-700 mb-2">
                Emociones observadas (según {childName})
              </label>
              <div role="group" aria-labelledby="inc-d-3" className="flex flex-wrap gap-2">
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
                <label htmlFor="inc-d-4" className="block text-sm font-semibold text-gray-700 mb-2">
                  ¿Pudo comunicar por palabra lo que sentía?
                </label>
                <select id="inc-d-4"
                  value={formData.pudoComunicar}
                  onChange={(e) => handleInputChange('pudoComunicar', e.target.value)}
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-pink-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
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
                <label htmlFor="inc-d-5" className="block text-sm font-semibold text-gray-700 mb-2">
                  ¿Qué dijo exactamente?
                </label>
                <textarea id="inc-d-5"
                  value={formData.comunicacionDetalle}
                  onChange={(e) => handleInputChange('comunicacionDetalle', e.target.value)}
                  rows={2}
                  placeholder="Descripción de lo que comunicó..."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-pink-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 resize-none"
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
              <label id="inc-d-6" className="block text-sm font-semibold text-gray-700 mb-2">
                Estrategias de contención usadas
              </label>
              <div role="group" aria-labelledby="inc-d-6" className="flex flex-wrap gap-2">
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
                <label htmlFor="inc-d-7" className="block text-sm font-semibold text-gray-700 mb-2">
                  Eficacia de la estrategia
                </label>
                <select id="inc-d-7"
                  value={formData.eficaciaEstrategia}
                  onChange={(e) => handleInputChange('eficaciaEstrategia', e.target.value)}
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-green-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                >
                  <option value="">Seleccionar...</option>
                  {EFICACIA.map(eficacia => (
                    <option key={eficacia} value={eficacia}>{eficacia}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="inc-d-8" className="block text-sm font-semibold text-gray-700 mb-2">
                  Intervención disciplinaria aplicada
                </label>
                <input id="inc-d-8"
                  type="text"
                  value={formData.intervencionDisciplinaria}
                  onChange={(e) => handleInputChange('intervencionDisciplinaria', e.target.value)}
                  placeholder="Límites aplicados y cómo (evitar castigos)"
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-green-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                />
              </div>

              <div>
                <label htmlFor="inc-d-9" className="block text-sm font-semibold text-gray-700 mb-2">
                  Consecuencia inmediata (qué pasó después)
                </label>
                <textarea id="inc-d-9"
                  value={formData.consecuenciaInmediata}
                  onChange={(e) => handleInputChange('consecuenciaInmediata', e.target.value)}
                  rows={3}
                  placeholder="Calmó, cayó al suelo, se fue a su cuarto, etc."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-green-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 resize-none"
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
                  <label htmlFor="inc-d-10" className="block text-sm font-semibold text-gray-700 mb-2">
                    Lesión o daño material
                  </label>
                  <select id="inc-d-10"
                    value={formData.lesionDano}
                    onChange={(e) => handleInputChange('lesionDano', e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-orange-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    <option value="">Seleccionar...</option>
                    <option value="No">No</option>
                    <option value="Sí">Sí</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="inc-d-11" className="block text-sm font-semibold text-gray-700 mb-2">
                    Testigos externos
                  </label>
                  <input id="inc-d-11"
                    type="text"
                    value={formData.testigosExternos}
                    onChange={(e) => handleInputChange('testigosExternos', e.target.value)}
                    placeholder="Otros niños, vecinos, etc."
                    className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-orange-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                  />
                </div>
              </div>

              {formData.lesionDano === 'Sí' && (
                <div>
                  <label htmlFor="inc-d-12" className="block text-sm font-semibold text-gray-700 mb-2">
                    Descripción de lesión o daño
                  </label>
                  <textarea id="inc-d-12"
                    value={formData.descripcionLesion}
                    onChange={(e) => handleInputChange('descripcionLesion', e.target.value)}
                    rows={2}
                    placeholder="Describir la lesión o daño material..."
                    className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-orange-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 resize-none"
                  />
                </div>
              )}

              <div>
                <label id="inc-d-13" className="block text-sm font-semibold text-gray-700 mb-2">
                  Posibles factores físicos
                </label>
                <div role="group" aria-labelledby="inc-d-13" className="flex flex-wrap gap-2">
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
                <label htmlFor="inc-d-14" className="block text-sm font-semibold text-gray-700 mb-2">
                  Notas adicionales / Observaciones del adulto
                </label>
                <textarea id="inc-d-14"
                  value={formData.notasAdicionales}
                  onChange={(e) => handleInputChange('notasAdicionales', e.target.value)}
                  rows={4}
                  placeholder="Cualquier observación adicional que consideres relevante..."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-indigo-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 resize-none"
                />
              </div>

              <div>
                <label id="inc-d-15" className="block text-sm font-semibold text-gray-700 mb-2">
                  Acción sugerida / Seguimiento
                </label>
                <div role="group" aria-labelledby="inc-d-15" className="flex flex-wrap gap-2">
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
                <label htmlFor="inc-d-16" className="block text-sm font-semibold text-gray-700 mb-2">
                  Detalle de acción sugerida
                </label>
                <textarea id="inc-d-16"
                  value={formData.detalleAccion}
                  onChange={(e) => handleInputChange('detalleAccion', e.target.value)}
                  rows={3}
                  placeholder="Descripción específica de las acciones de seguimiento..."
                  className="w-full px-4 py-2 border-2 border-gray-200 rounded-lg focus:border-indigo-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400 resize-none"
                />
              </div>
            </div>
          </div>
  </>
);

export interface IncidentFormData {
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

export const INITIAL_FORM_DATA: IncidentFormData = {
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

export const LUGARES = ['Casa', 'Escuela', 'Parque', 'Otro'];
export const PERSONAS = ['Papá', 'Mamá', 'Nana', 'Maestro/a', 'Vecinito', 'Otros'];
export const EMOCIONES = ['Enojo', 'Frustración', 'Vergüenza', 'Miedo', 'Tristeza', 'Otro'];
export const ESTRATEGIAS = [
  'Tiempo de calma guiada',
  'Retiro a espacio seguro',
  'Oferta de opción',
  'Cambio de actividad',
  'Redirección',
  'Contacto físico breve y seguro',
  'Respiración guiada',
  'Otra'
];
export const EFICACIA = ['Muy eficaz', 'Algo eficaz', 'Poco eficaz', 'No funcionó'];
export const FACTORES_FISICOS = ['Hambre', 'Sueño', 'Dolor', 'Medicación', 'Cambio de rutina', 'Ninguno'];
export const ACCIONES = [
  'Reforzamiento positivo planificado',
  'Revisar medicación con médico',
  'Ajustar rutina',
  'Reunión con escuela',
  'Evaluación psicológica',
  'Otra'
];

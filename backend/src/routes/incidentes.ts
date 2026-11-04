import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import {
  TABLES,
  getAllRecords,
  createRecord,
} from '../services/database.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { validateBody, schemas } from '../middleware/validation.js';
import { toSnakeCase } from '../utils/mappers.js';

import { logger } from '../utils/logger.js';
/**
 * Registro de Incidentes — behavioral incident log for Chichi.
 *
 * Recovered feature: the original (Oct 2025) IncidentReportForm.tsx posted
 * directly from the browser to Airtable with a hardcoded API token, and was
 * deleted for that leak (commit ac69fb1, Feb 2026). This route replaces that
 * client-side Airtable call with a normal child-scoped MySQL resource,
 * consistent with punishments.ts/tasks.ts.
 */
const router = Router();

// Checkbox-group fields stored as JSON columns — stringify on write, parse on read.
const ARRAY_FIELDS = [
  'personasPresentes',
  'emocionesObservadas',
  'estrategiasUsadas',
  'factorFisico',
  'accionesSeguimiento',
] as const;

interface IncidentRecord {
  id: string;
  fecha: string;
  horaInicio: string;
  duracion: number | null;
  lugar: string | null;
  personasPresentes: string[];
  actividadAntes: string | null;
  disparador: string | null;
  descripcionComportamiento: string;
  emocionesObservadas: string[];
  intensidad: number | null;
  pudoComunicar: string | null;
  comunicacionDetalle: string | null;
  estrategiasUsadas: string[];
  eficaciaEstrategia: string | null;
  intervencionDisciplinaria: string | null;
  consecuenciaInmediata: string | null;
  lesionDano: string | null;
  descripcionLesion: string | null;
  testigosExternos: string | null;
  factorFisico: string[];
  notasAdicionales: string | null;
  accionesSeguimiento: string[];
  detalleAccion: string | null;
  responsable: string | null;
  createdAt?: string;
}

function convertToIncident(record: { id: string; fields: any }): IncidentRecord {
  const f = record.fields;
  const parseArray = (value: unknown): string[] => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string' && value) {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  return {
    id: record.id,
    fecha: f.fecha,
    horaInicio: f.hora_inicio,
    duracion: f.duracion,
    lugar: f.lugar,
    personasPresentes: parseArray(f.personas_presentes),
    actividadAntes: f.actividad_antes,
    disparador: f.disparador,
    descripcionComportamiento: f.descripcion_comportamiento,
    emocionesObservadas: parseArray(f.emociones_observadas),
    intensidad: f.intensidad,
    pudoComunicar: f.pudo_comunicar,
    comunicacionDetalle: f.comunicacion_detalle,
    estrategiasUsadas: parseArray(f.estrategias_usadas),
    eficaciaEstrategia: f.eficacia_estrategia,
    intervencionDisciplinaria: f.intervencion_disciplinaria,
    consecuenciaInmediata: f.consecuencia_inmediata,
    lesionDano: f.lesion_dano,
    descripcionLesion: f.descripcion_lesion,
    testigosExternos: f.testigos_externos,
    factorFisico: parseArray(f.factor_fisico),
    notasAdicionales: f.notas_adicionales,
    accionesSeguimiento: parseArray(f.acciones_seguimiento),
    detalleAccion: f.detalle_accion,
    responsable: f.responsable,
    createdAt: f.created_at,
  };
}

// GET /api/incidentes — list, most recent first
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const records = await getAllRecords<any>(TABLES.REGISTRO_INCIDENTES, {
      sort: [{ field: 'fecha', direction: 'desc' }, { field: 'hora_inicio', direction: 'desc' }],
      childId,
    });
    res.json(records.map(convertToIncident));
  } catch (err) {
    logger.error('Error fetching incidentes:', err);
    res.status(500).json({ error: 'Failed to fetch incidentes' });
  }
});

// POST /api/incidentes — create a new incident report
router.post('/', validateBody(schemas.incidentData), async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const body = req.body as Record<string, unknown>;

    // Serialize the checkbox-group fields to JSON before insert (mirrors
    // rewards.ts's handling of ha_action — mysql2 doesn't auto-serialize JS
    // arrays into a JSON column).
    const withSerializedArrays = { ...body };
    for (const field of ARRAY_FIELDS) {
      withSerializedArrays[field] = JSON.stringify(body[field] ?? []);
    }

    const incidentId = crypto.randomUUID();
    await createRecord(TABLES.REGISTRO_INCIDENTES, toSnakeCase({
      id: incidentId,
      ...withSerializedArrays,
      createdAt: getNowUTC(),
      updatedAt: getNowUTC(),
    }), childId);

    res.status(201).json({ id: incidentId, message: 'Incidente registrado exitosamente' });
  } catch (err) {
    logger.error('Error creating incidente:', err);
    res.status(500).json({ error: 'Failed to create incidente' });
  }
});

export default router;

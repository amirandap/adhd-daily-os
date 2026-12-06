import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2';
import { pool } from '../services/database.js';
import { getNowUTC } from '../utils/dateUtils.js';
import { validateBody, schemas } from '../middleware/validation.js';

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

/** Fila de `registro_incidentes` (columnas JSON llegan como string). */
interface IncidentRow extends RowDataPacket {
  id: string;
  fecha: string;
  hora_inicio: string;
  duracion: number | null;
  lugar: string | null;
  personas_presentes: unknown;
  actividad_antes: string | null;
  disparador: string | null;
  descripcion_comportamiento: string;
  emociones_observadas: unknown;
  intensidad: number | null;
  pudo_comunicar: string | null;
  comunicacion_detalle: string | null;
  estrategias_usadas: unknown;
  eficacia_estrategia: string | null;
  intervencion_disciplinaria: string | null;
  consecuencia_inmediata: string | null;
  lesion_dano: string | null;
  descripcion_lesion: string | null;
  testigos_externos: string | null;
  factor_fisico: unknown;
  notas_adicionales: string | null;
  acciones_seguimiento: unknown;
  detalle_accion: string | null;
  responsable: string | null;
  created_at: Date | string | null;
}

function convertToIncident(f: IncidentRow): IncidentRecord {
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
    id: f.id,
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
    createdAt: f.created_at ? new Date(f.created_at).toISOString() : undefined,
  };
}

// GET /api/incidentes — list, most recent first
router.get('/', async (req: Request, res: Response) => {
  try {
    const childId = req.childId!;
    const [rows] = await pool.execute<IncidentRow[]>(
      'SELECT * FROM registro_incidentes WHERE child_id = ? ORDER BY fecha DESC, hora_inicio DESC',
      [childId]
    );
    res.json(rows.map(convertToIncident));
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
    const nullable = (key: string): unknown => body[key] ?? null;
    // Campos checkbox-group: columnas JSON, se serializan al escribir.
    const json = (key: (typeof ARRAY_FIELDS)[number]): string => JSON.stringify(body[key] ?? []);

    const incidentId = crypto.randomUUID();
    const now = getNowUTC();
    await pool.execute(
      `INSERT INTO registro_incidentes
        (id, child_id, fecha, hora_inicio, duracion, lugar, personas_presentes, actividad_antes,
         disparador, descripcion_comportamiento, emociones_observadas, intensidad, pudo_comunicar,
         comunicacion_detalle, estrategias_usadas, eficacia_estrategia, intervencion_disciplinaria,
         consecuencia_inmediata, lesion_dano, descripcion_lesion, testigos_externos, factor_fisico,
         notas_adicionales, acciones_seguimiento, detalle_accion, responsable, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        incidentId, childId, body.fecha as string, body.horaInicio as string,
        nullable('duracion') as number | null, nullable('lugar') as string | null,
        json('personasPresentes'), nullable('actividadAntes') as string | null,
        nullable('disparador') as string | null, body.descripcionComportamiento as string,
        json('emocionesObservadas'), nullable('intensidad') as number | null,
        nullable('pudoComunicar') as string | null, nullable('comunicacionDetalle') as string | null,
        json('estrategiasUsadas'), nullable('eficaciaEstrategia') as string | null,
        nullable('intervencionDisciplinaria') as string | null,
        nullable('consecuenciaInmediata') as string | null, nullable('lesionDano') as string | null,
        nullable('descripcionLesion') as string | null, nullable('testigosExternos') as string | null,
        json('factorFisico'), nullable('notasAdicionales') as string | null,
        json('accionesSeguimiento'), nullable('detalleAccion') as string | null,
        nullable('responsable') as string | null, now, now,
      ]
    );

    res.status(201).json({ id: incidentId, message: 'Incidente registrado exitosamente' });
  } catch (err) {
    logger.error('Error creating incidente:', err);
    res.status(500).json({ error: 'Failed to create incidente' });
  }
});

export default router;

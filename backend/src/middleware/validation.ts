import { Request, Response, NextFunction } from 'express';
import { z, ZodSchema } from 'zod';

/**
 * Middleware genérico para validar request body con Zod
 */
export const validateBody = (schema: ZodSchema) => {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const validated = schema.parse(req.body);
      req.body = validated; // Reemplazar con datos validados
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          error: 'Validation failed',
          details: error.issues.map(e => ({
            field: e.path.join('.'),
            message: e.message
          }))
        });
      }
      next(error);
    }
  };
};

/**
 * Middleware para validar params
 */
export const validateParams = (schema: ZodSchema) => {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const validated = schema.parse(req.params);
      req.params = validated as Request['params'];
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          error: 'Invalid parameters',
          details: error.issues.map(e => ({
            field: e.path.join('.'),
            message: e.message
          }))
        });
      }
      next(error);
    }
  };
};

// Esquemas comunes reutilizables
export const schemas = {
  // Task completion
  completeTask: z.object({
    taskId: z.string().min(1, 'Task ID is required'),
    taskName: z.string().min(1, 'Task name is required'),
    coins: z.number().int().min(0, 'Coins must be a positive integer'),
    difficultyFeedback: z.string().optional()
  }),

  // Task uncomplete
  uncompleteTask: z.object({
    taskId: z.string().min(1, 'Task ID is required'),
    taskName: z.string().min(1, 'Task name is required'),
    coins: z.number().int().min(0, 'Coins must be a positive integer')
  }),

  // Reward redemption (rewards router: /rewards/:id/redeem)
  redeemReward: z.object({
    id: z.string().min(1, 'Reward ID is required')
  }),

  // Create/Update Task
  taskData: z.object({
    id: z.string().optional(),
    name: z.string().min(1, 'Task name is required').max(100),
    description: z.string().max(500).optional(),
    skill: z.string().optional(),
    coins: z.number().int().min(0).max(1000),
    emoji: z.string().max(10).optional(),
    categoryId: z.string().optional(),
    // '' = sin hora (el formulario la envía así para las tareas sin horario; la ruta la guarda como NULL)
    startTime: z.string().regex(/^(\d{2}:\d{2})?$/).optional(),
    endTime: z.string().regex(/^(\d{2}:\d{2})?$/).optional(),
    bonusTime: z.number().int().min(0).optional(),
    timeSlotId: z.string().min(1).max(50).nullable().optional()
  }),

  // Partial task update (PATCH) — every field optional, at least one present
  taskPatch: z.object({
    name: z.string().min(1).max(100).optional(),
    description: z.string().max(500).optional(),
    skill: z.string().optional(),
    coins: z.number().int().min(0).max(1000).optional(),
    emoji: z.string().max(10).optional(),
    categoryId: z.string().optional(),
    startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    bonusTime: z.number().int().min(0).optional(),
    // Días ISO en que ocurre la tarea: '1,3,4' (1=lunes … 7=domingo)
    daysOfWeek: z.string().regex(/^[1-7](,[1-7]){0,6}$/).optional(),
    // Categoría de incentivo; null la quita
    timeSlotId: z.string().min(1).max(50).nullable().optional()
  }).refine(data => Object.keys(data).length > 0, {
    message: 'At least one field is required'
  }),

  // Create/Update Reward
  rewardData: z.object({
    id: z.string().optional(),
    name: z.string().min(1, 'Reward name is required').max(100),
    type: z.string().optional(),
    cost: z.number().int().min(0).max(10000),
    emoji: z.string().max(200).optional(),
    categoryId: z.string().optional(),
    haAction: z.string().optional(),
    dailyRedeemLimit: z.number().int().min(1).nullable().optional(),
    weeklyRedeemLimit: z.number().int().min(1).nullable().optional(),
    globalRedeemLimit: z.number().int().min(1).nullable().optional(),
    unlockWindows: z.array(z.object({
      days: z.array(z.number().int().min(1).max(7)).optional(),
      from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
      until: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    })).max(10).nullable().optional(),
  }),

  // Create/Update Punishment
  punishmentData: z.object({
    id: z.string().optional(),
    name: z.string().min(1, 'Punishment name is required').max(100),
    emoji: z.string().max(10).optional(),
    cost: z.number().int().min(1).max(1000),
    description: z.string().max(500).optional(),
    active: z.boolean().optional(),
    displayOrder: z.number().int().min(0).optional(),
  }),

  // Auth - login
  loginData: z.object({
    userId: z.number().int().min(1),
    pin: z.string().length(4).regex(/^\d{4}$/, 'PIN must be 4 digits'),
  }),

  // Registro de incidentes — behavioral incident log
  incidentData: z.object({
    fecha: z.string().min(1, 'Fecha is required'),
    horaInicio: z.string().min(1, 'Hora de inicio is required'),
    duracion: z.number().int().min(0).nullable().optional(),
    lugar: z.string().max(50).nullable().optional(),
    personasPresentes: z.array(z.string()).optional(),
    actividadAntes: z.string().max(1000).nullable().optional(),
    disparador: z.string().max(1000).nullable().optional(),
    descripcionComportamiento: z.string().min(1, 'Descripción del comportamiento is required'),
    emocionesObservadas: z.array(z.string()).optional(),
    intensidad: z.number().int().min(1).max(10).nullable().optional(),
    pudoComunicar: z.string().max(20).nullable().optional(),
    comunicacionDetalle: z.string().max(2000).nullable().optional(),
    estrategiasUsadas: z.array(z.string()).optional(),
    eficaciaEstrategia: z.string().max(30).nullable().optional(),
    intervencionDisciplinaria: z.string().max(2000).nullable().optional(),
    consecuenciaInmediata: z.string().max(2000).nullable().optional(),
    lesionDano: z.string().max(10).nullable().optional(),
    descripcionLesion: z.string().max(2000).nullable().optional(),
    testigosExternos: z.string().max(1000).nullable().optional(),
    factorFisico: z.array(z.string()).optional(),
    notasAdicionales: z.string().max(2000).nullable().optional(),
    accionesSeguimiento: z.array(z.string()).optional(),
    detalleAccion: z.string().max(2000).nullable().optional(),
    responsable: z.string().max(255).nullable().optional(),
  }),

  // Auth - parent changing a child's PIN
  changePin: z.object({
    pin: z.string().length(4).regex(/^\d{4}$/, 'PIN must be 4 digits'),
  }),

  // ID parameter
  idParam: z.object({
    id: z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, 'ID inválido')
  }),

  // Numeric activity_log row id (reward redemption unclaim)
  activityLogIdParam: z.object({
    activityLogId: z.coerce.number().int().positive()
  })
};

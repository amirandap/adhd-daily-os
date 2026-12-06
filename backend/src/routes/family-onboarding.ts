import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireParentOrg } from '../middleware/auth.js';
import { validateBody } from '../middleware/validation.js';
import { ERROR_CODES, apiError, internalError } from '../errors.js';
import { STARTER_TEMPLATE_IDS, STARTER_TEMPLATES } from '../data/starterTemplates.js';
import {
  OnboardingError,
  createChild,
  getOnboardingStatus,
  setProfilePin,
} from '../services/familyOnboarding.js';

/**
 * Onboarding de familias nuevas (sin SQL a mano). Montado en /api/family con
 * `onboardingGate`: solo estas rutas exigen sesión de padre/madre; el resto de
 * /api/family (GET /:slug, usado en el registro) sigue siendo el mismo.
 */
const router = Router();

const noControlChars = (s: string) => !/[\p{Cc}<>]/u.test(s);
const PIN = z.string().regex(/^\d{4}$/, 'El PIN debe tener 4 dígitos');

export const createChildSchema = z.object({
  name: z.string().trim().min(1, 'Escribe un nombre').max(50).refine(noControlChars, 'Nombre inválido'),
  avatarEmoji: z.string().trim().min(1).refine(s => [...s].length <= 8, 'Emoji inválido')
    .refine(noControlChars, 'Emoji inválido').default('🌟'),
  template: z.enum(STARTER_TEMPLATE_IDS).default('vacia'),
});

export const profileSchema = z.object({
  role: z.enum(['child', 'parent']),
  pin: PIN,
  name: z.string().trim().min(1).max(50).refine(noControlChars, 'Nombre inválido').optional(),
});

const sendKnown = (res: Response, err: unknown, ctx: string) => {
  if (err instanceof OnboardingError) {
    const code = ERROR_CODES[err.code];
    return apiError(res, err.status, code, err.message, err.details);
  }
  return internalError(res, ctx, err);
};

router.get('/onboarding-status', async (req: Request, res: Response) => {
  try {
    res.json(await getOnboardingStatus(req.organizationId!));
  } catch (err) {
    sendKnown(res, err, 'Error reading onboarding status');
  }
});

router.get('/onboarding-templates', (_req: Request, res: Response) => {
  res.json(STARTER_TEMPLATE_IDS.map(id => {
    const t = STARTER_TEMPLATES[id];
    return { id: t.id, name: t.name, description: t.description, tasks: t.tasks.length, rewards: t.rewards.length };
  }));
});

router.post('/children', validateBody(createChildSchema), async (req: Request, res: Response) => {
  try {
    const child = await createChild(req.organizationId!, req.body);
    res.status(201).json(child);
  } catch (err) {
    sendKnown(res, err, 'Error creating child');
  }
});

router.post('/children/:id/profiles', validateBody(profileSchema), async (req: Request, res: Response) => {
  const childId = Number(req.params.id);
  if (!Number.isInteger(childId) || childId < 1) {
    return apiError(res, 404, ERROR_CODES.CHILD_NOT_FOUND, 'Niño o niña no encontrado en tu familia.');
  }
  try {
    const result = await setProfilePin(req.organizationId!, childId, req.body);
    res.status(result.created ? 201 : 200).json(result);
  } catch (err) {
    sendKnown(res, err, 'Error setting profile PIN');
  }
});

const GATED = /^\/(onboarding-status|onboarding-templates|children)(\/|$)/;

/** Exige sesión de padre/madre solo en las rutas de onboarding; el resto pasa. */
export const onboardingGate = (req: Request, res: Response, next: NextFunction) => {
  if (GATED.test(req.path)) return void requireParentOrg(req, res, next);
  next();
};

export default router;

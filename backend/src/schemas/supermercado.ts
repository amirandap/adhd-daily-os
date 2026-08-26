/**
 * Zod schemas del módulo supermercado (ciclos, productos, variantes, facturas).
 *
 * El contrato de request/response es camelCase: los routers mapean las filas
 * snake_case de MySQL con utils/mappers.ts y aquí se validan los bodies/params
 * que llegan del frontend en el mismo formato.
 */
import { z } from 'zod';

// ─── Primitivas reutilizables ────────────────────────────────────────────────

const numericId = z.string().regex(/^\d+$/, 'must be a numeric id');
const positiveInt = z.number().int().positive();
const boolFlag = z.union([z.boolean(), z.number().int().min(0).max(1)]);
const quantity = z.number().int().min(0).max(9999);
const money = z.number().min(0).max(99_999_999);

export const MAX_CYCLE_ITEM_UPDATES = 500;
export const MAX_SNOOZE_MINUTES = 44_640; // 31 días

// ─── Params ──────────────────────────────────────────────────────────────────

export const cycleIdParam = z.object({ id: numericId });
export const productIdParam = z.object({ id: numericId });
export const invoiceIdParam = z.object({ id: numericId });
export const invoiceItemParams = z.object({ id: numericId, itemId: numericId });

// ─── Ciclos ──────────────────────────────────────────────────────────────────

export const cycleItemsUpdate = z
  .array(
    z
      .object({
        productId: positiveInt,
        toBuy: boolFlag.optional(),
        requestedQuantity: quantity.optional(),
      })
      .refine(item => item.toBuy !== undefined || item.requestedQuantity !== undefined, {
        message: 'toBuy or requestedQuantity is required',
      })
  )
  .min(1, 'Body must be a non-empty array')
  .max(MAX_CYCLE_ITEM_UPDATES);

export const cycleTransition = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['send', 'order', 'receive_start', 'reset']) }),
  z.object({
    action: z.literal('confirm_receipt'),
    items: z
      .array(z.object({ productId: positiveInt, receivedQuantity: quantity }))
      .min(1, 'items required for confirm_receipt')
      .max(MAX_CYCLE_ITEM_UPDATES),
  }),
]);

export const cycleSnooze = z.object({
  minutes: z.number().int().min(0).max(MAX_SNOOZE_MINUTES),
});

// ─── Productos ───────────────────────────────────────────────────────────────

export const productCreate = z.object({
  sectionId: positiveInt,
  name: z.string().trim().min(1, 'name is required').max(150),
  active: boolFlag.default(1),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  defaultQuantity: quantity.default(1),
  frequencyDays: z.number().int().min(1).max(365).nullable().default(null),
  pending: boolFlag.default(0),
  preferredVariantId: positiveInt.nullable().default(null),
});

export const productUpdate = z
  .object({
    sectionId: positiveInt.optional(),
    name: z.string().trim().min(1).max(150).optional(),
    active: boolFlag.optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    defaultQuantity: quantity.optional(),
    frequencyDays: z.number().int().min(1).max(365).nullable().optional(),
    pending: boolFlag.optional(),
    preferredVariantId: positiveInt.nullable().optional(),
  })
  .refine(data => Object.keys(data).length > 0, { message: 'No fields to update' });

// ─── Facturas ────────────────────────────────────────────────────────────────

export const MATCH_STATUSES = [
  'UNMATCHED',
  'AUTO_MATCHED',
  'MANUAL_MATCHED',
  'NEW_PRODUCT',
  'SKIPPED',
] as const;

export const invoiceItemUpdate = z
  .object({
    productId: positiveInt.nullable().optional(),
    matchedName: z.string().trim().max(500).nullable().optional(),
    matchStatus: z.enum(MATCH_STATUSES).optional(),
    quantity: z.number().min(0).max(999_999).optional(),
    packSize: z.number().min(0).max(999_999).nullable().optional(),
    packSizeUnit: z.string().trim().max(20).nullable().optional(),
    unitPrice: money.nullable().optional(),
    totalPrice: money.nullable().optional(),
  })
  .refine(data => Object.keys(data).length > 0, { message: 'No fields to update' });

export const invoiceImport = z.object({
  cycleId: positiveInt.optional(),
});

export type CycleItemsUpdate = z.infer<typeof cycleItemsUpdate>;
export type CycleTransition = z.infer<typeof cycleTransition>;
export type ProductCreate = z.infer<typeof productCreate>;
export type ProductUpdate = z.infer<typeof productUpdate>;
export type InvoiceItemUpdate = z.infer<typeof invoiceItemUpdate>;

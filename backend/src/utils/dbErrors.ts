/**
 * True for a MySQL duplicate-key error (ER_DUP_ENTRY / errno 1062).
 * Existence checks in POST handlers are scoped by child_id, so they can miss
 * a client-chosen id that's already taken by a *different* child/org — this
 * turns the resulting raw insert failure into a clean 409 instead of a 500.
 */
export function isDuplicateKeyError(err: unknown): boolean {
  return !!err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'ER_DUP_ENTRY';
}

/** Slug estable a partir de un nombre: minúsculas, sin acentos, `a-z0-9-`, máx. 60 caracteres. */
export function slugify(text: string): string {
  const s = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return s || 'nino';
}

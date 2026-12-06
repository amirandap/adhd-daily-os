import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard: los botones de las pantallas admin/supermercado/auth usan Button / IconButton / ButtonLink
 * (src/components/ui). Cada archivo de abajo conserva `<button` escrito a mano por una razón concreta;
 * si agregas uno nuevo, usa los primitivos o justifica la excepción aquí.
 */
const ALLOWED: Record<string, number> = {
  // Segmented control / chips con color dinámico por categoría.
  'src/components/admin/TasksAdminSection.tsx': 2,
  // Handles de arrastre (dnd-kit) de tarjetas.
  'src/components/admin/IncentiveCategoriesSection.tsx': 2,
  // Foto del hijo: botón con imagen como contenido.
  'src/components/admin/AccessTab.tsx': 1,
  // Interruptor role="switch".
  'src/components/admin/SensoryTab.tsx': 1,
  // Tarjetas-botón (cuerpo clickeable con layout propio).
  'src/components/admin/TaskAdminCard.tsx': 1,
  'src/components/admin/RewardAdminCard.tsx': 1,
  // Agenda compacta: chips de día de 28px y bloques expandibles.
  'src/components/admin/TasksAgendaView.tsx': 5,
  'src/components/admin/TasksSimpleView.tsx': 2,
  // Interruptores y tarjetas de modo de red.
  'src/components/admin/HAConfigPanel.tsx': 4,
  // Cabecera de tabla ordenable.
  'src/components/supermercado/AnalyticsProductsTab.tsx': 1,
  // Botones de producto del carrusel (Nana): color y tamaño propios.
  'src/components/supermercado/SectionCarousel.tsx': 1,
  // Fila clickeable de producto.
  'src/components/supermercado/ProductRow.tsx': 1,
  // Interruptores activo/pendiente con colores propios.
  'src/components/supermercado/ProductModal.tsx': 2,
  // Cabecera de acordeón.
  'src/components/supermercado/PromptCard.tsx': 1,
  // Pestañas con role="tab" y tabIndex itinerante.
  'src/components/AdminPanel.tsx': 1,
  // Celdas de selector de emoji.
  'src/components/CreateCategoryModal.tsx': 2,
  'src/components/CreateRewardModal.tsx': 1,
  // Segmented padre/niño, tarjetas de usuario y teclado de PIN.
  'src/components/LoginView.tsx': 6,
  // Chips de día con layout propio y FAB flotante.
  'src/components/PapaView.tsx': 2,
  // Cabecera con degradado y segmented de historial.
  'src/components/PriceHistoryModal.tsx': 3,
  // Escáner con tema oscuro propio.
  'src/components/SupermercadoScanView.tsx': 9,
  // Botón de acción principal con color dinámico por estado.
  'src/components/SupermercadoView.tsx': 1,
};

const ROOT = join(__dirname, '..');
const SCOPED_DIRS = ['src/components/admin', 'src/components/supermercado'];
const SCOPED_FILES = [
  'AdminPanel', 'CalendarConfig', 'ConfirmDialog', 'CreateCategoryModal', 'CreateRewardModal', 'LoginView',
  'PapaView', 'PasswordModal', 'PriceHistoryModal', 'PunishmentModal', 'SignupView', 'NotFoundView', 'SlugView',
  'LandingView', 'SupermercadoAdminView', 'SupermercadoAnalyticsView', 'SupermercadoInvoicesView',
  'SupermercadoProductsView', 'SupermercadoScanView', 'SupermercadoView',
].map(n => `src/components/${n}.tsx`);

function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap(name => {
    const rel = `${dir}/${name}`;
    return statSync(join(ROOT, rel)).isDirectory() ? walk(rel) : rel.endsWith('.tsx') ? [rel] : [];
  });
}

describe('botones escritos a mano', () => {
  const files = [...SCOPED_DIRS.flatMap(walk), ...SCOPED_FILES];

  it.each(files)('%s no excede su cupo de <button', file => {
    const count = (readFileSync(join(ROOT, file), 'utf8').match(/<button\b/g) ?? []).length;
    expect(count, `${file}: usa Button/IconButton/ButtonLink de components/ui`).toBeLessThanOrEqual(ALLOWED[file] ?? 0);
  });
});

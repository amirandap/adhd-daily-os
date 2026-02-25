-- =====================================================
-- Migration: Crear tablas del módulo Recetas
-- Fecha: 2026-02-25
-- Propósito: Gestión de recetas, ingredientes con aliases OCR, menú semanal
-- =====================================================

-- ==============================
-- INGREDIENTES (catálogo de productos)
-- ==============================
CREATE TABLE IF NOT EXISTS receta_ingredientes_catalogo (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL COMMENT 'Nombre general del ingrediente (ej: Pollo)',
  unidad_default VARCHAR(50) NOT NULL DEFAULT 'unidad' COMMENT 'Unidad de medida por defecto (ej: gramos, unidad, litro)',
  activo TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_nombre (nombre),
  INDEX idx_activo (activo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- ALIASES DE INGREDIENTES (para OCR de recibos)
-- ==============================
CREATE TABLE IF NOT EXISTS receta_ingredientes_aliases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ingrediente_id INT NOT NULL,
  alias VARCHAR(200) NOT NULL COMMENT 'Alias tal como aparece en un recibo de supermercado',
  INDEX idx_ingrediente_id (ingrediente_id),
  UNIQUE KEY uq_alias (alias),
  CONSTRAINT fk_alias_ingrediente FOREIGN KEY (ingrediente_id) REFERENCES receta_ingredientes_catalogo(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- RECETAS
-- ==============================
CREATE TABLE IF NOT EXISTS recetas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(200) NOT NULL,
  descripcion TEXT NULL,
  porciones INT NOT NULL DEFAULT 1,
  tiempo_preparacion_min INT NULL COMMENT 'Tiempo en minutos',
  categoria VARCHAR(100) NULL COMMENT 'desayuno, almuerzo, cena, merienda',
  activa TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_activa (activa),
  INDEX idx_categoria (categoria)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- INGREDIENTES POR RECETA
-- ==============================
CREATE TABLE IF NOT EXISTS receta_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  receta_id INT NOT NULL,
  ingrediente_id INT NOT NULL,
  cantidad DECIMAL(10, 3) NOT NULL DEFAULT 1,
  unidad VARCHAR(50) NOT NULL DEFAULT 'unidad',
  notas VARCHAR(200) NULL COMMENT 'ej: finamente picado, sin piel',
  INDEX idx_receta_id (receta_id),
  INDEX idx_ingrediente_id (ingrediente_id),
  UNIQUE KEY uq_receta_ingrediente (receta_id, ingrediente_id),
  CONSTRAINT fk_item_receta FOREIGN KEY (receta_id) REFERENCES recetas(id) ON DELETE CASCADE,
  CONSTRAINT fk_item_ingrediente FOREIGN KEY (ingrediente_id) REFERENCES receta_ingredientes_catalogo(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- MENÚ SEMANAL
-- ==============================
CREATE TABLE IF NOT EXISTS menu_semanal (
  id INT AUTO_INCREMENT PRIMARY KEY,
  semana_inicio DATE NOT NULL COMMENT 'Lunes de la semana (YYYY-MM-DD)',
  dia_semana TINYINT NOT NULL COMMENT '1=Lunes, 2=Martes, ..., 7=Domingo',
  turno ENUM('desayuno','almuerzo','cena','merienda') NOT NULL,
  receta_id INT NOT NULL,
  porciones INT NOT NULL DEFAULT 1 COMMENT 'Número de porciones para ese día/turno',
  INDEX idx_semana (semana_inicio),
  UNIQUE KEY uq_menu_slot (semana_inicio, dia_semana, turno),
  CONSTRAINT fk_menu_receta FOREIGN KEY (receta_id) REFERENCES recetas(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- SEED: Ingredientes iniciales con aliases
-- ==============================
INSERT IGNORE INTO receta_ingredientes_catalogo (id, nombre, unidad_default) VALUES
  (1,  'Pollo',           'gramos'),
  (2,  'Carne molida',    'gramos'),
  (3,  'Pescado',         'gramos'),
  (4,  'Arroz',           'gramos'),
  (5,  'Pasta',           'gramos'),
  (6,  'Frijoles',        'gramos'),
  (7,  'Lenteja',         'gramos'),
  (8,  'Tomate',          'unidad'),
  (9,  'Cebolla',         'unidad'),
  (10, 'Ajo',             'diente'),
  (11, 'Papa',            'unidad'),
  (12, 'Zanahoria',       'unidad'),
  (13, 'Aceite',          'ml'),
  (14, 'Sal',             'gramos'),
  (15, 'Leche',           'ml'),
  (16, 'Huevos',          'unidad'),
  (17, 'Queso',           'gramos'),
  (18, 'Mantequilla',     'gramos');

INSERT IGNORE INTO receta_ingredientes_aliases (ingrediente_id, alias) VALUES
  (1,  'POLLO'),
  (1,  'PECHUGA POLLO'),
  (1,  'PECHUGA DE POLLO'),
  (1,  'MUSLOS POLLO'),
  (1,  'POLLO ENTERO'),
  (2,  'CARNE MOLIDA'),
  (2,  'CARNE PICADA'),
  (2,  'MOLIDA DE RES'),
  (3,  'PESCADO'),
  (3,  'FILETE TILAPIA'),
  (3,  'TILAPIA'),
  (3,  'SALMON'),
  (4,  'ARROZ'),
  (4,  'ARROZ BLANCO'),
  (4,  'ARROZ INTEGRAL'),
  (5,  'PASTA'),
  (5,  'ESPAGUETI'),
  (5,  'FETTUCCINE'),
  (5,  'MACARRONES'),
  (6,  'FRIJOLES'),
  (6,  'FRIJOL'),
  (6,  'HABICHUELAS'),
  (7,  'LENTEJA'),
  (7,  'LENTEJAS'),
  (8,  'TOMATE'),
  (8,  'TOMATES'),
  (9,  'CEBOLLA'),
  (9,  'CEBOLLA BLANCA'),
  (9,  'CEBOLLA MORADA'),
  (10, 'AJO'),
  (10, 'CABEZA DE AJO'),
  (11, 'PAPA'),
  (11, 'PAPAS'),
  (11, 'POTATO'),
  (12, 'ZANAHORIA'),
  (12, 'ZANAHORIAS'),
  (13, 'ACEITE'),
  (13, 'ACEITE VEGETAL'),
  (13, 'ACEITE DE OLIVA'),
  (14, 'SAL'),
  (14, 'SAL YODADA'),
  (15, 'LECHE'),
  (15, 'LECHE ENTERA'),
  (15, 'LECHE DESCREMADA'),
  (16, 'HUEVO'),
  (16, 'HUEVOS'),
  (17, 'QUESO'),
  (17, 'QUESO MOZARELA'),
  (17, 'QUESO MOZZARELLA'),
  (17, 'QUESO BLANCO'),
  (18, 'MANTEQUILLA'),
  (18, 'MARGARINA');

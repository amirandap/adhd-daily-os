-- =====================================================
-- Migration: Crear tablas del módulo Supermercado
-- Fecha: 2026-02-24
-- Propósito: Gestión de lista de compras con ciclos por estado
-- =====================================================

-- ==============================
-- SECCIONES del supermercado
-- ==============================
CREATE TABLE IF NOT EXISTS supermercado_sections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  INDEX idx_sort_order (sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- PRODUCTOS del supermercado
-- ==============================
CREATE TABLE IF NOT EXISTS supermercado_products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  section_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  default_quantity INT NOT NULL DEFAULT 1,
  pending TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_section_id (section_id),
  INDEX idx_active (active),
  CONSTRAINT fk_product_section FOREIGN KEY (section_id) REFERENCES supermercado_sections(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- CICLOS DE COMPRA
-- ==============================
CREATE TABLE IF NOT EXISTS supermercado_cycles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  status ENUM('DRAFT','PENDING_ORDER','ORDERED','RECEIVING','CLOSED') NOT NULL DEFAULT 'DRAFT',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  closed_at DATETIME NULL,
  INDEX idx_status (status),
  INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- ÍTEMS DEL CICLO (productos marcados para comprar)
-- ==============================
CREATE TABLE IF NOT EXISTS supermercado_cycle_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cycle_id INT NOT NULL,
  product_id INT NOT NULL,
  to_buy TINYINT(1) NOT NULL DEFAULT 0,
  requested_quantity INT NOT NULL DEFAULT 1,
  INDEX idx_cycle_id (cycle_id),
  INDEX idx_product_id (product_id),
  UNIQUE KEY uq_cycle_product (cycle_id, product_id),
  CONSTRAINT fk_item_cycle FOREIGN KEY (cycle_id) REFERENCES supermercado_cycles(id),
  CONSTRAINT fk_item_product FOREIGN KEY (product_id) REFERENCES supermercado_products(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- RECEPCIONES (registro de lo recibido)
-- ==============================
CREATE TABLE IF NOT EXISTS supermercado_receipts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cycle_id INT NOT NULL,
  received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cycle_id (cycle_id),
  INDEX idx_received_at (received_at),
  CONSTRAINT fk_receipt_cycle FOREIGN KEY (cycle_id) REFERENCES supermercado_cycles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- ÍTEMS DE RECEPCIÓN (auditoría por producto)
-- ==============================
CREATE TABLE IF NOT EXISTS supermercado_receipt_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  receipt_id INT NOT NULL,
  product_id INT NOT NULL,
  requested_quantity INT NOT NULL DEFAULT 0,
  received_quantity INT NOT NULL DEFAULT 0,
  INDEX idx_receipt_id (receipt_id),
  INDEX idx_product_id (product_id),
  CONSTRAINT fk_receipt_item_receipt FOREIGN KEY (receipt_id) REFERENCES supermercado_receipts(id),
  CONSTRAINT fk_receipt_item_product FOREIGN KEY (product_id) REFERENCES supermercado_products(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- SEED: Secciones iniciales
-- ==============================
INSERT IGNORE INTO supermercado_sections (id, name, sort_order) VALUES
  (1, 'Nevera', 10),
  (2, 'Freezer', 20),
  (3, 'Despensa', 30),
  (4, 'Lavandería y Aseo', 40),
  (5, 'Bebidas', 50),
  (6, 'Panadería y Snacks', 60);

-- ==============================
-- SEED: Productos iniciales
-- ==============================
INSERT IGNORE INTO supermercado_products (id, section_id, name, active, sort_order, default_quantity, pending) VALUES
  -- Nevera
  (1,  1, 'Leche', 1, 10, 2, 0),
  (2,  1, 'Queso', 1, 20, 1, 0),
  (3,  1, 'Yogur', 1, 30, 3, 0),
  (4,  1, 'Mantequilla', 1, 40, 1, 0),
  (5,  1, 'Huevos', 1, 50, 1, 0),
  (6,  1, 'Jamón', 1, 60, 1, 0),
  (7,  1, 'Jugo', 1, 70, 1, 0),
  -- Freezer
  (8,  2, 'Pollo', 1, 10, 2, 0),
  (9,  2, 'Carne molida', 1, 20, 1, 0),
  (10, 2, 'Pescado', 1, 30, 1, 0),
  (11, 2, 'Helado', 1, 40, 1, 0),
  -- Despensa
  (12, 3, 'Arroz', 1, 10, 1, 0),
  (13, 3, 'Frijoles', 1, 20, 1, 0),
  (14, 3, 'Pasta', 1, 30, 2, 0),
  (15, 3, 'Aceite', 1, 40, 1, 0),
  (16, 3, 'Sal', 1, 50, 1, 0),
  (17, 3, 'Azúcar', 1, 60, 1, 0),
  (18, 3, 'Café', 1, 70, 1, 0),
  (19, 3, 'Lenteja', 1, 80, 1, 0),
  (20, 3, 'Atún en lata', 1, 90, 2, 0),
  (21, 3, 'Salsa de tomate', 1, 100, 1, 0),
  -- Lavandería y Aseo
  (22, 4, 'Detergente ropa', 1, 10, 1, 0),
  (23, 4, 'Suavizante', 1, 20, 1, 0),
  (24, 4, 'Jabón de manos', 1, 30, 2, 0),
  (25, 4, 'Shampoo', 1, 40, 1, 0),
  (26, 4, 'Papel higiénico', 1, 50, 1, 0),
  (27, 4, 'Limpiapisos', 1, 60, 1, 0),
  (28, 4, 'Esponja', 1, 70, 2, 0),
  -- Bebidas
  (29, 5, 'Agua', 1, 10, 6, 0),
  (30, 5, 'Gaseosa', 1, 20, 2, 0),
  -- Panadería y Snacks
  (31, 6, 'Pan tajado', 1, 10, 1, 0),
  (32, 6, 'Galletas', 1, 20, 2, 0),
  (33, 6, 'Cereal', 1, 30, 1, 0);

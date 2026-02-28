-- =====================================================
-- Migration: Crear tablas de historial de facturas/pedidos PDF
-- Fecha: 2026-02-27
-- Propósito: Importar órdenes históricas desde PDF para
--            enriquecer el historial de compra de productos.
--
-- Nuevas tablas:
--   · supermercado_invoices      — archivos PDF subidos
--   · supermercado_invoice_items — líneas parseadas de cada factura
-- =====================================================

-- ==============================
-- FACTURAS / ARCHIVOS PDF
-- ==============================
CREATE TABLE IF NOT EXISTS supermercado_invoices (
  id               INT           AUTO_INCREMENT PRIMARY KEY,
  original_name    VARCHAR(255)  NOT NULL                COMMENT 'Nombre original del archivo subido',
  stored_filename  VARCHAR(255)  NOT NULL                COMMENT 'Nombre en disco (uuid + ext)',
  vendor           VARCHAR(150)  NULL                    COMMENT 'Proveedor detectado (Costco, PriceSmart, etc.)',
  invoice_number   VARCHAR(100)  NULL                    COMMENT 'Número de factura/orden del documento',
  invoice_date     DATE          NULL                    COMMENT 'Fecha que aparece en la factura',
  total_amount     DECIMAL(10,2) NULL                    COMMENT 'Total de la factura',
  currency         VARCHAR(10)   NOT NULL DEFAULT 'USD'  COMMENT 'Moneda (USD, CRC, etc.)',
  raw_text         MEDIUMTEXT    NULL                    COMMENT 'Texto crudo extraído del PDF',
  parse_status     ENUM('PENDING','PARSED','PARTIAL','ERROR') NOT NULL DEFAULT 'PENDING',
  parse_error      TEXT          NULL                    COMMENT 'Mensaje de error si parse_status = ERROR',
  cycle_id         INT           NULL                    COMMENT 'Ciclo de compra relacionado (opcional)',
  items_total      INT           NOT NULL DEFAULT 0      COMMENT 'Total de ítems encontrados en el PDF',
  items_matched    INT           NOT NULL DEFAULT 0      COMMENT 'Ítems que coincidieron con productos existentes',
  items_created    INT           NOT NULL DEFAULT 0      COMMENT 'Ítems que crearon nuevos productos',
  uploaded_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  imported_at      DATETIME      NULL                    COMMENT 'Cuándo se confirmó la importación al historial',

  INDEX idx_vendor        (vendor),
  INDEX idx_parse_status  (parse_status),
  INDEX idx_uploaded_at   (uploaded_at),
  INDEX idx_invoice_date  (invoice_date),

  CONSTRAINT fk_invoice_cycle
    FOREIGN KEY (cycle_id) REFERENCES supermercado_cycles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================
-- ÍTEMS / LÍNEAS PARSEADAS
-- ==============================
CREATE TABLE IF NOT EXISTS supermercado_invoice_items (
  id              INT            AUTO_INCREMENT PRIMARY KEY,
  invoice_id      INT            NOT NULL,
  product_id      INT            NULL                    COMMENT 'NULL si no se pudo hacer match con un producto',
  raw_description VARCHAR(500)   NOT NULL                COMMENT 'Texto original de la línea en el PDF',
  matched_name    VARCHAR(150)   NULL                    COMMENT 'Nombre normalizado del producto (match o nuevo)',
  quantity        DECIMAL(10,3)  NOT NULL DEFAULT 1,
  unit            VARCHAR(50)    NULL                    COMMENT 'lb, oz, unit, kg, etc.',
  unit_price      DECIMAL(10,4)  NULL,
  total_price     DECIMAL(10,2)  NULL,
  barcode         VARCHAR(100)   NULL                    COMMENT 'Código de barras si aparece en el PDF',
  item_code       VARCHAR(100)   NULL                    COMMENT 'SKU / código interno del proveedor',
  match_status    ENUM('UNMATCHED','AUTO_MATCHED','MANUAL_MATCHED','NEW_PRODUCT','SKIPPED')
                                 NOT NULL DEFAULT 'UNMATCHED',
  match_score     TINYINT        NULL                    COMMENT 'Puntuación de similitud 0-100 (fuzzy match)',
  sort_order      INT            NOT NULL DEFAULT 0,

  INDEX idx_inv_item_invoice  (invoice_id),
  INDEX idx_inv_item_product  (product_id),
  INDEX idx_inv_item_status   (match_status),

  CONSTRAINT fk_inv_item_invoice
    FOREIGN KEY (invoice_id) REFERENCES supermercado_invoices(id) ON DELETE CASCADE,
  CONSTRAINT fk_inv_item_product
    FOREIGN KEY (product_id) REFERENCES supermercado_products(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

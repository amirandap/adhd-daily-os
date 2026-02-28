# Supermercado API Endpoints

## Products (Productos Genéricos)

### GET /api/supermercado/products
Obtiene todos los productos activos con información de sección.

**Response:**
```json
[
  {
    "id": 1,
    "section_id": 1,
    "name": "Leche evaporada",
    "active": 1,
    "sort_order": 0,
    "default_quantity": 1,
    "frequency_days": 7,
    "preferred_variant_id": 42,
    "pending": 0,
    "section_name": "Lácteos",
    "section_sort_order": 1
  }
]
```

### GET /api/supermercado/products/all
Obtiene todos los productos (incluidos inactivos).

### GET /api/supermercado/products/by-barcode/:code
**NOTA:** Ahora busca en la tabla de variants, no en products.

**Response:**
```json
{
  "found": true,
  "variant": {
    "id": 42,
    "product_id": 1,
    "name": "Carnation 410ml",
    "brand": "Carnation",
    "barcode": "7501234567890",
    "pack_size": 410,
    "pack_size_unit": "ml",
    "product_name": "Leche evaporada",
    "section_name": "Lácteos"
  }
}
```

### POST /api/supermercado/products
Crea un producto genérico nuevo.

**Request Body:**
```json
{
  "section_id": 1,
  "name": "Leche evaporada",
  "active": 1,
  "sort_order": 0,
  "default_quantity": 1,
  "frequency_days": 7,
  "pending": 0,
  "preferred_variant_id": null
}
```

**Campos eliminados:** ❌ `alias`, `barcodes`, `preferred_store`, `max_price` (ahora están en variants)

### PUT /api/supermercado/products/:id
Actualiza un producto existente.

**Request Body:** (todos opcionales)
```json
{
  "section_id": 1,
  "name": "Leche evaporada",
  "active": 1,
  "sort_order": 0,
  "default_quantity": 1,
  "frequency_days": 7,
  "pending": 0,
  "preferred_variant_id": 42
}
```

### DELETE /api/supermercado/products/:id
Desactiva un producto (soft delete).

---

## Product Variants (Variantes Específicas)

### GET /api/supermercado/variants
Obtiene todas las variantes activas con información del producto y sección.

**Response:**
```json
[
  {
    "id": 42,
    "product_id": 1,
    "name": "Carnation 410ml",
    "brand": "Carnation",
    "barcode": "7501234567890",
    "pack_size": 410,
    "pack_size_unit": "ml",
    "pack_size_base_value": 410,
    "pack_size_base_unit": "ml",
    "max_price": 45.50,
    "preferred_store": "La Sirena",
    "active": 1,
    "created_at": "2026-02-27T10:30:00.000Z",
    "updated_at": "2026-02-27T10:30:00.000Z",
    "product_name": "Leche evaporada",
    "section_id": 1,
    "section_name": "Lácteos"
  }
]
```

### GET /api/supermercado/variants/by-product/:product_id
Obtiene todas las variantes de un producto específico.

**Example:** `GET /api/supermercado/variants/by-product/1`

**Response:**
```json
[
  {
    "id": 42,
    "product_id": 1,
    "name": "Carnation 410ml",
    "brand": "Carnation",
    "barcode": "7501234567890",
    "pack_size": 410,
    "pack_size_unit": "ml",
    "product_name": "Leche evaporada"
  },
  {
    "id": 43,
    "product_id": 1,
    "name": "Nestle 387ml",
    "brand": "Nestle",
    "barcode": "7501234567891",
    "pack_size": 387,
    "pack_size_unit": "ml",
    "product_name": "Leche evaporada"
  }
]
```

### GET /api/supermercado/variants/:id
Obtiene una variante específica por ID.

### POST /api/supermercado/variants
Crea una nueva variante.

**Request Body:**
```json
{
  "product_id": 1,
  "name": "Carnation 410ml",
  "brand": "Carnation",
  "barcode": "7501234567890",
  "pack_size": 410,
  "pack_size_unit": "ml",
  "pack_size_base_value": 410,
  "pack_size_base_unit": "ml",
  "max_price": 45.50,
  "preferred_store": "La Sirena",
  "active": 1
}
```

**Campos requeridos:** `product_id`, `name`

**Campos opcionales:** `brand`, `barcode`, `pack_size`, `pack_size_unit`, `pack_size_base_value`, `pack_size_base_unit`, `max_price`, `preferred_store`, `active`

### PUT /api/supermercado/variants/:id
Actualiza una variante existente.

**Request Body:** (todos opcionales)
```json
{
  "name": "Carnation 410ml",
  "brand": "Carnation",
  "barcode": "7501234567890",
  "pack_size": 410,
  "pack_size_unit": "ml",
  "pack_size_base_value": 410,
  "pack_size_base_unit": "ml",
  "max_price": 45.50,
  "preferred_store": "La Sirena",
  "active": 1
}
```

### DELETE /api/supermercado/variants/:id
Desactiva una variante (soft delete).

---

## Cambios importantes en la arquitectura

### 🔄 Separación Products vs Variants

**Antes:**
- `supermercado_products` mezclaba datos genéricos y específicos
- Tenía campos: `alias`, `barcodes` (JSON), `preferred_store`, `max_price`, `pack_size*`

**Ahora:**
- **`supermercado_products`**: Solo información genérica del producto (nombre, sección, frecuencia)
- **`supermercado_product_variants`**: Información específica de cada SKU/presentación

### 📦 Estructura de datos

**Producto genérico** = "Leche evaporada" (concepto abstracto)
- No tiene barcode, precio, tamaño específico
- Tiene `preferred_variant_id` que apunta a la variante recomendada

**Variante** = "Carnation 410ml barcode 7501234567890 $45.50" (SKU concreto)
- Tiene toda la información específica: nombre, marca, barcode, tamaño, precio máximo

### 🔍 Lookup por barcode

El endpoint `GET /products/by-barcode/:code` ahora retorna un **variant**, no un product, ya que los barcodes son únicos por variante.

### ✅ Migration Status

- ✅ Database schema actualizado
- ✅ Backend endpoints CRUD completos para products y variants
- ✅ PDF Parser actualizado para usar variants
- ✅ Invoice items usan `variant_id` + `product_id`
- ⚠️ Frontend aún no actualizado para usar variants

---

## Ejemplos de uso

### Crear producto con variante

```bash
# 1. Crear producto genérico
POST /api/supermercado/products
{
  "section_id": 1,
  "name": "Leche evaporada"
}
# Response: { id: 50, name: "Leche evaporada", ... }

# 2. Crear variante específica
POST /api/supermercado/variants
{
  "product_id": 50,
  "name": "Carnation 410ml",
  "brand": "Carnation",
  "barcode": "7501234567890",
  "pack_size": 410,
  "pack_size_unit": "ml",
  "max_price": 45.50
}
# Response: { id: 100, product_id: 50, ... }

# 3. Establecer variante preferida
PUT /api/supermercado/products/50
{
  "preferred_variant_id": 100
}
```

### Buscar producto por barcode

```bash
GET /api/supermercado/products/by-barcode/7501234567890
# Response: { found: true, variant: { id: 100, product_id: 50, ... } }
```

### Listar variantes de un producto

```bash
GET /api/supermercado/variants/by-product/50
# Response: [{ id: 100, name: "Carnation 410ml" }, { id: 101, name: "Nestle 387ml" }]
```

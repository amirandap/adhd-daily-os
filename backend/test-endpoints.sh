#!/bin/bash
# Test script para verificar endpoints CRUD de products y variants

BASE_URL="http://localhost:3001/api/supermercado"

echo "🧪 Testing Supermercado Endpoints"
echo "=================================="

# Test GET /variants
echo -e "\n📦 GET /variants"
curl -s "${BASE_URL}/variants" | jq -r '.[] | "\(.id): \(.product_name) - \(.name // "no name") (\(.brand // "no brand"))"' | head -5

# Test GET /products
echo -e "\n📦 GET /products"
curl -s "${BASE_URL}/products" | jq -r '.[] | "\(.id): \(.name) (preferred_variant: \(.preferred_variant_id))"' | head -5

# Test GET /variants/by-product/1
echo -e "\n📦 GET /variants/by-product/1"
curl -s "${BASE_URL}/variants/by-product/1" | jq '.'

echo -e "\n✅ Tests completed"

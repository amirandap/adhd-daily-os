#!/bin/bash
# Script de validación local antes de hacer push
# Simula las validaciones que correrán en CI/CD

set -e

echo "🔍 ═══════════════════════════════════════════"
echo "   LOCAL DEPLOYMENT VALIDATION"
echo "═══════════════════════════════════════════"
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

success() {
  echo -e "${GREEN}✅ $1${NC}"
}

error() {
  echo -e "${RED}❌ $1${NC}"
  exit 1
}

warning() {
  echo -e "${YELLOW}⚠️  $1${NC}"
}

# 1. Frontend Validation
echo "📦 [1/4] Validating Frontend..."
echo "-------------------------------------------"

echo "  🔍 Running ESLint..."
npm run lint || error "Frontend linting failed"
success "Linting passed"

echo "  🔧 Running TypeScript check..."
npm run type-check || error "Frontend type check failed"
success "Type check passed"

echo "  🏗️  Building frontend..."
npm run build || error "Frontend build failed"
success "Frontend build successful"

if [ ! -d "dist" ] || [ ! -f "dist/index.html" ]; then
  error "Frontend build verification failed - dist/index.html not found"
fi
success "Frontend artifacts verified"

echo ""

# 2. Backend Validation
echo "📦 [2/4] Validating Backend..."
echo "-------------------------------------------"

cd backend

echo "  🔧 Running TypeScript check..."
npm run type-check || error "Backend type check failed"
success "Type check passed"

echo "  🏗️  Building backend..."
npm run build || error "Backend build failed"
success "Backend build successful"

if [ ! -d "dist" ] || [ ! -f "dist/server.js" ]; then
  error "Backend build verification failed - dist/server.js not found"
fi
success "Backend artifacts verified"

cd ..

echo ""

# 3. Environment Check
echo "🔐 [3/4] Checking Environment Files..."
echo "-------------------------------------------"

if [ ! -f ".env" ]; then
  warning "Frontend .env not found"
else
  success "Frontend .env exists"
fi

if [ ! -f "backend/.env" ]; then
  warning "Backend .env not found"
else
  success "Backend .env exists"
fi

echo ""

# 4. Git Status
echo "📊 [4/4] Git Status..."
echo "-------------------------------------------"

CURRENT_BRANCH=$(git branch --show-current)
echo "  📍 Current branch: $CURRENT_BRANCH"

UNCOMMITTED=$(git status --porcelain | wc -l)
if [ "$UNCOMMITTED" -ne "0" ]; then
  warning "$UNCOMMITTED uncommitted changes"
  git status --short
else
  success "Working directory clean"
fi

echo ""
echo "═══════════════════════════════════════════"
echo -e "${GREEN}✨ ALL VALIDATIONS PASSED!${NC}"
echo "═══════════════════════════════════════════"
echo ""
echo "🚀 Ready to push to GitHub"
echo "💡 Deployment will trigger automatically on push to main"
echo ""

#!/bin/bash
# Script de setup inicial para desarrolladores

set -e

echo "🚀 ═══════════════════════════════════════════"
echo "   ChichiRutinas - Developer Setup"
echo "═══════════════════════════════════════════"
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

success() {
  echo -e "${GREEN}✅ $1${NC}"
}

info() {
  echo -e "${YELLOW}ℹ️  $1${NC}"
}

# Check Node.js version
echo "🔧 Checking Node.js version..."
REQUIRED_NODE_VERSION=$(cat .nvmrc)
CURRENT_NODE_VERSION=$(node --version | sed 's/v//')

if [[ "$CURRENT_NODE_VERSION" != "$REQUIRED_NODE_VERSION"* ]]; then
  echo "⚠️  Node.js version mismatch!"
  echo "   Required: v$REQUIRED_NODE_VERSION"
  echo "   Current:  v$CURRENT_NODE_VERSION"
  echo ""
  echo "   Run: nvm use"
  exit 1
fi
success "Node.js version: v$CURRENT_NODE_VERSION"

echo ""

# Install dependencies
echo "📦 Installing dependencies..."
echo "-------------------------------------------"

echo "  📦 Installing frontend dependencies..."
npm install
success "Frontend dependencies installed"

echo ""

echo "  📦 Installing backend dependencies..."
cd backend
npm install
cd ..
success "Backend dependencies installed"

echo ""

# Setup Husky
echo "🪝 Setting up Git hooks..."
npm run prepare 2>/dev/null || true
success "Git hooks configured"

echo ""

# Create .env files if they don't exist
echo "🔐 Checking environment files..."
if [ ! -f ".env" ]; then
  info "Creating .env from example..."
  cp .env.example .env
  echo "   ⚠️  Please update .env with your values"
fi

if [ ! -f "backend/.env" ]; then
  info "Creating backend/.env..."
  echo "   ⚠️  Please create backend/.env with required values"
  echo "   (Check backend/.env.example or ask team for values)"
fi

success "Environment files checked"

echo ""

# Validate installation
echo "✅ Running validation..."
echo "-------------------------------------------"

# Test TypeScript
echo "  🔧 Testing TypeScript..."
npm run type-check > /dev/null 2>&1
success "TypeScript OK"

# Test Backend TypeScript
echo "  🔧 Testing Backend TypeScript..."
cd backend
npm run type-check > /dev/null 2>&1
cd ..
success "Backend TypeScript OK"

echo ""

# Success
echo "═══════════════════════════════════════════"
echo -e "${GREEN}✨ Setup completed successfully!${NC}"
echo "═══════════════════════════════════════════"
echo ""
echo "📚 Next steps:"
echo ""
echo "  1. Update .env files with your values:"
echo "     - .env (frontend)"
echo "     - backend/.env (backend)"
echo ""
echo "  2. Start development:"
echo "     npm run dev"
echo ""
echo "  3. Before committing:"
echo "     npm run validate:all"
echo ""
echo "  4. Read deployment guide:"
echo "     docs/deployment/DEPLOYMENT_AUTOMATION.md"
echo ""
echo "🚀 Happy coding!"
echo ""

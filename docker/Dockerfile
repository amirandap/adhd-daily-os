# syntax=docker/dockerfile:1
# ChichiRutinas backend (Express + TypeScript). Build context: repository root.
#   docker build -f docker/Dockerfile -t chichirutinas-backend .

# ---- build: install all deps and compile TypeScript -------------------------
FROM node:26-alpine AS build
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build

# ---- runtime: production deps + compiled output, non-root -------------------
FROM node:26-alpine AS runtime
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# Solo lo usa DB_CLIENT=sqlite, que crea las tablas a partir de este esquema.
COPY backend/db/schema.sql ./db/schema.sql
# Avatars and invoice PDFs are written to /app/uploads: mount a volume there.
# With DB_CLIENT=sqlite the database lives in /app/data: mount a volume too.
RUN mkdir -p /app/uploads /app/data && chown -R node:node /app
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]

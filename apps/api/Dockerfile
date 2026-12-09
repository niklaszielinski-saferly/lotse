# Gebaut wird immer aus der package-lock.json im Wurzelverzeichnis (npm ci), damit jeder Build
# genau dieselben Paketversionen bekommt. Neue Versionen kommen nur über eine geänderte Lockfile ins Image.
FROM docker.io/library/node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/db/package.json packages/db/
RUN npm ci -w @lotse/api --no-audit --no-fund
COPY apps/api apps/api
RUN npm run build -w @lotse/api

# Nur die Laufzeit-Pakete, ebenfalls exakt aus der Lockfile
FROM docker.io/library/node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/db/package.json packages/db/
RUN npm ci -w @lotse/api --omit=dev --no-audit --no-fund && mkdir -p apps/api/node_modules

FROM docker.io/library/node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    MIGRATIONS_DIR=/app/migrations \
    PUBLIC_DIR=/app/public \
    FILES_DIR=/data/files
# Gemeinsame Pakete liegen im Wurzel-node_modules, abweichende Versionen im node_modules der API.
# Beide landen nebeneinander, damit Node sie von dist/ aus in der gewohnten Reihenfolge findet.
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./dist/node_modules
COPY --from=build /app/apps/api/dist ./dist
COPY apps/api/public ./public
COPY packages/db/migrations ./migrations
RUN mkdir -p /data/files && chown -R node:node /data
USER node
CMD ["node", "dist/server.js"]

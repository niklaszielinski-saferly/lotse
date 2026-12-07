FROM docker.io/library/node:22-alpine AS build
WORKDIR /app
COPY apps/api/package.json apps/api/
RUN npm install --prefix apps/api --no-audit --no-fund
COPY apps/api apps/api
RUN npm run build --prefix apps/api && npm prune --omit=dev --prefix apps/api

FROM docker.io/library/node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    MIGRATIONS_DIR=/app/migrations \
    PUBLIC_DIR=/app/public \
    FILES_DIR=/data/files
COPY --from=build /app/apps/api/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
COPY apps/api/public ./public
COPY packages/db/migrations ./migrations
RUN mkdir -p /data/files && chown -R node:node /data
USER node
CMD ["node", "dist/server.js"]

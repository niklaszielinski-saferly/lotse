FROM docker.io/library/node:22-alpine AS build
WORKDIR /app
COPY package.json ./
COPY apps/api/package.json apps/api/
RUN npm install --workspaces=false --prefix apps/api
COPY apps/api apps/api
RUN npm run build --prefix apps/api

FROM docker.io/library/node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/api/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
USER node
CMD ["node", "dist/server.js"]

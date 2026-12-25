# Multi-stage production build for Lifeline Grid (modular monolith API + optional web target).
# Default final stage is `runtime-backend` so `docker build .` produces the hardened non-root API image.
# Build the optional Nginx SPA image with: docker build --target runtime-frontend -t lifeline-grid-web .
# NOTE: Do NOT deploy directly to live emergency dispatch without formal clinical, legal, and security approvals.

FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci

FROM base AS build
COPY backend ./backend
COPY frontend ./frontend
COPY database ./database
RUN npm run build

FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --omit=dev --workspace=@lifeline-grid/backend --include-workspace-root=false

FROM nginx:1.27-alpine AS runtime-frontend
COPY infrastructure/nginx/lifeline-grid.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:80/ >/dev/null 2>&1 || exit 1

FROM node:22-alpine AS runtime-backend
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/backend/package.json ./backend/
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/database ./database
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/v1/health/live >/dev/null 2>&1 || exit 1
CMD ["node", "backend/dist/server.js"]

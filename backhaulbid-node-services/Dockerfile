# ============================================
# Multi-stage Dockerfile for NestJS Monorepo
# Supports: bidding-service, notification-service
# Usage: docker build --build-arg APP=bidding -t backhaulbid-bidding .
# ============================================

# Stage 1: Build TypeScript -> dist
FROM node:20-alpine AS builder
WORKDIR /app

ARG APP=bidding

COPY package.json package-lock.json* ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

COPY . .
RUN npm run build:${APP}

# Stage 2: Production-only node_modules (shared cache across apps)
FROM node:20-alpine AS prod-deps
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev --legacy-peer-deps --no-audit --no-fund

# Stage 3: Minimal non-root runtime (avoids slow OverlayFS chown -R copy-up)
FROM node:20-alpine AS runner
WORKDIR /app

ARG APP=bidding
ARG PORT=3001

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./

USER node

EXPOSE ${PORT}
ENV APP=${APP}
CMD ["sh", "-c", "exec node dist/apps/${APP}/main.js"]

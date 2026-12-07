# syntax=docker/dockerfile:1

# BUILD CONTEXT: this file is built from the PROJECT ROOT, not from backend/, because the app is
# an npm "workspace" (the lock file lives in the root):
#   docker build -f backend/Dockerfile -t movie-booking-backend .
#
# TWO STAGES ("multi-stage build"): the first stage has the TypeScript compiler and every dev
# tool; the second (the image we really run) only has the compiled JavaScript and the production
# dependencies. Result: a smaller image with a smaller attack surface.

ARG NODE_VERSION=22

# ---------------------------------------------------------------------------------------------
# Stage 1: build (compile TypeScript -> JavaScript)
# ---------------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app

# LAYER CACHE TRICK: copy ONLY the package files first and install. Docker caches every step,
# and re-runs a step only if its inputs changed. Your source code changes all the time, your
# dependencies rarely, so `npm ci` is usually skipped on a rebuild (seconds instead of minutes).
# frontend/package.json is needed too: the lock file describes both workspaces, and npm checks it.
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
# `npm ci` = exact versions from the lock file (never "newest"). --workspace backend = only
# install what the backend needs, not the whole React toolchain.
RUN npm ci --workspace backend

COPY backend/tsconfig.json backend/tsconfig.json
COPY backend/src backend/src
RUN npm run build --workspace backend

# ---------------------------------------------------------------------------------------------
# Stage 2: runtime (what actually runs)
# ---------------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS runtime
# NODE_ENV=production: secure cookies, JSON logs (no pretty printing), and Express' faster mode.
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
# --omit=dev: no TypeScript, no tsx, no test tools in the running image.
RUN npm ci --workspace backend --omit=dev && npm cache clean --force

# Only the compiled output comes over from the build stage.
COPY --from=build /app/backend/dist backend/dist

WORKDIR /app/backend
# Never run as root inside a container: if someone found a bug in the app, they would be root
# in the container. The official node image ships an unprivileged user called "node" (id 1000).
# A NUMBER is used because tools such as Kubernetes can only verify "not root" from a number.
USER 1000:1000
EXPOSE 5000

# EXEC FORM (a JSON list, not a plain string) makes `node` itself the main process (PID 1), so it
# receives Docker's stop signal (SIGTERM) directly and our graceful shutdown in server.ts runs.
# The e-mail WORKER uses this very same image with a different command (see docker-compose.yml):
#   node dist/worker.js
CMD ["node", "dist/server.js"]
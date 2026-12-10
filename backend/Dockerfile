# BUILD CONTEXT: this file is built from the PROJECT ROOT, not from backend/, because the app is
# an npm "workspace" (the lock file lives in the root).
#
# TWO IMAGES come out of this one file. Choose with --target:
#   runtime  the API only (also runs the e-mail worker with another command). Used by the Docker
#            stack, where nginx serves the website:
#              docker build -f backend/Dockerfile --target runtime -t movie-booking-backend .
#   app      the API AND the built website in ONE image: the API serves the website itself.
#            Used for hosting on a single service (Railway's free plan). Needs the Stripe key:
#              docker build -f backend/Dockerfile --target app \
#                --build-arg VITE_STRIPE_PUBLISHABLE_KEY=pk_test_... -t movie-booking-app .
# Always pass --target: without it Docker builds the LAST stage, which is `app`.
#
# MULTI-STAGE BUILD: the `build` stage has the TypeScript compiler and every dev tool; `runtime`
# (the image we really run) only has the compiled JavaScript and the production dependencies, so
# it is smaller and has a smaller attack surface. `web-build` compiles the React site, and `app`
# is `runtime` plus that site.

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


# ---------------------------------------------------------------------------------------------
# Stage 3: web-build (compile the React website). Only built when you ask for the `app` target.
# Same steps as frontend/Dockerfile; see the comments there.
# ---------------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS web-build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --workspace frontend
COPY frontend frontend
ARG VITE_STRIPE_PUBLISHABLE_KEY
RUN test -n "$VITE_STRIPE_PUBLISHABLE_KEY" || \
    (echo "ERROR: VITE_STRIPE_PUBLISHABLE_KEY is empty. Pass --build-arg VITE_STRIPE_PUBLISHABLE_KEY=pk_test_..." >&2 && exit 1)
ENV VITE_STRIPE_PUBLISHABLE_KEY=$VITE_STRIPE_PUBLISHABLE_KEY
# VITE_API_URL stays unset on purpose: the site then calls /api on its OWN address (see frontend/Dockerfile).
RUN npm run build --workspace frontend

# ---------------------------------------------------------------------------------------------
# Stage 4: app = the API image plus the built website
# ---------------------------------------------------------------------------------------------
FROM runtime AS app
COPY --from=web-build /app/frontend/dist /app/web
# Tells the API (backend/src/config/env.ts) to serve the website from this folder.
ENV WEB_DIST_DIR=/app/web
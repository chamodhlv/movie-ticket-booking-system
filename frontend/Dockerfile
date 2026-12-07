# syntax=docker/dockerfile:1

# Built from the PROJECT ROOT (see backend/Dockerfile for why):
#   docker build -f frontend/Dockerfile --build-arg VITE_STRIPE_PUBLISHABLE_KEY=pk_test_... .
#
# Stage 1 compiles the React app into plain files (HTML, JS, CSS). Stage 2 is nginx, a small and
# very fast web server, that serves those files. No Node.js in the final image at all.

ARG NODE_VERSION=22

# ---------------------------------------------------------------------------------------------
# Stage 1: build
# ---------------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --workspace frontend

COPY frontend frontend

# HARD PART: Vite bakes every VITE_* variable INTO the JavaScript files while building. It is not
# read when the page runs. So the Stripe publishable key (it is public by design, it only lets the
# browser start a payment) must be given at BUILD time. A key is also what we must NOT forget:
# without it the checkout page would silently break, so we stop the build with a clear message.
ARG VITE_STRIPE_PUBLISHABLE_KEY
RUN test -n "$VITE_STRIPE_PUBLISHABLE_KEY" || \
    (echo "ERROR: VITE_STRIPE_PUBLISHABLE_KEY is empty. Put it in frontend/.env (pk_test_...)" >&2 && exit 1)
ENV VITE_STRIPE_PUBLISHABLE_KEY=$VITE_STRIPE_PUBLISHABLE_KEY
# VITE_API_URL is deliberately NOT set. The site then calls the API with relative addresses
# (/api/...) and Socket.IO connects to the page's own address. nginx forwards both to the API,
# so the browser only ever talks to ONE origin: no CORS problems, and cookies just work.
# (If VITE_API_URL were set to an empty text instead of left out, Socket.IO would break.)
RUN npm run build --workspace frontend

# ---------------------------------------------------------------------------------------------
# Stage 2: serve
# ---------------------------------------------------------------------------------------------
FROM nginx:1.28-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
# Movie Ticket Booking System

[![CI](https://github.com/chamodhlv/movie-ticket-booking-system/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/chamodhlv/movie-ticket-booking-system/actions/workflows/ci.yml)
[![Integration tests](https://github.com/chamodhlv/movie-ticket-booking-system/actions/workflows/integration.yml/badge.svg?branch=main)](https://github.com/chamodhlv/movie-ticket-booking-system/actions/workflows/integration.yml)

A full-stack movie ticket booking website (MERN) with live seat maps, Stripe payments, QR e-tickets,
refunds, door-staff ticket scanning and an admin analytics dashboard.

## Features

- Browse movies, cinemas and showtimes with filters (city, date, language, format)
- Interactive seat map with **live** seat status (available / held / booked) through Socket.IO
- Checkout with a hold timer, then payment with Stripe (test mode)
- E-ticket with a QR code and a backup code, plus a confirmation e-mail
- Booking history, customer cancellation with automatic refunds, and admin cancellation of a whole showing
- Admin panel: movies, cinemas, halls with a seat-layout editor, showtimes and pricing, users, sales analytics
- Door staff scan tickets with the phone camera (or type the backup code)

## Tech stack

| Layer             | Technology                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| Frontend          | React 19, Vite, TypeScript, React Router, TanStack Query, Tailwind CSS v4, Stripe.js, Recharts |
| Backend           | Node 22, Express 5, TypeScript, Mongoose, Zod, pino                                            |
| Data              | MongoDB 7 (replica set, for transactions), Redis 7 (seat holds, background jobs)               |
| Background jobs   | BullMQ worker (ticket e-mails, refunds, safety-net sweepers)                                   |
| Payments / e-mail | Stripe (PaymentIntents, refunds, webhooks), Resend                                             |
| Tests             | Vitest, Supertest                                                                              |
| DevOps            | Docker (multi-stage images), nginx, GitHub Actions, GitHub Container Registry                  |

## How it is built (the interesting parts)

- **No double booking.** Seats are held in Redis with a Lua script that holds all requested seats or none,
  and a unique index in MongoDB is the last line of defence.
- **The payment webhook is the source of truth.** It is idempotent and writes the booking and its seats in
  one MongoDB transaction. If a seat was taken meanwhile, everything is rolled back and the payment refunded.
- **Cancellation is a state machine** (`confirmed` → `cancelling` → `cancelled`) whose steps can each be
  repeated safely, with sweepers for work that never got queued.
- **Tickets cannot be forged.** The QR text is `<bookingId>.<HMAC signature>`, verified in constant time.
- **Login tokens live in httpOnly cookies**; refresh tokens are stored hashed and rotated on every use.

## Run it locally (development)

Requirements: Node 22 (see `.nvmrc`), Docker Desktop, a free [Stripe](https://stripe.com) test account and a
[Resend](https://resend.com) API key.

```bash
npm install
npm run infra:up                       # MongoDB (replica set) + Redis; wait until mongo is "healthy"
cp backend/.env.example backend/.env   # then fill in the secrets
# create frontend/.env with:  VITE_API_URL=http://localhost:5000  and  VITE_STRIPE_PUBLISHABLE_KEY=pk_test_...
npm run seed:admin --workspace backend     # creates the admin user from ADMIN_EMAIL / ADMIN_PASSWORD
npm run seed:catalog --workspace backend   # sample movies, cinemas, halls and showtimes (dev only)
npm run dev:backend                    # API on http://localhost:5000 (also runs the background worker)
npm run dev:frontend                   # website on http://localhost:5173
stripe listen --forward-to localhost:5000/api/payments/webhook   # copy the whsec_... into STRIPE_WEBHOOK_SECRET
```

Generate a secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## Run everything in Docker

The same stack as a server would run it: MongoDB, Redis, the API, a separate e-mail worker and the website
served by nginx. nginx forwards `/api` and `/socket.io` to the API, so the browser only talks to one address.

```bash
npm run docker:up      # builds the images and starts everything -> http://localhost:8080
npm run docker:logs    # follow the logs
npm run docker:down    # stop
```

It reads your secrets from `backend/.env`, and the Stripe publishable key from `frontend/.env`. While the stack
runs, forward Stripe webhooks to nginx: `stripe listen --forward-to localhost:8080/api/payments/webhook`.

## Tests

```bash
npm test --workspace backend             # unit tests: pure functions, no database needed
npm run typecheck --workspace backend
npm run lint --workspace frontend
```

The integration tests (files ending in `.int.test.ts`) use a real MongoDB replica set and a real Redis, but only
the throw-away database `movie_booking_test` and Redis database 15, never your development data:

```bash
npm run infra:up
npm run test:int --workspace backend
```

## CI/CD

Every pull request and every push to `main` runs [GitHub Actions](.github/workflows):

| Workflow          | What it does                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| `ci.yml`          | Backend typecheck + unit tests + build; frontend lint + build; builds both Docker images.        |
| `integration.yml` | Starts MongoDB (replica set) and Redis from `docker-compose.yml` and runs the integration tests. |

On a push to `main`, `ci.yml` also **publishes the Docker images to GitHub Container Registry**
(`:latest` and `:sha-<commit>`; version tags such as `v1.0.0` publish `:1.0.0`). Pull requests only build them.

```bash
docker pull ghcr.io/chamodhlv/movie-ticket-booking-system/backend:latest
docker pull ghcr.io/chamodhlv/movie-ticket-booking-system/frontend:latest
```

(The packages are private until you change their visibility; pulling a private image needs `docker login ghcr.io`
with a token that has `read:packages`.)

`main` is protected: changes go in through a pull request, and the checks above must be green before it can be merged.

## Project structure

```
backend/     Express API, background worker, Mongoose models, tests      (backend/Dockerfile)
frontend/    React app                                                  (frontend/Dockerfile, nginx.conf)
docs/        PROJECT_STATE.md: the living design document (decisions, API, status, plan)
.github/     GitHub Actions workflows
docker-compose.yml   MongoDB + Redis (default) and the full application (profile "app")
```

See [`docs/PROJECT_STATE.md`](docs/PROJECT_STATE.md) for the full layout, the API, the design decisions and the plan.

## Environment variables

Names only, never commit real values. The backend validates them at start-up (`backend/src/config/env.ts`).

- **Backend:** `NODE_ENV`, `PORT`, `MONGO_URI`, `REDIS_URL`, `CLIENT_ORIGIN`, `APP_TIMEZONE`, `JWT_ACCESS_SECRET`,
  `TICKET_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`,
  `EMAIL_WORKER_IN_API`, `TRUST_PROXY`. For development seeding only: `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
- **Frontend:** `VITE_API_URL`, `VITE_STRIPE_PUBLISHABLE_KEY`, optional `VITE_APP_TIMEZONE`, `VITE_CURRENCY`.

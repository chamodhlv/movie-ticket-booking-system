# CineBook — Movie Ticket Booking System

[![CI](https://github.com/chamodhlv/movie-ticket-booking-system/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/chamodhlv/movie-ticket-booking-system/actions/workflows/ci.yml)
[![Integration tests](https://github.com/chamodhlv/movie-ticket-booking-system/actions/workflows/integration.yml/badge.svg?branch=main)](https://github.com/chamodhlv/movie-ticket-booking-system/actions/workflows/integration.yml)

Full-stack MERN movie ticket booking platform (CineBook) with live Socket.IO seat maps, atomic Redis holds, Stripe payments & refunds, HMAC-signed QR e-tickets, door-staff scanning, and an admin analytics dashboard.

---

## Features

### Customer Experience
- **Catalog & Filtering:** Browse now-showing movies and showtimes filtered by city, date, language, and format (`2D`, `3D`, `IMAX`, `4DX`).
- **Real-Time Seat Selection:** Interactive seat map synced live via Socket.IO showing `available`, `held`, `booked`, and `mine` states with seat-tier pricing (`standard`, `premium`, `vip`, `wheelchair`) and a server-synchronized hold countdown timer.
- **Stripe Checkout:** PaymentIntent creation, Stripe Elements (`night` theme), idempotent webhook fulfillment, and automatic full refund if a race condition or showing cancellation occurs mid-checkout.
- **QR E-Tickets & Email:** Instant digital ticket with a data-URL QR code, manual backup code (`K7M2-9QXP` format), and transactional confirmation email via Resend.
- **Bookings & Self-Service Cancellations:** View `Upcoming`, `Past`, and `Cancelled` bookings and cancel eligible bookings with server-calculated refund amounts.

### Door Staff
- **QR & Manual Code Scanner:** Camera-based QR scanner (`jsQR`) with live aim frame, haptic feedback, and a manual backup-code fallback displaying instant entry verdicts (`ADMIT`, `ALREADY USED`, `TOO EARLY`, `SHOW HAS ENDED`, `BOOKING CANCELLED`, `SHOWING CANCELLED`, `NOT A VALID TICKET`).

### Admin & Analytics
- **Catalog & Venue Management:** Create and manage movies, cinemas, halls, and showtimes with per-tier pricing and bulk showing cancellation (triggering automatic customer refunds).
- **Visual Seat-Layout Editor:** Generate hall grids with configurable rows, aisles, and seat tiers, then click or drag-paint individual seats or entire rows.
- **User Role Management:** Search users and manage `customer`, `staff`, and `admin` roles.
- **Analytics Dashboard:** Interactive Recharts reports for net revenue & ticket volume over time, top movies, hall occupancy percentages, and cancellations/refunds, filterable by date range (`7`, `30`, `90` days or custom) and cinema.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7, TanStack Query, Socket.IO Client, Stripe.js, Recharts, `jsQR` |
| **Backend** | Node.js 22, Express 5, TypeScript, Mongoose 9, Zod, Socket.IO, Pino, Helmet, `express-rate-limit` |
| **Databases** | MongoDB 7 (single-node replica set `rs0` for ACID transactions), Redis 7 (AOF persistence, Lua seat holds, BullMQ) |
| **Background Jobs** | BullMQ (`worker` process or in-API mode) for ticket emails, cancellation refunds, and safety-net sweepers |
| **Payments & Email** | Stripe (PaymentIntents, Refunds, Webhooks), Resend |
| **Testing** | Vitest, Supertest |
| **DevOps** | Docker (multi-stage builds), Nginx reverse proxy, GitHub Actions, GitHub Container Registry (`ghcr.io`) |

---

## Architecture & Engineering Highlights

- **Zero Double Booking:** Seat holds are executed atomically in Redis via a Lua script (all requested seats are held or none), backed by a unique MongoDB index on `BookedSeat` as the final safeguard.
- **Webhook-Driven Fulfillment:** The Stripe webhook (`/api/payments/webhook`, mounted before `express.json()` for raw signature verification) is the source of truth. It is idempotent and writes the booking and booked seats in a single MongoDB transaction—rolling back and issuing an automatic refund if seats were claimed concurrently.
- **Resilient Cancellation State Machine:** Cancellations transition safely through `confirmed` → `cancelling` → `cancelled` with idempotent BullMQ jobs and background sweepers to recover any interrupted work.
- **Tamper-Proof QR Tickets:** QR payloads are formatted as `<bookingId>.<HMAC signature>` using a dedicated `TICKET_SECRET` and verified in constant time.
- **Secure Auth & Session Handling:** Access and refresh JWTs are stored in `httpOnly` cookies; refresh tokens are hashed in MongoDB and rotated on every refresh.
- **Production Hardening:** Configurable `TRUST_PROXY`, Helmet headers, rate limiting, and optional single-container serving (`WEB_DIST_DIR` + `WEB_CSP_MODE`).

---

## Project Structure

```text
.
├── backend/
│   ├── src/
│   │   ├── config/          # Env validation (Zod), MongoDB, Redis, Stripe, Resend, Pino logger
│   │   ├── middleware/      # Auth guards, Zod validation, centralized error handler
│   │   ├── modules/         # Domain modules: auth, catalog, booking, payments, tickets, admin, analytics, email
│   │   ├── queues/          # BullMQ connection, email/refund queues & worker
│   │   ├── realtime/        # Socket.IO server & live seat-state broadcasts
│   │   ├── scripts/         # Seeders (admin, catalog, booked) & utility scripts
│   │   ├── web/             # Optional static SPA serving + CSP headers
│   │   ├── app.ts           # Express app & route registration
│   │   ├── server.ts        # HTTP + Socket.IO server entrypoint
│   │   └── worker.ts        # Standalone BullMQ worker entrypoint
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/             # Axios client & typed API modules
│   │   ├── assets/          # Cinema Noir hero background image
│   │   ├── auth/            # AuthProvider & ProtectedRoute
│   │   ├── components/      # Navbar, Layout, FilterBar, MovieCard, SeatMap, admin & analytics UI
│   │   ├── hooks/           # Browse filters, live seat state, server clock sync
│   │   └── pages/           # Customer, Staff Scan, and Admin pages
│   ├── nginx.conf
│   └── Dockerfile
├── .github/workflows/       # ci.yml & integration.yml
└── docker-compose.yml       # MongoDB + Redis (default) and full stack (profile: "app")
```

---

## API Overview

| Prefix / Route | Purpose |
| --- | --- |
| `GET /health` | Liveness probe |
| `GET /ready` | Readiness probe (verifies MongoDB & Redis connections) |
| `/api/auth` | Registration, login, logout, refresh, current user |
| `/api/movies`, `/api/cities`, `/api/showtimes/:id` | Public catalog & showtime browsing |
| `/api/showtimes/:id/seats`, `/api/showtimes/:id/hold` | Seat map state & Redis seat holds |
| `/api/showtimes/:id/checkout`, `/api/checkouts/:id` | Stripe checkout creation & status polling |
| `/api/payments/webhook` | Stripe webhook receiver (raw body) |
| `/api/bookings`, `/api/bookings/:id/cancel` | Customer booking history, ticket details & cancellation |
| `/api/staff/tickets/scan` | Door-staff QR / backup-code ticket validation |
| `/api/admin` | Movies, cinemas, halls, showtimes, users & analytics |

---

## Local Development Setup

### Prerequisites
- **Node.js 22** (see `.nvmrc`)
- **Docker Desktop** (for MongoDB replica set + Redis)
- **Stripe CLI** & a free [Stripe](https://stripe.com) test account
- **Resend** API key from [resend.com](https://resend.com)

### Steps

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start MongoDB (replica set) and Redis:**
   ```bash
   npm run infra:up
   ```
   Wait until `movie-mongo` reports `healthy`.

3. **Configure environment variables:**
   - Copy `backend/.env.example` to `backend/.env` and fill in your secrets.
   - Generate 32-byte hex secrets for `JWT_ACCESS_SECRET` and `TICKET_SECRET`:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - Create `frontend/.env`:
     ```env
     VITE_API_URL=http://localhost:5000
     VITE_STRIPE_PUBLISHABLE_KEY=pk_test_...
     ```

4. **Seed initial data (development):**
   ```bash
   npm run seed:admin --workspace backend
   npm run seed:catalog --workspace backend
   ```

5. **Start the backend, frontend, and Stripe webhook listener:**
   ```bash
   npm run dev:backend    # API + in-process worker on http://localhost:5000
   npm run dev:frontend   # Vite dev server on http://localhost:5173
   stripe listen --forward-to localhost:5000/api/payments/webhook
   ```
   Copy the `whsec_...` signing secret output by `stripe listen` into `STRIPE_WEBHOOK_SECRET` in `backend/.env`.

---

## Running Full Stack in Docker

Run the complete production-like stack (`mongo`, `redis`, `api`, `worker`, and `web` via Nginx on port `8080`):

```bash
npm run docker:up      # Builds images and starts all services -> http://localhost:8080
npm run docker:logs    # Stream logs for api, worker, and web
npm run docker:down    # Stop all containers
```

Forward Stripe webhooks to Nginx while running in Docker:
```bash
stripe listen --forward-to localhost:8080/api/payments/webhook
```

---

## Testing & Quality Checks

```bash
# Backend unit tests & typecheck
npm test --workspace backend
npm run typecheck --workspace backend

# Frontend lint & production build
npm run lint --workspace frontend
npm run build --workspace frontend
```

Integration tests (`*.int.test.ts`) run against a real MongoDB replica set and Redis using the isolated `movie_booking_test` database and Redis DB `15`:
```bash
npm run infra:up
npm run test:int --workspace backend
```

---

## CI/CD

GitHub Actions workflows in [`.github/workflows`](.github/workflows) run on every pull request and push to `main`:

- **`ci.yml`:** Backend typecheck, unit tests, and build; frontend lint and build; multi-stage Docker image builds. On pushes to `main` (and version tags), images are published to GitHub Container Registry:
  ```bash
  docker pull ghcr.io/chamodhlv/movie-ticket-booking-system/backend:latest
  docker pull ghcr.io/chamodhlv/movie-ticket-booking-system/frontend:latest
  ```
- **`integration.yml`:** Spins up MongoDB (`rs0`) and Redis from `docker-compose.yml` and executes the backend integration test suite.

---

## Environment Variables

> Never commit real `.env` files or secrets to Git.

### Backend (`backend/.env`)

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `development`, `test`, or `production` |
| `PORT` | API port (default: `5000`) |
| `MONGO_URI` | MongoDB connection string (replica set required for transactions) |
| `REDIS_URL` | Redis connection URL |
| `CLIENT_ORIGIN` | Allowed CORS origin (e.g. `http://localhost:5173` or `http://localhost:8080`) |
| `APP_TIMEZONE` | IANA timezone for cinema schedules & analytics (default: `Asia/Colombo`) |
| `JWT_ACCESS_SECRET` | 32+ char secret for signing JWTs |
| `TICKET_SECRET` | 32+ char secret for HMAC-signing QR ticket tokens |
| `STRIPE_SECRET_KEY` | Stripe secret key (`sk_test_...`) |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (`whsec_...`) |
| `RESEND_API_KEY` | Resend API key (`re_...`) |
| `EMAIL_FROM` | Sender address (e.g. `CineBook <onboarding@resend.dev>`) |
| `EMAIL_WORKER_IN_API` | `"true"` to run BullMQ worker inside the API, `"false"` for separate worker container |
| `TRUST_PROXY` | Number of reverse proxies in front of the API (`0` local, `1` behind Nginx) |
| `WEB_DIST_DIR` | Optional path to built frontend `dist/` for single-container deployment |
| `WEB_CSP_MODE` | Content-Security-Policy mode when serving frontend: `report-only`, `enforce`, or `off` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Used only by `seed:admin` in development |

### Frontend (`frontend/.env`)

| Variable | Description |
| --- | --- |
| `VITE_API_URL` | Backend base URL (e.g. `http://localhost:5000`) |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Stripe publishable key (`pk_test_...`) |
| `VITE_APP_TIMEZONE` | Optional IANA timezone override |
| `VITE_CURRENCY` | Optional currency display override |

# RideSync — Share the Ride. Split the Cost.

Verified intercity carpools across Kerala and beyond. Drivers post highway routes, riders book seats between
any two towns on the way, and fuel + tolls are split fairly by the distance each person actually rides.
An AI assistant (Gemini with function calling) finds rides and two-ride connections, suggests pickup stops for drivers
and negotiates small detours with the driver and the passengers already on board.
Seats are paid through **Razorpay** (test mode): the backend verifies every payment before booking, and refunds
cancellations and any fare difference automatically.

```mermaid
flowchart LR
  subgraph Client["Expo app (Web + Android)"]
    Shell --> MFE1[mfe-ride-search]
    Shell --> MFE2[mfe-trip-tracker]
    Shell --> MFE3[mfe-driver-wallet]
    Shell --> MFE4[mfe-admin]
  end
  Client -- REST + Socket.io --> BFF[BFF: Express + Socket.io]
  BFF --> PG[(PostgreSQL)]
  BFF --> MG[(MongoDB)]
  BFF --> RD[(Redis cache)]
  PG -- WAL --> DBZ[Debezium] --> RP[[Redpanda / Kafka]]
  BFF -- gps.points, alerts --> RP
  RP -- consumers --> BFF
  BFF -- SOAP adapter --> SOAP[Legacy transport authority]
  BFF -- tools --> GEM[Gemini]
  BFF --> OSRM[OSRM routing] & NOM[Nominatim]
  BFF -- orders, capture, refunds --> RZP[Razorpay]
  Client -- checkout --> RZP
  PROM[Prometheus] -- scrape /metrics --> BFF
  GRAF[Grafana] --> PROM
```

## Prerequisites

Node 22, npm 10+, Docker Desktop (about 4 GB free RAM), Git. For Android: the **Expo Go** app on a phone that is on the same Wi‑Fi as the computer.

## Setup

```bash
npm install
cp .env.example .env
```

Fill in `.env`:

- `DEMO_PASSWORD`: password for all seeded demo accounts (8+ characters).
- `JWT_SECRET`: any long random string.
- `ENCRYPTION_KEY`: 64 hex characters. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test mode): sign up at <https://razorpay.com>, switch the dashboard to **Test Mode**, then **Settings → API Keys → Generate Test Key**. With them set, booking requires payment; the secret stays on the server.
- `GEMINI_API_KEY` (optional, free): go to <https://aistudio.google.com>, choose **Get API key**, then **Create API key**. Without it, the AI endpoints return a clear 503 and everything else still works.

## Run

```bash
npm run infra:up     # Postgres, Mongo, Redis, Redpanda (+console), Debezium, Prometheus, Grafana, SOAP mock; registers the CDC connector
npm run seed         # demo users, rides, bookings (dates are relative to today)
npm run dev:bff      # BFF on http://localhost:4000
npm run web          # Expo web on http://localhost:8081
npm run dev:app      # Expo dev server: scan the QR code with Expo Go on Android
npm run sim -- --ride <id> [--offroute]   # replay GPS for a ride (logs in as arun@ridesync.demo; --email for another driver)
```

| UI | URL |
|---|---|
| App (web) | http://localhost:8081 |
| BFF health / metrics | http://localhost:4000/health, http://localhost:4000/metrics |
| Grafana "RideSync Live" | http://localhost:3001/d/ridesync-live (anonymous viewer) |
| Prometheus | http://localhost:9090 |
| Redpanda Console (Kafka topics) | http://localhost:8085 |
| Debezium Connect | http://localhost:8083/connectors |

## Payments and notifications

- **Booking:** Book → review → Razorpay checkout (UPI, card, netbanking, wallet) → the BFF checks the signature (HMAC, timing-safe), captures the payment and only then books the seat. A payment id is `UNIQUE` on `escrow_payments`, so one payment can never book twice; if the seat was taken meanwhile, the payment is refunded at once.
- **Fair charging:** the fare quoted at booking is charged (the most a rider can owe). Fares only drop as more people share a stretch, so the difference is refunded when the rider taps **Arrived safely**. Cancelling, or the driver cancelling the ride, refunds everything.
- **No unpaid paths:** the plain booking route is off while Razorpay is configured; the AI assistant and accepted detours hand the rider a **Review & pay** button instead of booking.
- **Test payments:** UPI ID `success@razorpay`, or card `4111 1111 1111 1111` with any future expiry and any CVV.
- **Notifications** (bell in the navbar, live over Socket.io): passengers get seat booked, booking cancelled, ride cancelled by the driver, refund issued, part refund, and a reminder about an hour before pickup; drivers get new bookings, cancellations, verification results and wallet releases.

## Accounts

Log in with **email + password**, or sign up from the navbar. Passwords are hashed with scrypt.
`npm run seed` creates 4 demo users (`<firstname>@ridesync.demo`: an admin, a verified driver and two passengers), all with the password from `DEMO_PASSWORD` in `.env`.
The account list is kept outside the repo, not in git.

## Where each judged area lives

| # | Area | Proof |
|---|---|---|
| 1 | Cross-platform front end | `frontend/shell` (Expo SDK 58), one codebase for Web and Android. `frontend/shared/Map.web.js` and `Map.native.js` render the same Leaflet map |
| 2 | MFE + BFF | `frontend/mfe-*` packages each export `screens`, and `frontend/shell/App.js` composes them. All of them call the single BFF in `backend/bff` |
| 3 | BFF API | `backend/bff/src/routes/*` (REST + zod validation), `routes/payments.js` + `razorpay.js` (Razorpay orders, verification, refunds), `backend/bff/src/realtime.js` (Socket.io with JWT auth and rooms) |
| 4 | Caching | `backend/bff/src/cache.js` and `search.js` / `routing.js`. Search shows an `X-Cache: HIT/MISS` badge, and the metric is `ridesync_cache_hits_total` |
| 5 | Polyglot persistence | `infra/postgres/init.sql` (relational, transactional booking) plus Mongo `gps_logs`, `reviews`, `alerts`, `notifications`, `ai_conversations` |
| 6 | Event streaming + CDC | `infra/debezium/register-connector.json`, `backend/bff/src/events.js`, `kafka.js`. Topics are visible in Redpanda Console |
| 7 | Code review + security | `.github/workflows/ci.yml` (ESLint, tests), `codeql.yml`, `security.yml` (npm audit, Trivy, Gitleaks); `eslint.config.js`; helmet, rate limits, zod, AES-256-GCM; Razorpay signature checks (timing-safe HMAC) and `payments.test.js` |
| 8 | Observability | `backend/bff/src/logger.js` (pino), `metrics.js` (prom-client), `infra/grafana/provisioning/*` (dashboard + 4 alert rules) |
| 9 | Deployment & scaling | [`docs/deployment.md`](docs/deployment.md) |
| 10 | Legacy integration | [`docs/legacy-integration.md`](docs/legacy-integration.md), `backend/bff/src/verification.js`, `backend/legacy-soap-mock` |

Tests: `npm test`, 24 tests (fare split, auth guards, and payments: signatures, booking rules, refunds, fair charging, the verify endpoint). They need no database or Razorpay account. Lint: `npm run lint`.

More: [architecture](docs/architecture.md) · [demo script](docs/demo-script.md) · [PPT outline](docs/ppt-outline.md)

Mocked on purpose: driver payouts (payments are real Razorpay test payments; "held → released" is tracked in Postgres, and production would use Razorpay Route to hold and release each driver's share), GPS (simulator), and the licence check (SOAP mock: a licence ending in an even digit is valid).

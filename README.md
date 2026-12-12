# RideSync — Share the Ride. Split the Cost.

Verified intercity carpools across Kerala and beyond. Drivers post highway routes, riders book seats between
any two towns on the way, and fuel + tolls are split fairly by the distance each person actually rides.
An AI assistant (Gemini with function calling) finds rides and two-ride connections, suggests pickup stops for drivers
and negotiates small detours with the driver and the passengers already on board.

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

- `JWT_SECRET`: any long random string.
- `ENCRYPTION_KEY`: 64 hex characters. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
- `GEMINI_API_KEY` (optional, free): go to <https://aistudio.google.com>, choose **Get API key**, then **Create API key**. Without it, the AI endpoints return a clear 503 and everything else still works.

## Run

```bash
npm run infra:up     # Postgres, Mongo, Redis, Redpanda (+console), Debezium, Prometheus, Grafana, SOAP mock; registers the CDC connector
npm run seed         # demo users, rides, bookings (dates are relative to today)
npm run dev:bff      # BFF on http://localhost:4000
npm run web          # Expo web on http://localhost:8081
npm run dev:app      # Expo dev server: scan the QR code with Expo Go on Android
npm run sim -- --ride <id> [--offroute]   # replay GPS for a ride (driver login is automatic)
```

| UI | URL |
|---|---|
| App (web) | http://localhost:8081 |
| BFF health / metrics | http://localhost:4000/health, http://localhost:4000/metrics |
| Grafana "RideSync Live" | http://localhost:3001/d/ridesync-live (anonymous viewer) |
| Prometheus | http://localhost:9090 |
| Redpanda Console (Kafka topics) | http://localhost:8085 |
| Debezium Connect | http://localhost:8083/connectors |

## Demo accounts (OTP is always `123456`; the login screen has one-tap buttons)

| Phone | Name | Role |
|---|---|---|
| 9000000001 | Meera Nair | Admin |
| 9000000002 | Arun Kumar | Verified driver |
| 9000000003 | Priya Menon | Verified driver |
| 9000000004 | Rahul Varghese | Verified driver |
| 9000000005 | Fathima Rasheed | Verified driver |
| 9000000006 | Anu Thomas | Passenger |
| 9000000007 | Joseph Mathew | Passenger (use him for the verification demo) |
| 9000000008 | Divya Pillai | Verified driver |

## Where each judged area lives

| # | Area | Proof |
|---|---|---|
| 1 | Cross-platform front end | `frontend/shell` (Expo SDK 58), one codebase for Web and Android. `frontend/shared/Map.web.js` and `Map.native.js` render the same Leaflet map |
| 2 | MFE + BFF | `frontend/mfe-*` packages each export `screens`, and `frontend/shell/App.js` composes them. All of them call the single BFF in `backend/bff` |
| 3 | BFF API | `backend/bff/src/routes/*` (REST + zod validation), `backend/bff/src/realtime.js` (Socket.io with JWT auth and rooms) |
| 4 | Caching | `backend/bff/src/cache.js` and `search.js` / `routing.js`. Search shows an `X-Cache: HIT/MISS` badge, and the metric is `ridesync_cache_hits_total` |
| 5 | Polyglot persistence | `infra/postgres/init.sql` (relational, transactional booking) plus Mongo `gps_logs`, `reviews`, `alerts`, `notifications`, `ai_conversations` |
| 6 | Event streaming + CDC | `infra/debezium/register-connector.json`, `backend/bff/src/events.js`, `kafka.js`. Topics are visible in Redpanda Console |
| 7 | Code review + security | `.github/workflows/ci.yml` (ESLint, tests), `codeql.yml`, `security.yml` (npm audit, Trivy, Gitleaks); `eslint.config.js`; helmet, rate limits, zod, AES-256-GCM |
| 8 | Observability | `backend/bff/src/logger.js` (pino), `metrics.js` (prom-client), `infra/grafana/provisioning/*` (dashboard + 4 alert rules) |
| 9 | Deployment & scaling | [`docs/deployment.md`](docs/deployment.md) |
| 10 | Legacy integration | [`docs/legacy-integration.md`](docs/legacy-integration.md), `backend/bff/src/verification.js`, `backend/legacy-soap-mock` |

Tests: `npm test` (fare split and auth guards). Lint: `npm run lint`.

More: [architecture](docs/architecture.md) · [demo script](docs/demo-script.md) · [PPT outline](docs/ppt-outline.md)

Mocked on purpose: payments (escrow is a database state machine), OTP (`123456`), GPS (simulator), and the licence check (SOAP mock: a licence ending in an even digit is valid).

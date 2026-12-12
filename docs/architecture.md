# Architecture

## Components

| Component | Tech | Responsibility |
|---|---|---|
| `frontend/shell` | Expo (React Native + react-native-web) | Login, session, route guards, tab bar, inbox, profile. Composes the MFEs |
| `frontend/mfe-ride-search` | MFE package | Search, results, ride details + booking, offer-a-ride wizard, AI assistant chat |
| `frontend/mfe-trip-tracker` | MFE package | Your rides, live trip map, share link, SOS, arrived-safely, reviews, public tracking page |
| `frontend/mfe-driver-wallet` | MFE package | Driver verification, escrow wallet, detour-agent rules |
| `frontend/mfe-admin` | MFE package | Live alerts, user moderation, Grafana link |
| `frontend/shared` | package | API client, session/socket hooks, theme, UI kit, cross-platform Leaflet map |
| `backend/bff` | Node 22, Express 5, Socket.io | The only API the app talks to: REST, real-time, Kafka consumers, Gemini agent |
| `backend/gps-simulator` | Node script | Replays a ride's route as GPS points, with an optional off-route mode |
| `backend/legacy-soap-mock` | Node | Stand-in for the transport authority's SOAP licence/RC service |
| Infra | Docker Compose | Postgres 16, Mongo 7, Redis 7, Redpanda + Console, Debezium Connect, Prometheus, Grafana |

## Data flow: booking a seat

```mermaid
sequenceDiagram
  participant App
  participant BFF
  participant PG as Postgres
  participant DBZ as Debezium
  participant K as Redpanda
  App->>BFF: POST /rides/:id/book
  BFF->>PG: BEGIN; SELECT ride FOR UPDATE; seats_left -= n; INSERT booking + escrow(held); recompute fares; COMMIT
  BFF-->>App: 201 booking
  PG-->>DBZ: WAL (logical replication)
  DBZ->>K: cdc.public.bookings, cdc.public.rides
  K->>BFF: consumer
  BFF->>BFF: invalidate search cache
  BFF-->>App: Socket.io "notification" to the driver, "seats" to everyone viewing
```

## Data flow: live trip

The GPS simulator posts to `POST /rides/:id/gps`. The BFF saves the point to Mongo `gps_logs` and publishes it to `gps.points`.
The consumer computes the distance to the route polyline and pushes `position` to the `ride:<id>` room.
If the car is more than 2 km off the route, the BFF raises an alert: it goes to `alerts` and to the admin room, and it increments `ridesync_route_deviation_total`.
When the car is near a passenger's pickup, that passenger gets "Driver is ~X min away".

## Why PostgreSQL and MongoDB

- **Postgres** holds money and seats: users, driver profiles, rides, bookings, escrow and detours. Booking needs row locks and
  multi-table transactions so a seat is never sold twice and escrow always matches the bookings. Postgres is also the CDC source.
- **Mongo** holds high-volume, append-mostly, schema-flexible documents: GPS logs (time series, indexed on rideId+ts),
  alerts, reviews, notifications and AI conversations (variable-shape message arrays).

## Why Redis

Ride search scans every open ride's polyline and stops, so it is the hottest read path. Results are cached for 120 s under a version key,
and a CDC event on `rides` or `bookings` bumps the version, which invalidates every search at once. Route alternatives from OSRM are cached for 24 h,
and Nominatim reverse-geocodes are cached too, which keeps us under its 1 request per second policy. Hits and misses show in logs, in `X-Cache` and in Prometheus.

## Why Redpanda and Debezium

The BFF never has to remember to "also publish an event" after a write. Debezium reads the Postgres WAL, so every committed change
becomes an event, even changes made by the seed script or a DBA. Redpanda speaks the Kafka API in one small container
(512 MB, no ZooKeeper), and `kafkajs` code would run unchanged against MSK or Confluent in production.

## MFE approach

Each MFE is its own npm workspace package with its own entry (`index.js` exporting `screens`) and an owning team named in the header comment.
MFEs depend only on `@ridesync/shared`, never on each other. The shell composes them **at build time** and applies the route guards
(`guard: 'verifiedDriver' | 'admin'`). Navigation is a small stack plus tabs held in the shell. MFEs receive `nav` and `params` and
reach the session through `useSession()`.

**Production upgrade path:** runtime Module Federation with **Re.Pack** (Rspack/webpack for React Native) on mobile and Module Federation on web.
Each MFE then ships as an independently deployed remote bundle that the shell loads at startup. The package boundaries and the `screens` contract above
are already the federation contract.

## Security

- JWT (12 h) on every route except auth, health, metrics and the signed share link. Socket.io checks the JWT in the handshake and joins rooms only after an ownership check.
- `requireVerifiedDriver`, `requireAdmin` and ownership guards are covered by `auth.test.js`.
- Licence and vehicle numbers are encrypted with AES-256-GCM; the API only ever returns the last 4 characters.
- helmet, CORS allowlist, rate limits on auth and AI, zod on every input, parameterised SQL only.
- AI safety: the model only sees tool results. It can't book without an explicit "yes" from the user, and it may only pick stops from the candidate list (validated on the server).

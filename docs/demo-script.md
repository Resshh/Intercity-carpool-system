# Demo script (about 12 minutes)

**Before you start:** `npm run infra:up`, `npm run seed`, then `npm run dev:bff` and `npm run web`. Demo logins are in `demo-accounts.md` (outside the repo). Open these tabs:
the app at http://localhost:8081 (normal window and an incognito window), Grafana at http://localhost:3001/d/ridesync-live,
Redpanda Console at http://localhost:8085, and a terminal showing the BFF logs. Have Expo Go open on the phone (`npm run dev:app`, then scan the QR code).
Ride ids below are from a fresh seed (`TVM → Adoor` = 1, `Adoor → Pathanamthitta` = 2, the active trip = 8).

| # | Show | Say |
|---|---|---|
| 1 | **Cross-platform.** The same login screen on the browser and on the Android phone (Expo Go) | "One Expo codebase. The map is Leaflet in an iframe on web and in a WebView on Android, with the same component props." |
| 2 | **Landing + login.** Show the home page (hero, search bar, features). Search `Thiruvananthapuram → Adoor`: it asks you to log in. Log in as *anu@ridesync.demo* and you land on the results | "Email + password, scrypt-hashed. Every route except auth, towns and the share link needs a JWT. Admin tab hidden — she's not an admin." |
| 3 | **Cache.** Point at the **cache MISS** badge, press back and search again: **HIT** | "Ride search is cached in Redis under a versioned key. Hits and misses also go to Prometheus and the logs." |
| 4 | Open a result: the timeline with all stops, the map, the driver card and the **fair fare split** | "Fuel and tolls are split per road segment among everyone in the car on that segment, driver included. It's a pure function with unit tests (`fare.test.js`)." |
| 5 | **Book.** In the second window (logged in as Arun, the driver), a toast appears: *New booking* | "The booking is a Postgres transaction. Debezium streams the change to Redpanda, the BFF consumer pushes it over Socket.io. Here it is in Redpanda Console." Show the topic `cdc.public.bookings` |
| 6 | **MFE + BFF.** Show the `frontend/` folder: shell + 4 MFE packages + shared | "Each MFE is a separately owned package. The shell composes them, and they all talk to the single BFF. Runtime Module Federation with Re.Pack is our upgrade path." |
| 7 | **Driver verification.** Log in as *joseph@ridesync.demo*, tap **Publish** and get redirected to verification. Submit licence `KL07 2015 0012346` | "Guarded route. The row is saved as pending, CDC triggers our adapter, which calls the legacy SOAP service with timeout, retry and a circuit breaker." The toast says **You're verified ✅** |
| 8 | **AI stop suggester.** As Arun: Publish → `Thiruvananthapuram → Pathanamthitta` → pick a route (2–3 alternatives on the map) → the stops step | "OSRM gives the route alternatives. We sample the polyline, reverse-geocode with Nominatim, and Gemini picks 5–8 stops **only from that candidate list**, validated on the server." |
| 9 | **AI assistant.** As Anu: *Ask AI* → "Find a ride from Thiruvananthapuram to Pathanamthitta tomorrow morning" | "Function calling: the model only states what our tools return. No direct morning ride, so it calls `find_connecting_rides`, a deterministic algorithm: change at Adoor, about 30 min wait." Reply "yes" to book both legs |
| 10 | **AI detour negotiator.** "Can the Thiruvananthapuram–Pathanamthitta ride pick me up at Pandalam?" → confirm | "The quote comes from OSRM via the extra waypoint. The driver's agent checks his rules (max minutes, ₹/km, auto-accept), and passengers already on board get a one-tap vote in the Inbox." |
| 11 | **Live trip.** Terminal: `npm run sim -- --ride 8`. As Anu: Your rides → **Track live**. The car moves; the inbox shows *Driver is ~X min away* | "GPS goes to Mongo and the `gps.points` topic, then Socket.io to the trip room." |
| 12 | **Share link.** Tap *Share trip* and open the link in incognito | "Read-only family view. No login, a signed token that expires in 24 h." |
| 13 | **Safety.** Restart the simulator with `--offroute`. Press **SOS**. As Meera (admin): the Admin tab shows both alerts instantly. Acknowledge, then the Users tab → block a user | "Deviation over 2 km and SOS both go to the `alerts` topic and the admin room." |
| 14 | **Arrived safely.** As Anu: tap it, then as Arun open the wallet: **held → released** live. Leave a review | "Escrow is a state machine in Postgres. CDC on `escrow_payments` pushes the wallet update." |
| 15 | **Observability.** Grafana *RideSync Live*: request rate/latency, cache hit ratio, bookings, deviations, SOS, Kafka events by topic, AI tool calls. Alerting shows the rules firing | "pino JSON logs with request ids, prom-client metrics, provisioned dashboard and alert rules." |
| 16 | **Code quality.** GitHub → Actions: CI, CodeQL and Security scans all green | "ESLint and tests on every push, CodeQL, npm audit, a Trivy filesystem scan and Gitleaks." |
| 17 | **PPT only:** deployment (K8s, HPA + KEDA on Kafka lag, multi-region) and legacy integration diagrams | See `docs/deployment.md` and `docs/legacy-integration.md` |

**If something breaks live:** without a Gemini key the AI shows a clear "AI is off" notice and everything else still works. If OSRM is down, the seeded routes come from `fallback-routes.json`.

# PPT outline

1. **Title.** RideSync, *Share the Ride. Split the Cost.* Verified intercity carpools across Kerala and beyond. Team and hackathon name.
2. **The problem.** Highway drivers travel with empty seats. Intercity travellers face crowded buses, expensive taxis and unverified "rides" on chat groups. Small towns along the highway are underserved.
3. **Our solution in one picture.** A driver posts TVM → Pathanamthitta, riders book any segment (Kilimanoor → Adoor), and everyone pays only for the road they share.
4. **Existing solutions vs RideSync.**

   | | BlaBlaCar | Ola / Uber | **RideSync** |
   |---|---|---|---|
   | Model | Direct carpool, driver sets the price | Ride-hailing, commercial drivers | Carpool between any two towns on the route |
   | Price | Fixed per seat | Surge pricing | **Segment-fair split** of fuel + tolls |
   | No direct ride? | Search again | Book a taxi | **AI connecting rides** (change at a middle town) |
   | Pickup off the route | Message the driver | n/a | **AI detour negotiator** (driver rules + passenger votes) |
   | Safety | Profiles and reviews | In-app SOS | Verified licence via the authority, live share link, **route-deviation alerts**, SOS to a control room, escrow until "arrived safely" |

5. **Demo flow.** Search, book, live trip, arrive, wallet (screenshots).
6. **Agentic AI.** Gemini function calling with five tools. Guardrails: it never invents rides, prices or ids, booking needs an explicit "yes", and stops come only from validated candidates.
7. **AI stop suggester.** OSRM route, polyline sampling, Nominatim, then Gemini ranks real places; there's a fallback if it fails.
8. **Connecting rides + detour negotiator.** The algorithm is deterministic, and the AI explains it in plain words. Driver agent rules and the passenger vote flow.
9. **Architecture.** The diagram from the README: Expo shell + 4 MFEs, one BFF, Postgres + Mongo + Redis, Redpanda + Debezium, Prometheus + Grafana.
10. **Area 1: Cross-platform.** One codebase on Web and Android, and the shared Map component.
11. **Area 2: MFE + BFF.** Package boundaries, team ownership, build-time composition, Re.Pack Module Federation as the upgrade path.
12. **Area 3: BFF API.** REST + zod, Socket.io rooms with JWT, route guards (tested).
13. **Area 4: Caching.** Versioned search keys invalidated by CDC, 24 h route cache, Nominatim cache. Show the `X-Cache` badge and the hit-ratio panel.
14. **Area 5: Polyglot persistence.** Why Postgres (seats, money, transactions, CDC) and why Mongo (GPS time series, alerts, reviews, AI conversations).
15. **Area 6: Event streaming + CDC.** Topics and consumers table. Redpanda Console screenshot.
16. **Area 7: Code review + security.** The CI / CodeQL / Trivy / Gitleaks badges, helmet, rate limits, AES-256-GCM, JWT.
17. **Area 8: Observability.** Dashboard screenshot and the 4 alert rules (deviation, SOS, BFF down, 5xx > 5%).
18. **Area 9: Deployment & scaling.** K8s, HPA + KEDA on Kafka lag, read replicas, multi-region active-active, CDN, failover (diagrams from `deployment.md`).
19. **Area 10: Legacy integration.** Anti-corruption layer, VPN/mTLS, async via Kafka, retry, circuit breaker (diagrams from `legacy-integration.md`).
20. **What's mocked and what's next.** Payments (UPI escrow via a PSP), phone OTP or 2FA on top of passwords, real GPS from the driver app, Re.Pack federation, women-only rides, carbon savings.
21. **Thank you / Q&A.** Repo link and the demo accounts.

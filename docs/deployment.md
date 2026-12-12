# Deployment & scaling (Area 9)

## Target topology (Kubernetes, multi-region active-active)

```mermaid
flowchart TB
  U[Riders & drivers] --> GLB[Global load balancer<br/>GeoDNS / Anycast + health checks]
  U --> CDN[CDN: Expo web build<br/>static assets, edge cached]
  GLB --> R1 & R2
  subgraph R1[Region A: Mumbai]
    ING1[Ingress + WAF + rate limit] --> BFF1[BFF Deployment<br/>HPA 3..30 pods]
    BFF1 --> RC1[(Redis cluster)]
    BFF1 --> PG1[(Postgres primary)]
    PG1 -.streaming replica.-> PGR1[(Read replicas)]
    BFF1 --> PGR1
    BFF1 --> MG1[(Mongo replica set)]
    PG1 --> DBZ1[Debezium] --> K1[[Kafka / Redpanda cluster]]
    K1 --> CON1[Consumer Deployment<br/>HPA on consumer lag]
  end
  subgraph R2[Region B: Hyderabad]
    ING2[Ingress + WAF] --> BFF2[BFF Deployment]
    BFF2 --> RC2[(Redis)]
    BFF2 --> PG2[(Postgres standby / regional primary)]
    BFF2 --> MG2[(Mongo members)]
    K2[[Kafka]] --> CON2[Consumers]
  end
  PG1 <-.replication.-> PG2
  MG1 <-.replica set spans regions.-> MG2
  K1 <-.MirrorMaker 2.-> K2
```

## Kubernetes building blocks

| Piece | Choice |
|---|---|
| BFF | `Deployment` (stateless), readiness probe on `/health`, liveness on the process, `PodDisruptionBudget` minAvailable 2 |
| Socket.io across pods | `@socket.io/redis-adapter` so a push from any pod reaches every room. Sticky sessions at the ingress are only needed for the polling fallback |
| Kafka consumers | A separate `Deployment` running the same image with `ROLE=consumer`, so consumer and API scaling are independent |
| Config/secrets | `ConfigMap` + external secrets (Vault / cloud KMS) for `JWT_SECRET`, `ENCRYPTION_KEY`, `GEMINI_API_KEY` |
| Data | Managed Postgres (RDS/Cloud SQL), MongoDB Atlas, managed Redis, MSK/Confluent, or operators (CloudNativePG, Strimzi) |
| Observability | Prometheus Operator `ServiceMonitor` on `/metrics`, Grafana, the same alert rules as `infra/grafana/provisioning/alerting` |
| Delivery | GitHub Actions: lint, test, CodeQL, Trivy, then image build, then Argo CD (GitOps) with canary rollout via Argo Rollouts |

## Autoscaling for peak hours (Friday evening, festivals, long weekends)

```mermaid
flowchart LR
  P[Prometheus] -->|CPU, RPS| HPA1[HPA: BFF<br/>target 60% CPU or 150 rps/pod]
  P -->|kafka consumergroup lag| KEDA[KEDA ScaledObject<br/>consumers: 1 pod per 1k lag]
  HPA1 --> BFF[BFF pods]
  KEDA --> CON[Consumer pods]
  CA[Cluster Autoscaler / Karpenter] --> Nodes
  BFF --> CA
  SCHED[Scheduled scale-up<br/>Fri 16:00, festival calendar] --> HPA1
```

- **BFF:** HPA on CPU plus requests per second (Prometheus adapter). minReplicas is raised ahead of known peaks with a CronJob or a KEDA cron trigger.
- **Consumers:** KEDA scales on Kafka consumer-group lag. The partition count (e.g. 24 for `gps.points`, keyed by rideId) caps useful parallelism and keeps each ride's points in order.
- **Nodes:** Karpenter / Cluster Autoscaler adds capacity, with spot instances for consumers.

## Handling maximum load

| Pressure | Mechanism |
|---|---|
| Search storms | Redis cache (versioned keys, 120 s TTL) absorbs repeated searches. Read replicas serve cache misses. The CDN caches the town list and static assets |
| Booking spikes | Short Postgres transactions with `SELECT … FOR UPDATE` on one ride row, so contention stays per ride. PgBouncer handles connection pooling |
| GPS firehose | Writes go to Kafka first (`gps.points`) and the consumers batch them into Mongo. Kafka buffers bursts so the API never waits on downstream work |
| Abuse / overload | Per-IP and per-user rate limits (in the app and at the ingress/WAF), and AI routes have tighter limits. Load shedding returns 503 with `Retry-After` before the pods saturate |
| Slow dependencies | Timeouts, retries with backoff and circuit breakers (OSRM, Nominatim, SOAP, Gemini), with a fallback for each: local routes, known stops, deterministic search |

## Multi-region, replication and failover

- **Active-active stateless tier:** both regions serve traffic. The global load balancer routes users to the nearest healthy region and removes a region when its health checks fail.
- **Postgres:** one write primary per *home region*. Rides are partitioned by state/corridor, so Kerala rides are written in Mumbai. A synchronous standby sits in a second AZ, async replicas sit in the other region, and automatic failover is handled by Patroni or the managed service (RPO ≈ 0 inside a region, seconds across regions).
- **Mongo:** a replica set spread across regions, with majority write concern for alerts and reviews (`w:1` is fine for GPS points).
- **Kafka:** a cluster per region, mirrored with MirrorMaker 2. Consumers are idempotent (upserts keyed by ids), so replays are safe.
- **Redis:** a cache per region, so losing it only costs cache misses.
- **DR drills:** quarterly region evacuation. Backups are point-in-time recovery for Postgres and snapshots for Mongo, kept for 30 days.

```mermaid
sequenceDiagram
  participant GLB as Global LB
  participant A as Region A
  participant B as Region B
  GLB->>A: health check fails ×3
  GLB->>B: shift 100% traffic
  B->>B: promote Postgres replica (Patroni)
  B->>B: HPA scales BFF on new load
  Note over B: Socket.io clients reconnect automatically and rejoin rooms
```

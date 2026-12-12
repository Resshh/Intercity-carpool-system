# Legacy integration (Area 10)

**Scenario:** the state transport authority (licences and vehicle RC) runs an on-prem Java system that exposes only a SOAP web service
behind its own firewall. RideSync must verify drivers against it without being coupled to its schema, its speed or its uptime.

## Component view

```mermaid
flowchart LR
  subgraph Cloud["RideSync (cloud)"]
    APP[App] --> BFF[BFF]
    BFF -->|INSERT driver_profiles status=pending| PG[(Postgres)]
    PG -->|WAL| DBZ[Debezium] --> K[[Kafka: cdc.public.driver_profiles]]
    K --> ACL["Verification adapter<br/>(anti-corruption layer)<br/>backend/bff/src/verification.js"]
    ACL -->|UPDATE status verified/rejected| PG
    ACL -.response cache.-> RC[(Redis)]
  end
  ACL -->|"SOAP 1.1 over mTLS"| GW[Site-to-site VPN /<br/>secure tunnel + API gateway]
  subgraph OnPrem["Transport authority (on-prem)"]
    GW --> JAVA[Java SOAP service<br/>VerifyDriverLicence]
    JAVA --> ORA[(Legacy DB)]
  end
```

- **Anti-corruption layer:** `verification.js` is the only code that knows SOAP, XML envelopes and the authority's field names and codes.
  It maps them to our own model (`verified` / `rejected` + a reason). Nothing else in RideSync imports it or sees XML.
- **No direct coupling:** the app never calls the legacy system. Submitting the form only writes a `pending` row. The check runs
  **asynchronously** from the CDC event, so a slow or offline authority never blocks a user request.
- **Secure path:** a site-to-site VPN (or a cloud private link / reverse tunnel initiated from on-prem) carries mTLS traffic to an API gateway in the authority's DMZ.
  No inbound ports are opened on their side. Credentials live in the secret store, never in code.

## Sequence

```mermaid
sequenceDiagram
  participant D as Driver (app)
  participant B as BFF
  participant P as Postgres
  participant K as Kafka (CDC)
  participant A as Verification adapter
  participant S as Legacy SOAP
  D->>B: POST /drivers/verification
  B->>P: upsert driver_profiles (encrypted licence, status=pending)
  B-->>D: 202 "Checking with the transport authority"
  P-->>K: change event (Debezium)
  K->>A: driver_profiles pending
  loop up to 3 attempts, exponential backoff
    A->>S: VerifyDriverLicence (3 s timeout)
    S-->>A: SOAP response / fault / timeout
  end
  alt valid
    A->>P: status = verified
  else invalid
    A->>P: status = rejected (+ reason)
  else timeout / circuit open
    A->>A: stays pending, retried in 30 s
  end
  P-->>K: change event
  K->>B: consumer
  B-->>D: Socket.io "You're verified ✅"
```

## Resilience built in

| Concern | Implementation |
|---|---|
| Slow service | `AbortSignal.timeout(3000)` on every SOAP call |
| Transient faults | Retry up to 3 times with exponential backoff |
| Outage | Circuit breaker: after 3 consecutive failures it opens for 30 s and calls fail fast. Profiles stay `pending` and are retried later instead of hammering the authority |
| Duplicate events | The adapter is idempotent: it only acts on `pending` rows, so Kafka redelivery is harmless |
| Load on the legacy system | Kafka is the buffer. The consumer controls concurrency, so peak sign-ups queue up instead of overwhelming the Java service |
| Repeated lookups (production) | Cache positive results in Redis for 24 h, keyed by a hash of the licence number |
| Data protection | Licence and vehicle numbers are AES-256-GCM encrypted at rest. Only the adapter decrypts them, just before the call |

## The mock

`backend/legacy-soap-mock/server.js` is a tiny SOAP 1.1 endpoint (Docker, port 8088) that mimics the authority. A licence ending in an **even digit**
is valid; any other licence returns `INVALID` with a reason. Point `SOAP_URL` at the real gateway to switch over; no other code changes are needed.

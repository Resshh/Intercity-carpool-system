# RideSync: purposeful AI, Google Maps, Razorpay: design

Date: 2026-12-12 · Status: draft for approval

## Intent

RideSync is a solo entry for the "Agentic AI & Skills" hiring hackathon (brief #10: intercity carpool seat booking
and fuel split). Today the AI is a Gemini chat assistant plus two Gemini helpers (stop suggester, detour negotiator).
The owner does not want AI that is "just Gemini plugged in". Every AI piece must solve a problem from the brief,
and the choice of model must be explainable: **the right-sized model for each job**. That story is meant to land with
interviewers from the MNCs on the panel. In the same pass, swap the free OSM/OSRM stack for Google Maps Platform where
it adds something real, and replace the mocked escrow with real Razorpay payments (test mode), reusing the owner's
earlier Razorpay code.

## Goals

1. **Local safety model.** A small model runs inside the BFF (no GPU, no API key, no per-call cost). It classifies
   every review and SOS note for safety problems and raises an admin alert through the existing Kafka alerts pipeline.
2. **Gemini document reader.** The driver photographs their licence and vehicle registration (RC). Gemini vision
   extracts the fields, fills in the verification form, and flags a name that doesn't match the account.
3. **Google Maps.** Real toll prices go into the fare split, place search lets riders type any pickup or drop point,
   rides are matched to that point, and the map is drawn with Google Maps.
4. **Razorpay.** Riders pay when they book. The driver's share is released at drop-off, and riders are refunded
   automatically when the fare drops or the booking is cancelled.
5. Each piece is visible in the demo and in metrics and logs, and still works (degraded) when its key is missing.

## Non-goals

- No on-device LLM (a 2.6 GB download, and it doesn't run in Expo Go).
- No Jev. The owner's key returned 401, and access is gated.
- No in-trip chat feature. The safety model runs only on text that already exists: reviews and SOS notes.
- No real payouts to drivers. Razorpay Route needs KYC'd linked accounts, so the driver wallet stays an in-app ledger
  backed by real captured payments.
- No Roads API snap-to-roads. The simulated GPS already follows the route polyline, so snapping adds nothing visible.
- No Route Optimization API, no Navigation SDK.

## Anti-goals (a failure even if it works)

- An AI feature a judge can tell is a wrapper ("we call Gemini to say hello").
- The demo breaking on stage because a model download, a Maps key or a Razorpay key is missing. Every external piece
  falls back cleanly (see each part).
- Charging a rider without a seat. Money moves only after the database agrees, and any mismatch refunds.
- New heavy infrastructure. RAM is around 12 GB and Docker is already near its 5 GB budget, so add no new containers.

## Constraints

- JavaScript ES modules, Node 22, Express 5 BFF, Expo SDK 58 shell (web + Android via Expo Go), npm workspaces.
- Plain `fetch` for Razorpay and Google APIs (matches the existing code and the owner's previous project). No vendor SDKs.
- Secrets go only in `.env` (already git-ignored), with placeholders in `.env.example`.
- Keep the existing 10 judged areas working. New events go through the existing Kafka topics and Mongo `alerts`.
- Must run fully in Expo Go on Android, so no custom native modules.

## Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | **Right-sized models:** local classifier for high-volume safety text, Gemini vision for documents, existing Gemini assistant grounded on Maps data | Two AI runtimes to explain, but each has a clear reason | **Picked by owner** |
| B | Everything on-device (Gemma 4 via react-native-executorch) | Impressive on paper; 2.6 GB model, no Expo Go, risky demo | Rejected |
| C | Jev decision model for accept/flag decisions, plus Gemini | Elegant fit for detour decisions; key returned 401, access gated | Rejected for now |

## Design

### 1. Local safety classifier (BFF)

- **Runtime:** `@huggingface/transformers` (transformers.js) in Node, CPU, quantized model. The model loads lazily on
  first use and is cached on disk. The download happens once, at `npm run seed` time, so the demo never waits on it.
- **Task:** zero-shot classification of English text into `harassment`, `unsafe driving`, `threat or violence`,
  `fraud or overcharging`, `no safety issue`. **Builder's call:** the exact model, as long as it is a small NLI model
  under 100 MB quantized that classifies in under about 200 ms on a laptop CPU. Record the measured latency in the README.
- **Where it runs:**
  - `POST /bookings/:id/review`: classify `text`. If a safety label scores at or above the threshold (builder's call,
    starting at 0.7), save the review with `flagged: {label, score}`, hide it from the public ride page until an admin
    acknowledges it, and produce a `REVIEW_FLAG` event on the existing alerts topic.
  - `POST /bookings/:id/sos`: classify `note` when present and attach `{label, score}` to the SOS alert, so the
    admin control room shows "SOS: unsafe driving (0.91)".
- **Ratings (my call):** flagged reviews are left out of the driver's average rating, in both `driverRatings`
  (search) and the ride page, until an admin approves them. Rejected reviews never count.
- **Admin:** the existing alerts list shows the new type with its label and score. Acknowledging a `REVIEW_FLAG`
  un-hides the review if the admin approves it, or keeps it hidden if the admin rejects it.
- **Metrics:** `ridesync_ai_safety_checks_total{label}` and a latency histogram `ridesync_ai_safety_seconds`.
- **Fallback:** if the model fails to load, log a warning, skip classification, and still save the review. Never block it.
- **Known limit:** English only. Malayalam and Manglish text will be weak. Say so on the PPT.

### 2. Gemini licence and RC reader

- **Endpoint:** `POST /ai/scan-document` with `{ kind: 'licence' | 'rc', imageBase64 }`, for drivers only, rate-limited
  like the other AI routes, with a body cap of about 5 MB.
- Gemini (the existing `generate` helper and model from env) is called with the image and a JSON response schema:
  - licence: `{ licenseNo, name, dob }`
  - rc: `{ vehicleNo, ownerName, model }`
- The server compares the extracted name with the account name (case- and space-insensitive, initials allowed,
  builder's call on the exact rule) and returns `{ fields, nameMatches, warnings[] }`.
- **Images are not stored**, only the extracted fields. The existing verification then submits them to the SOAP
  legacy check as it does today. Encryption at rest of the licence number is unchanged.
- **Frontend (`mfe-driver-wallet/Verify.js`):** two "Scan licence" and "Scan RC" buttons above the form. They pick a
  photo with the camera or gallery, fill in the fields, and show a warning banner if the name doesn't match. The
  fields stay editable. **Builder's call:** `expo-image-picker` (works in Expo Go) or a plain web file input.
- **Fallback:** with no Gemini key, the buttons are hidden and the manual form works as today.

### 3. Google Maps Platform

One server key, `GOOGLE_MAPS_API_KEY`, for the Routes and Places APIs (called from the BFF and cached in Redis as
routes are today). One browser key, `GOOGLE_MAPS_BROWSER_KEY`, for map rendering. In development both can be the
same key. If either is missing, the current OSRM, Nominatim and Leaflet code paths stay as the fallback.

- **Routes API (`computeRoutes`) replaces OSRM in `routing.js`:** driving, traffic-aware, alternative routes, with
  `extraComputations: ["TOLLS"]`.
  - The route's `tollInfo.estimatedPrice` (INR) sets `rides.toll_total`, which today is a manual estimate.
  - **Builder's call:** whether `fare.js` keeps spreading the toll per km, or charges each toll to the passengers on
    board at that point. The latter needs plaza positions, which Routes doesn't return, so the per-km spread with a
    *real total* is the expected outcome. Keep the existing `ponytail:` note updated.
  - Detour quotes (`ai/detour.js`) use the same function.
- **Places API (New):**
  - Autocomplete, restricted to India, is used in the search box, the offer-ride form and the assistant.
  - The `geocode` tool behind the assistant (`ai/geocode.js`) moves from Nominatim to Places Text Search.
  - The assistant's replies now name real places with place IDs, which is the "grounded on Maps data" part of approach A.
- **Pickup point matcher (the brief's first workflow):**
  - Search accepts a place (name and lat/lng) for pickup and for drop, in addition to known town names.
  - A ride matches when both points lie within 3 km of its route polyline (`projectOnPolyline` already exists) and
    the pickup comes before the drop.
  - The booking stores the place name as `pickup_stop` / `drop_stop` and the projected km as `pickup_km` / `drop_km`,
    so `fare.js` needs no change.
  - The ride's existing named stops are still listed for drivers. Points more than 3 km off the route still go
    through the existing AI detour flow.
- **Map rendering (`frontend/shared/mapHtml.js`):** the same single HTML page (iframe on web, WebView on Android)
  loads the Google Maps JS API when a browser key is configured, and Leaflet otherwise. The props contract
  (`routes`, `markers`, `car`) is unchanged, so no screen changes.
- **Budget:** the India free caps (Essentials 70k, Pro 35k a month) cover a hackathon. Redis caching of routes and
  places keeps calls low.

### 4. Razorpay payments (test mode)

Reuse `D:\Mern_stack\odoo_hackthon\Subscription_Management_System\server\src\lib\razorpay.js` almost verbatim as
`backend/bff/src/razorpay.js`: create order, fetch order and payment, capture, refund, and timing-safe HMAC signature
check. Keys come from `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.

**Rule: pay first, book in the same step, refund on any mismatch.**

1. `POST /rides/:id/checkout` with `{pickup, drop, seats, luggage}` quotes the fare as booking does today and creates
   a Razorpay order for that amount. The booking details and the user ID go in the order `notes`. It returns
   `{key_id, order_id, amount}`.
2. The client opens Razorpay Checkout.
3. `POST /payments/verify` with `{order_id, payment_id, signature}`:
   - Check the signature, fetch the order and payment, and capture if the payment is only authorized.
   - Then call the existing `bookSeat` in a transaction, with the escrow row saving `paid_amount`,
     `razorpay_order_id` and `razorpay_payment_id` in status `held`.
   - Idempotent on `payment_id`: a retry returns the same booking.
   - If `bookSeat` fails (seat gone, ride started), refund the full payment immediately and return 409 with
     "Seat no longer available, refunded".
4. **Fare drops:** `recomputeFares` already lowers `escrow_payments.amount` when people join. The amount paid stays in
   `paid_amount`.
5. **Drop-off** (`/bookings/:id/arrived` and the driver-side release in `rides.js`):
   - Escrow becomes `released` for `amount`. The existing CDC event credits the driver wallet.
   - If `paid_amount > amount`, refund the difference through Razorpay and store `refund_id`.
   - The rider sees "₹X back, 2 more people joined".
6. **Cancel:** escrow becomes `refunded` and Razorpay refunds the full `paid_amount`.
7. **Detours:** the rider pays the quoted detour fare when they confirm the detour request, through the same
   checkout. If the driver or the passengers reject it, refund in full. The AI assistant's `book_seat` and
   `request_detour` tools no longer book directly. They return a "Pay ₹X" action that the chat renders as a button,
   which opens the same checkout.
- **Detour payment (my call):**
  - The rider pays the quoted seat share plus `extra_fare` when they send the detour request.
  - The payment is held on `detour_requests`, in new columns `paid_amount`, `razorpay_order_id` and
    `razorpay_payment_id`, because no booking exists yet.
  - On `finalize`, `bookSeat` creates the booking and its escrow row from those values.
  - On rejection, or if `bookSeat` fails at finalize, the rider is refunded in full automatically.
  - Detours start where the matcher ends, at more than 3 km off the route (today they start at more than 1 km).
- **Driver cancels the ride (my call):** every paid booking is refunded.
  - Razorpay is called after the database commit, one booking at a time.
  - A failed refund leaves the escrow row in a new status `refund_failed`, with the error logged.
  - `refund_failed` rows show in the admin control room with a "Retry refund" button.
  - This is best effort, which is acceptable in test mode. A queue-based retry is the upgrade path.
- **Database:** add `paid_amount`, `razorpay_order_id`, `razorpay_payment_id` (unique) and `refund_id` to
  `escrow_payments`, by editing `infra/postgres/init.sql`. The project re-seeds from scratch, so there are no
  migrations.
- **Checkout UI:**
  - On web, load `checkout.js` and open the modal, as in the owner's InvoiceDetail.jsx.
  - On Android in Expo Go, the native SDK isn't available. Open a small BFF-served page `/pay/:orderId` that runs
    `checkout.js` in a WebView, and post the result back with `postMessage`, the same bridge the map uses.
- **Fallback:** with no Razorpay keys, booking works as today (mock escrow) and the UI labels it "Demo payment".
- **Webhooks are skipped:** verification is synchronous and idempotent, which is enough for a demo. A
  `payment.captured` webhook is the upgrade path, and is noted in `docs/deployment.md`.

### Tests and docs

- `npm test` adds:
  - the Razorpay signature check (valid, tampered, wrong length)
  - the refund-difference calculation at drop-off
  - classifier threshold handling, using a stubbed model
- README:
  - the area table gains an AI row ("right-sized models") and a payments row
  - setup lists the new env keys, with links for creating them
- `docs/architecture.md` diagram adds Google Maps, Razorpay and the local model.
- `docs/demo-script.md` adds a 60-second segment:
  1. scan a licence, which shows a name-mismatch warning
  2. book and pay, then two more riders join and the refund appears at drop-off
  3. leave a nasty review, which appears in the admin control room with its label and score

## Left to the builder

The exact local model, threshold values, the name-match rule, the image-picker choice, and the toll attribution rule.
Each is marked above. File layout follows the existing structure (`backend/bff/src/ai/*`, `routes/*`, `mfe-*`).

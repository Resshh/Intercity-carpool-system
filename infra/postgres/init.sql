-- RideSync relational schema (source of truth; CDC via Debezium)

CREATE TABLE users (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  is_admin    BOOLEAN NOT NULL DEFAULT FALSE,
  is_blocked  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE driver_profiles (
  user_id             INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  license_no_enc      TEXT NOT NULL,
  license_last4       TEXT NOT NULL,
  dob                 DATE,
  vehicle_no_enc      TEXT NOT NULL,
  vehicle_last4       TEXT NOT NULL,
  vehicle_model       TEXT NOT NULL,
  seats_total         INT NOT NULL CHECK (seats_total BETWEEN 1 AND 7),
  luggage_capacity    TEXT NOT NULL CHECK (luggage_capacity IN ('small','medium','large')),
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  reject_reason       TEXT,
  -- Detour negotiator preferences (driver agent rules)
  max_detour_minutes  INT NOT NULL DEFAULT 15,
  min_rate_per_km     NUMERIC(8,2) NOT NULL DEFAULT 8,
  auto_accept_detours BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE rides (
  id               SERIAL PRIMARY KEY,
  driver_id        INT NOT NULL REFERENCES users(id),
  origin_name      TEXT NOT NULL,
  dest_name        TEXT NOT NULL,
  route_polyline   JSONB NOT NULL,          -- [[lat,lng], ...]
  stops            JSONB NOT NULL,          -- [{name, lat, lng, km}]
  distance_km      NUMERIC(8,2) NOT NULL,
  duration_min     INT NOT NULL,
  depart_at        TIMESTAMPTZ NOT NULL,
  seats_total      INT NOT NULL,
  seats_left       INT NOT NULL CHECK (seats_left >= 0),
  luggage_capacity TEXT NOT NULL DEFAULT 'medium',
  fuel_cost_per_km NUMERIC(8,2) NOT NULL,
  toll_total       NUMERIC(8,2) NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','active','completed','cancelled')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX rides_depart_idx ON rides (depart_at) WHERE status = 'scheduled';

CREATE TABLE bookings (
  id           SERIAL PRIMARY KEY,
  ride_id      INT NOT NULL REFERENCES rides(id),
  passenger_id INT NOT NULL REFERENCES users(id),
  pickup_stop  TEXT NOT NULL,
  drop_stop    TEXT NOT NULL,
  pickup_km    NUMERIC(8,2) NOT NULL,
  drop_km      NUMERIC(8,2) NOT NULL,
  seats        INT NOT NULL DEFAULT 1 CHECK (seats > 0),
  luggage      TEXT NOT NULL DEFAULT 'small' CHECK (luggage IN ('none','small','medium','large')),
  fare         NUMERIC(10,2) NOT NULL,
  detour_fee   NUMERIC(10,2) NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','picked_up','dropped','cancelled')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (drop_km > pickup_km)
);
CREATE INDEX bookings_ride_idx ON bookings (ride_id);

CREATE TABLE escrow_payments (
  id          SERIAL PRIMARY KEY,
  booking_id  INT NOT NULL UNIQUE REFERENCES bookings(id),
  amount      NUMERIC(10,2) NOT NULL,
  status      TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','released','refunded')),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  razorpay_payment_id TEXT UNIQUE,              -- set when paid through Razorpay; UNIQUE = one payment, one booking
  paid_amount         NUMERIC(10,2),            -- what Razorpay charged (the fare quoted at booking)
  refunded_amount     NUMERIC(10,2) NOT NULL DEFAULT 0
);

CREATE TABLE detour_requests (
  id               SERIAL PRIMARY KEY,
  ride_id          INT NOT NULL REFERENCES rides(id),
  passenger_id     INT NOT NULL REFERENCES users(id),
  pickup_label     TEXT NOT NULL,
  pickup_lat       DOUBLE PRECISION NOT NULL,
  pickup_lng       DOUBLE PRECISION NOT NULL,
  drop_stop        TEXT NOT NULL,
  seats            INT NOT NULL DEFAULT 1,
  extra_km         NUMERIC(8,2) NOT NULL,
  extra_minutes    INT NOT NULL,
  extra_fare       NUMERIC(10,2) NOT NULL,
  new_route        JSONB NOT NULL,          -- {polyline, stops, distance_km, duration_min}
  driver_decision  TEXT NOT NULL DEFAULT 'pending' CHECK (driver_decision IN ('pending','accepted','rejected')),
  driver_note      TEXT,
  passenger_votes  JSONB NOT NULL DEFAULT '{}',  -- {"<userId>": "accepted"|"rejected"}
  status           TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','accepted','rejected')),
  booking_id       INT REFERENCES bookings(id),  -- set once the passenger has paid for the detour seat
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

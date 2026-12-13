-- Smart locker (simulated until real hardware is chosen): every fridge has compartments; staff load an order into
-- a compartment; a scan opens it; the order is collected only when the door-closed event arrives. Door, temperature
-- and heartbeat events are recorded; commands to the lock wait for the device's acknowledgement.
CREATE TABLE compartments (
  id         TEXT PRIMARY KEY,                      -- <point id>-<nn>
  point_id   TEXT NOT NULL REFERENCES points(id),
  label      TEXT NOT NULL,                         -- printed on the door, e.g. A07
  size       TEXT NOT NULL DEFAULT 'M' CHECK (size IN ('S', 'M', 'L')),
  state      TEXT NOT NULL DEFAULT 'free' CHECK (state IN ('free', 'reserved', 'loaded', 'out_of_service')),
  door       TEXT NOT NULL DEFAULT 'closed' CHECK (door IN ('open', 'closed')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX compartments_point ON compartments(point_id, state);
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
INSERT INTO compartments (id, point_id, label, size)
  SELECT p.id || '-' || printf('%02d', n.i), p.id, printf('A%02d', n.i), CASE WHEN n.i % 4 = 0 THEN 'L' ELSE 'M' END
  FROM points p JOIN n ON n.i <= p.cells;

CREATE TABLE locker_assignments (
  order_id       TEXT PRIMARY KEY REFERENCES orders(id),
  point_id       TEXT NOT NULL REFERENCES points(id),
  compartment_id TEXT NOT NULL REFERENCES compartments(id),
  status         TEXT NOT NULL CHECK (status IN ('loading', 'loaded', 'opened', 'collected', 'cancelled')),
  assigned_at    TEXT NOT NULL DEFAULT (datetime('now')),
  loaded_at      TEXT,
  loaded_by      TEXT,
  opened_at      TEXT,
  collected_at   TEXT,
  close_alerted  INTEGER NOT NULL DEFAULT 0,          -- "door still open / not confirmed" alert sent
  note           TEXT
);
CREATE INDEX locker_assignments_compartment ON locker_assignments(compartment_id, status);

CREATE TABLE locker_commands (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id       TEXT NOT NULL REFERENCES points(id),
  compartment_id TEXT NOT NULL REFERENCES compartments(id),
  command        TEXT NOT NULL CHECK (command IN ('open')),
  reason         TEXT NOT NULL CHECK (reason IN ('pickup', 'loading', 'emergency')),
  order_id       TEXT,
  issued_by      TEXT NOT NULL,                     -- "device:<id>", "user:<tg id>"
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'acked', 'failed', 'expired')),
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  acked_at       TEXT
);
CREATE INDEX locker_commands_point ON locker_commands(point_id, status);

CREATE TABLE locker_events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id       TEXT NOT NULL REFERENCES points(id),
  compartment_id TEXT,
  source         TEXT NOT NULL,                     -- "device:<id>" or "simulator:<tg id>"
  type           TEXT NOT NULL CHECK (type IN ('door_opened', 'door_closed', 'temperature', 'heartbeat', 'lock_fault')),
  value          REAL,                              -- °C for temperature
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX locker_events_point ON locker_events(point_id, created_at);

-- Fridge health: allowed temperature range, last reading, last heartbeat, alert flags (one alert per incident).
ALTER TABLE points ADD COLUMN temp_min REAL NOT NULL DEFAULT 2;
ALTER TABLE points ADD COLUMN temp_max REAL NOT NULL DEFAULT 6;
ALTER TABLE points ADD COLUMN last_temp REAL;
ALTER TABLE points ADD COLUMN last_temp_at TEXT;
ALTER TABLE points ADD COLUMN last_heartbeat_at TEXT;
ALTER TABLE points ADD COLUMN temp_alerted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE points ADD COLUMN offline_alerted INTEGER NOT NULL DEFAULT 0;

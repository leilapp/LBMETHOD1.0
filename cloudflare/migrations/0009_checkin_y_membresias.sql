-- Mejoras del 04/12/2026: check-in semanal del cliente y control de membresías.
-- Solo agrega tablas: no cambia ni borra nada de lo que ya existe.

-- Check-in semanal: el cliente cuenta cómo le fue en la semana para que la entrenadora ajuste su rutina con datos.
-- Uno por semana (week_start = lunes de esa semana, en hora del centro de México). El cliente puede corregirlo
-- mientras dure esa semana; después queda fijo. reviewed_at: cuándo lo vio la entrenadora (deja de salir en pendientes).
-- sleep y energy: 1 = muy mal … 5 = muy bien. pain_level: 0 = sin dolor, 1 = leve, 2 = moderado, 3 = fuerte.
-- El peso se guarda en centésimas exactas de kg (62.35 kg = 6235), igual que los pesos de las rutinas.
CREATE TABLE client_checkins (
  id            INTEGER PRIMARY KEY,
  client_id     INTEGER NOT NULL REFERENCES clients (id),
  week_start    TEXT    NOT NULL,
  sleep         INTEGER NOT NULL CHECK (sleep BETWEEN 1 AND 5),
  energy        INTEGER NOT NULL CHECK (energy BETWEEN 1 AND 5),
  pain_level    INTEGER NOT NULL CHECK (pain_level BETWEEN 0 AND 3),
  pain_notes    TEXT    CHECK (pain_notes IS NULL OR length(pain_notes) <= 500),
  weight_kg_x100 INTEGER CHECK (weight_kg_x100 IS NULL OR weight_kg_x100 BETWEEN 2000 AND 40000),
  comment       TEXT    CHECK (comment IS NULL OR length(comment) <= 1000),
  created_at    TEXT    NOT NULL,
  updated_at    TEXT    NOT NULL,
  reviewed_at   TEXT,
  UNIQUE (client_id, week_start)
);
CREATE INDEX ix_client_checkins_client ON client_checkins (client_id, week_start);

-- Membresías: la entrenadora registra a mano cada pago (no hay cobros en línea). La vigente de un cliente es la que
-- termina más tarde entre las no anuladas. Un registro hecho por error no se borra: se anula (cancelled_at) y se conserva.
-- amount_cents: monto opcional en centavos de peso mexicano.
CREATE TABLE client_memberships (
  id                 INTEGER PRIMARY KEY,
  client_id          INTEGER NOT NULL REFERENCES clients (id),
  plan               TEXT    CHECK (plan IS NULL OR length(plan) <= 100),
  paid_on            TEXT    NOT NULL,
  start_date         TEXT    NOT NULL,
  end_date           TEXT    NOT NULL,
  amount_cents       INTEGER CHECK (amount_cents IS NULL OR amount_cents BETWEEN 0 AND 100000000),
  notes              TEXT    CHECK (notes IS NULL OR length(notes) <= 500),
  created_by_user_id INTEGER NOT NULL REFERENCES users (id),
  created_at         TEXT    NOT NULL,
  cancelled_at       TEXT,
  CHECK (end_date >= start_date)
);
CREATE INDEX ix_client_memberships_client ON client_memberships (client_id, end_date);

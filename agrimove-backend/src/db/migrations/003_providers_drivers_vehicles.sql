-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 003: Logistics Providers, Drivers, Vehicles + Child Tables
-- Dependency order within this file:
--   logistics_providers → drivers → vehicles
--   provider_documents, vehicle_photos, vehicle_documents are child tables.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── logistics_providers ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS logistics_providers (
  id                    UUID                        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID                        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,

  provider_type         provider_type               NOT NULL,
  company_name          VARCHAR(150)                NOT NULL,
  owner_name            VARCHAR(100)                NOT NULL,
  registration_number   VARCHAR(50),
  gst_number            VARCHAR(20),
  pan_number            VARCHAR(12),

  -- Branding
  logo_url              TEXT,
  logo_public_id        TEXT,

  -- Contact
  contact_email         VARCHAR(255)                NOT NULL,
  contact_phone         VARCHAR(15)                 NOT NULL,

  -- Address (flattened)
  address_street        VARCHAR(200)                DEFAULT '',
  address_city          VARCHAR(100)                DEFAULT '',
  address_state         VARCHAR(100)                DEFAULT '',
  address_pin_code      CHAR(6),

  -- Operational zones — TEXT[] for array contains queries
  service_zones         TEXT[]                      NOT NULL DEFAULT '{}',

  -- Admin verification
  verification_status   provider_verification_status NOT NULL DEFAULT 'PENDING',
  verified_at           TIMESTAMPTZ,
  verified_by           UUID                        REFERENCES users(id) ON DELETE SET NULL,
  rejection_reason      VARCHAR(500)                DEFAULT '',

  -- Aggregated metrics (denormalized, updated by invoice/review services)
  rating_average        NUMERIC(3,2)                NOT NULL DEFAULT 0 CHECK (rating_average >= 0 AND rating_average <= 5),
  rating_count          INT                         NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  total_trips           INT                         NOT NULL DEFAULT 0 CHECK (total_trips >= 0),
  total_revenue         NUMERIC(15,2)               NOT NULL DEFAULT 0 CHECK (total_revenue >= 0),

  is_active             BOOLEAN                     NOT NULL DEFAULT FALSE,
  is_deleted            BOOLEAN                     NOT NULL DEFAULT FALSE,
  deleted_at            TIMESTAMPTZ,
  created_at            TIMESTAMPTZ                 NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ                 NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS lp_user_id_unique          ON logistics_providers (user_id);
CREATE INDEX IF NOT EXISTS lp_verification_status            ON logistics_providers (verification_status);
CREATE INDEX IF NOT EXISTS lp_is_active_verification         ON logistics_providers (is_active, verification_status);
CREATE INDEX IF NOT EXISTS lp_rating_average                 ON logistics_providers (rating_average DESC);
CREATE INDEX IF NOT EXISTS lp_is_deleted                     ON logistics_providers (is_deleted);
-- GIN index for array containment queries: service_zones @> ARRAY['Punjab']
CREATE INDEX IF NOT EXISTS lp_service_zones_gin              ON logistics_providers USING GIN (service_zones);

CREATE OR REPLACE TRIGGER lp_updated_at
  BEFORE UPDATE ON logistics_providers
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ── provider_documents ────────────────────────────────────────────────────────
-- Normalised from logistics_providers.documents[] embedded array.

CREATE TABLE IF NOT EXISTS provider_documents (
  id           UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id  UUID             NOT NULL REFERENCES logistics_providers(id) ON DELETE CASCADE,
  doc_type     provider_doc_type NOT NULL,
  url          TEXT             NOT NULL,
  public_id    TEXT             NOT NULL,
  uploaded_at  TIMESTAMPTZ      NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS provider_docs_provider_id ON provider_documents (provider_id);

-- ── drivers ───────────────────────────────────────────────────────────────────
-- Depends on: users, logistics_providers
-- currentLocation GeoJSON { type:'Point', coordinates:[lng,lat], updatedAt }
-- → current_location_lng, current_location_lat, current_location_updated_at

CREATE TABLE IF NOT EXISTS drivers (
  id                          UUID                      PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                     UUID                      NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider_id                 UUID                      NOT NULL REFERENCES logistics_providers(id) ON DELETE RESTRICT,

  employee_id                 VARCHAR(30),

  -- Professional credentials
  license_number              VARCHAR(20)               NOT NULL,
  license_type                license_type              NOT NULL,
  license_expiry              DATE                      NOT NULL,
  license_doc_url             TEXT,
  license_doc_public_id       TEXT,

  -- Current assignment
  assigned_vehicle_id         UUID,                     -- FK to vehicles added after vehicles table exists (below)
  -- Driver.currentShipmentId has ref:'Shipment' in Mongoose but no Shipment model exists.
  -- Stored as plain UUID with no FK constraint.
  current_shipment_id         UUID,

  -- Operational state
  availability                driver_availability       NOT NULL DEFAULT 'AVAILABLE',

  -- GPS location (GeoJSON currentLocation flattened)
  current_location_lng        DOUBLE PRECISION,
  current_location_lat        DOUBLE PRECISION,
  current_location_updated_at TIMESTAMPTZ,

  -- Verification
  verification_status         driver_verification_status NOT NULL DEFAULT 'PENDING',

  -- Performance metrics
  total_trips                 INT                       NOT NULL DEFAULT 0 CHECK (total_trips >= 0),
  rating_average              NUMERIC(3,2)              NOT NULL DEFAULT 0 CHECK (rating_average >= 0 AND rating_average <= 5),
  rating_count                INT                       NOT NULL DEFAULT 0 CHECK (rating_count >= 0),

  is_active                   BOOLEAN                   NOT NULL DEFAULT TRUE,
  is_deleted                  BOOLEAN                   NOT NULL DEFAULT FALSE,
  deleted_at                  TIMESTAMPTZ,
  created_at                  TIMESTAMPTZ               NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ               NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS drivers_user_id_unique    ON drivers (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS drivers_license_unique    ON drivers (license_number) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS drivers_provider_availability    ON drivers (provider_id, availability);
CREATE INDEX IF NOT EXISTS drivers_availability             ON drivers (availability);
CREATE INDEX IF NOT EXISTS drivers_license_expiry           ON drivers (license_expiry);
CREATE INDEX IF NOT EXISTS drivers_is_deleted               ON drivers (is_deleted);
CREATE INDEX IF NOT EXISTS drivers_location_coords          ON drivers (current_location_lng, current_location_lat)
  WHERE current_location_lng IS NOT NULL AND current_location_lat IS NOT NULL;

CREATE OR REPLACE TRIGGER drivers_updated_at
  BEFORE UPDATE ON drivers
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ── vehicles ──────────────────────────────────────────────────────────────────
-- Depends on: logistics_providers, drivers (assigned_driver_id)
-- Vehicle has no currentLocation in the actual model (it's on Driver).
-- The matching engine reads driver.currentLocation, not vehicle.currentLocation.

CREATE TABLE IF NOT EXISTS vehicles (
  id                      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id             UUID            NOT NULL REFERENCES logistics_providers(id) ON DELETE RESTRICT,

  vehicle_type            vehicle_type    NOT NULL,
  make                    VARCHAR(50)     NOT NULL,
  model_name              VARCHAR(50)     NOT NULL,
  year                    SMALLINT        NOT NULL CHECK (year >= 1990),
  registration_number     VARCHAR(20)     NOT NULL,

  -- Capacity
  capacity_weight_tons    NUMERIC(5,2)    NOT NULL CHECK (capacity_weight_tons >= 0.5 AND capacity_weight_tons <= 40),
  capacity_volume_cubic_ft NUMERIC(7,2)  CHECK (capacity_volume_cubic_ft >= 0),

  status                  vehicle_status  NOT NULL DEFAULT 'AVAILABLE',
  assigned_driver_id      UUID            REFERENCES drivers(id) ON DELETE SET NULL,

  is_deleted              BOOLEAN         NOT NULL DEFAULT FALSE,
  deleted_at              TIMESTAMPTZ,
  created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS vehicles_reg_unique     ON vehicles (registration_number) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS vehicles_provider_status       ON vehicles (provider_id, status);
CREATE INDEX IF NOT EXISTS vehicles_status                ON vehicles (status);
CREATE INDEX IF NOT EXISTS vehicles_is_deleted            ON vehicles (is_deleted);

CREATE OR REPLACE TRIGGER vehicles_updated_at
  BEFORE UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ── Add drivers.assigned_vehicle_id FK now that vehicles table exists ──────────
DO $$ BEGIN
  ALTER TABLE drivers
    ADD CONSTRAINT fk_drivers_assigned_vehicle
    FOREIGN KEY (assigned_vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── vehicle_photos ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS vehicle_photos (
  id          UUID  PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id  UUID  NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  url         TEXT  NOT NULL,
  public_id   TEXT  NOT NULL
);

CREATE INDEX IF NOT EXISTS vehicle_photos_vehicle_id ON vehicle_photos (vehicle_id);

-- ── vehicle_documents ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS vehicle_documents (
  id           UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id   UUID             NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  doc_type     vehicle_doc_type NOT NULL,
  url          TEXT             NOT NULL,
  public_id    TEXT             NOT NULL,
  expiry_date  DATE,
  uploaded_at  TIMESTAMPTZ      NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS vehicle_docs_vehicle_id ON vehicle_documents (vehicle_id);

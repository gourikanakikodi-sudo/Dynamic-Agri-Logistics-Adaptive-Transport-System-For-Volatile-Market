-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 001: PostgreSQL Enum Types
-- All 22 enum types required by the AgriMove schema.
-- Using IF NOT EXISTS so the migration is idempotent on partial re-runs.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Extensions ────────────────────────────────────────────────────────────────
-- uuid-ossp: gen_random_uuid() for UUID primary keys
-- cube + earthdistance: Haversine distance queries (earth_distance function)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "cube";
CREATE EXTENSION IF NOT EXISTS "earthdistance";

-- ── User enums ─────────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM (
    'SUPER_ADMIN', 'ADMIN', 'FARMER', 'BUYER', 'LOGISTICS_PROVIDER', 'DRIVER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE user_status AS ENUM (
    'ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE fcm_platform AS ENUM ('ANDROID', 'IOS', 'WEB');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Logistics Provider enums ───────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE provider_type AS ENUM (
    'LOGISTICS_COMPANY', 'FLEET_OPERATOR', 'INDIVIDUAL_OWNER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE provider_verification_status AS ENUM (
    'PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE provider_doc_type AS ENUM (
    'REGISTRATION_CERT', 'GST_CERT', 'PAN_CARD', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Driver enums ──────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE license_type AS ENUM ('LMV', 'HMV', 'HTV', 'LMV_HMV');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE driver_availability AS ENUM (
    'AVAILABLE', 'ON_TRIP', 'OFF_DUTY', 'ON_LEAVE'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE driver_verification_status AS ENUM (
    'PENDING', 'VERIFIED', 'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Vehicle enums ─────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE vehicle_type AS ENUM (
    'TRUCK', 'MINI_TRUCK', 'PICKUP_VAN', 'TEMPO',
    'CONTAINER_TRUCK', 'REFRIGERATED_TRUCK'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE vehicle_status AS ENUM (
    'AVAILABLE', 'ASSIGNED', 'IN_SERVICE', 'MAINTENANCE', 'INACTIVE'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE vehicle_doc_type AS ENUM (
    'INSURANCE', 'FITNESS_CERT', 'PERMIT', 'PUC', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Crop enums ────────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE crop_category AS ENUM (
    'GRAIN', 'VEGETABLE', 'FRUIT', 'DAIRY', 'SPICE',
    'OILSEED', 'PULSE', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE perishability_level AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Transport Request enums ───────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE transport_unit AS ENUM ('TONNE', 'KG', 'QUINTAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE request_status AS ENUM (
    'DRAFT', 'OPEN', 'MATCHED', 'BOOKED',
    'IN_TRANSIT', 'DELIVERED', 'CANCELLED', 'EXPIRED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Booking enums ─────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE matching_mode AS ENUM (
    'MULTIFACTOR', 'NEAREST', 'CHEAPEST', 'MANUAL'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE booking_status AS ENUM (
    'PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Trip enums ────────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE trip_status AS ENUM (
    'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'DELIVERED', 'CANCELLED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Quotation enums ───────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE quotation_status AS ENUM (
    'PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Tracking enums ────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE tracking_event_type AS ENUM (
    'EN_ROUTE', 'PICKED_UP', 'IN_TRANSIT',
    'NEAR_DEST', 'DELIVERED', 'EXCEPTION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Invoice enums ─────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE invoice_status AS ENUM (
    'DRAFT', 'ISSUED', 'PAID', 'OVERDUE', 'CANCELLED', 'DISPUTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Review enums ──────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE review_target_type AS ENUM ('LOGISTICS_PROVIDER', 'DRIVER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

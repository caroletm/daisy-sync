-- Daisy Sync schema (Subject A) — runnable on an empty PostgreSQL / Supabase database.
-- This database is the source of truth for seat availability.

-- Enum types
create type course_type    as enum ('pottery', 'cooking', 'scrapbooking');
create type slot_status    as enum ('open', 'cancelled');
create type booking_source as enum ('daisy', 'artisia');
create type booking_status as enum ('confirmed', 'cancelled', 'overbooked');

create table public.customers (
  id    uuid primary key default gen_random_uuid(),
  name  text not null,
  email text not null
);

create table public.courses (
  id               uuid primary key default gen_random_uuid(),
  type             course_type not null,
  title            text not null,
  duration_minutes bigint not null check (duration_minutes > 0)
);

-- A slot = one occurrence of a course (e.g. Saturday Jan 16, 2pm), with its total capacity.
create table public.slots (
  id        uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id),
  starts_at timestamptz not null,
  capacity  bigint not null check (capacity >= 0),
  status    slot_status not null default 'open'
);

-- All bookings, whatever their source (Daisy or partner).
-- partner_booking_id is unique: an Artisia booking can only be recorded once.
create table public.bookings (
  id                 uuid primary key default gen_random_uuid(),
  slot_id            uuid not null references public.slots(id),
  customer_id        uuid references public.customers(id),
  source             booking_source not null,
  partner_booking_id text unique,
  seats              bigint not null check (seats > 0),
  status             booking_status not null default 'confirmed',
  created_at         timestamptz not null default now()
);

-- Speeds up counting booked seats: SUM(seats) of a slot's bookings that are not cancelled.
create index bookings_slot_active_idx
  on public.bookings (slot_id)
  where status != 'cancelled';

-- Link between a Daisy slot and its session on a partner platform.
-- last_pushed_capacity: last capacity successfully pushed, used for reconciliation.
create table public.partner_sessions (
  id                   uuid primary key default gen_random_uuid(),
  slot_id              uuid not null references public.slots(id),
  partner              text not null,
  session_id           text not null,
  external_ref         text not null,
  last_pushed_capacity bigint,
  last_synced_at       timestamptz,
  constraint partner_sessions_partner_session_id_key unique (partner, session_id),
  constraint partner_sessions_partner_slot_key       unique (partner, slot_id)
);

-- Log of received webhooks: the event_id primary key makes processing idempotent.
create table public.webhook_events (
  event_id     text primary key,
  type         text not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz
);

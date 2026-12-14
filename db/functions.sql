-- Atomic booking: locks the slot row so concurrent bookings are processed one at a time
create or replace function book_seats(p_slot_id uuid, p_seats int)
returns bookings
language plpgsql
as $$
declare
  v_capacity int;
  v_status   slot_status;
  v_booked   int;
  v_booking  bookings;
begin
  -- 1. Read the capacity and status AND lock the slot row until the end of the transaction
  select capacity, status into v_capacity, v_status
  from slots
  where id = p_slot_id
  for update;

  if not found then
    raise exception 'slot_not_found';
  end if;

  -- A cancelled slot cannot be booked, even if seats are left
  if v_status = 'cancelled' then
    raise exception 'slot_cancelled';
  end if;

  -- 2. Sum the seats already sold (0 if none). Overbooked ones count too: these people are coming
  select coalesce(sum(seats), 0) into v_booked
  from bookings
  where slot_id = p_slot_id and status != 'cancelled';

  -- 3. Refuse if not enough seats left
  if v_booked + p_seats > v_capacity then
    raise exception 'not_enough_seats';
  end if;

  -- 4. Create the booking and return it
  insert into bookings (slot_id, seats, source)
  values (p_slot_id, p_seats, 'daisy')
  returning * into v_booking;

  return v_booking;
end;
$$;

-- Only the server (secret key) may call this function, not the public API
revoke execute on function book_seats(uuid, int) from public, anon, authenticated;

-- Records a booking already sold by Artisia: never refused, flagged 'overbooked' if full
create or replace function book_partner_seats(
  p_session_id text,
  p_partner_booking_id text,
  p_seats int
)
returns bookings
language plpgsql
as $$
declare
  v_slot_id  uuid;
  v_capacity int;
  v_booked   int;
  v_status   booking_status := 'confirmed';
  v_booking  bookings;
begin
  -- 1. Translate the Artisia session into our slot

  select slot_id into v_slot_id
  from partner_sessions
  where partner = 'artisia' and session_id = p_session_id;

  if not found then
    raise exception 'session_not_found';
  end if;

  -- 2. Lock the slot and read its capacity
  select capacity into v_capacity
  from slots
  where id = v_slot_id
  for update;

  if not found then
    raise exception 'slot_not_found';
  end if;

  -- 3. Already recorded? Return the existing booking
  select * into v_booking
  from bookings
  where partner_booking_id = p_partner_booking_id;

  if found then
    return v_booking;
  end if;

  -- 4. Count the seats already sold, overbooked ones included
  select coalesce(sum(seats), 0) into v_booked
  from bookings
  where slot_id = v_slot_id and status != 'cancelled';

  -- 5. Not enough seats: flag it instead of refusing
  if v_booked + p_seats > v_capacity then
    v_status := 'overbooked';
  end if;

  -- 6. Create the booking and return it
  insert into bookings (slot_id, seats, source, partner_booking_id, status)
  values (v_slot_id, p_seats, 'artisia', p_partner_booking_id, v_status)
  returning * into v_booking;

  return v_booking;
end;
$$;

-- Supabase exposes every function through its public API: remove that access,
-- so only the server (secret key) can record Artisia bookings
revoke execute on function book_partner_seats(text, text, int) from public, anon, authenticated;

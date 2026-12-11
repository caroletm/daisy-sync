-- Atomic booking: locks the slot row so concurrent bookings are processed one at a time
create or replace function book_seats(p_slot_id uuid, p_seats int)
returns bookings
language plpgsql
as $$
declare
  v_capacity int;
  v_booked   int;
  v_booking  bookings;
begin
  -- 1. Read the capacity AND lock the slot row until the end of the transaction
  select capacity into v_capacity
  from slots
  where id = p_slot_id
  for update;

  if not found then
    raise exception 'slot_not_found';
  end if;

  -- 2. Sum the seats of confirmed bookings (0 if none)
  select coalesce(sum(seats), 0) into v_booked
  from bookings
  where slot_id = p_slot_id and status = 'confirmed';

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
import { supabase } from "./supabase";

export async function bookSeats(slotId: string, seats: number) {
  // 1. Read the slot capacity
  const { data: slot, error: slotError } = await supabase
    .from("slots")
    .select("capacity")
    .eq("id", slotId)
    .single();
  if (slotError || !slot) throw new Error("slot_not_found");

  // 2. Sum the seats of confirmed bookings for this slot
  const { data: bookings, error: bookingsError } = await supabase
    .from("bookings")
    .select("seats")
    .eq("slot_id", slotId)
    .eq("status", "confirmed");
  if (bookingsError) throw new Error(bookingsError.message);

let booked = 0;
for (const b of bookings) {
  booked = booked + b.seats;
}
  // 3. Refuse if not enough seats left
  if (booked + seats > slot.capacity) throw new Error("not_enough_seats");

  // 4. Create the booking
  const { data: booking, error: insertError } = await supabase
    .from("bookings")
    .insert({ slot_id: slotId, seats: seats, source: "daisy" })
    .select()
    .single();
  if (insertError) throw new Error(insertError.message);

  return booking;
}
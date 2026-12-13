import { supabase } from "./supabase";

// Tells Artisia how many seats it can sell for this slot
export async function pushCapacity(slotId: string) {
  // 1. Find the name of this slot at Artisia
  const { data: session, error: sessionError } = await supabase
    .from("partner_sessions")
    .select("id, session_id")
    .eq("partner", "artisia")
    .eq("slot_id", slotId)
    .maybeSingle();

  if (sessionError) throw new Error(sessionError.message);
  if (!session) return; // Not sold on Artisia: nobody to tell

    // 2. Read the total number of seats of this slot
  const { data: slot, error: slotError } = await supabase
    .from("slots")
    .select("capacity")
    .eq("id", slotId)
    .single();

  if (slotError) throw new Error(slotError.message);

  // Read the bookings sold by Daisy
  const { data: bookings, error: bookingsError } = await supabase
    .from("bookings")
    .select("seats")
    .eq("slot_id", slotId)
    .eq("source", "daisy")
    .eq("status", "confirmed");

  if (bookingsError) throw new Error(bookingsError.message);

  // Add up the seats sold by Daisy
  let soldByDaisy = 0;
  for (const booking of bookings) {
    soldByDaisy += booking.seats;
  }
  const capacity = slot.capacity - soldByDaisy;

  // 3. Send this number to Artisia
  const url = `${process.env.ARTISIA_API_URL}/sessions/${session.session_id}`;

  const response = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ capacity }),
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) throw new Error(`Artisia answered ${response.status}`);

    // 4. Artisia said yes: write down what we sent, and when
  const { error: updateError } = await supabase
    .from("partner_sessions")
    .update({
      last_pushed_capacity: capacity,
      last_synced_at: new Date().toISOString(),
    })
    .eq("id", session.id);

  if (updateError) throw new Error(updateError.message);

}
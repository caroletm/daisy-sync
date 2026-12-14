import { supabase } from "./supabase";

// How many seats Artisia can sell: total seats minus the seats sold by Daisy
export async function getArtisiaCapacity(slotId: string) {
  // 1. Read the total number of seats of this slot
  const { data: slot, error: slotError } = await supabase
    .from("slots")
    .select("capacity")
    .eq("id", slotId)
    .single();

  if (slotError) throw new Error(slotError.message);

  // 2. Read the bookings sold by Daisy
  const { data: bookings, error: bookingsError } = await supabase
    .from("bookings")
    .select("seats")
    .eq("slot_id", slotId)
    .eq("source", "daisy")
    .eq("status", "confirmed");

  if (bookingsError) throw new Error(bookingsError.message);

  // 3. Add up the seats sold by Daisy
  let soldByDaisy = 0;
  for (const booking of bookings) {
    soldByDaisy += booking.seats;
  }

  // Never below 0: Daisy may have sold more than the new capacity
  return Math.max(0, slot.capacity - soldByDaisy);
}

// Sends one PATCH to Artisia
function sendCapacity(sessionId: string, capacity: number) {
  return fetch(`${process.env.ARTISIA_API_URL}/sessions/${sessionId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ capacity }),
    signal: AbortSignal.timeout(8000),
  });
}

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

  // 2. Compute the number of seats Artisia can sell
  let capacity = await getArtisiaCapacity(slotId);

  // 3. Send this number to Artisia
  let response = await sendCapacity(session.session_id, capacity);

  // Artisia already sold more than that: send what it has sold, so it stops selling
  if (response.status === 409) {
    const { booked } = await response.json();
    capacity = booked;
    response = await sendCapacity(session.session_id, capacity);
  }

  if (!response.ok) throw new Error(`Artisia answered ${response.status}`);

  // 4. Artisia said yes: write down the number it accepted, and when
  const { error: updateError } = await supabase
    .from("partner_sessions")
    .update({
      last_pushed_capacity: capacity,
      last_synced_at: new Date().toISOString(),
    })
    .eq("id", session.id);

  if (updateError) throw new Error(updateError.message);

}

// Finds the slots where Artisia has the wrong number of seats, and sends the right one
export async function syncCapacities() {
  // 1. Read all the slots sold on Artisia
  const { data: sessions, error } = await supabase
    .from("partner_sessions")
    .select("slot_id, last_pushed_capacity")
    .eq("partner", "artisia");

  if (error) throw new Error(error.message);

  let repaired = 0;
  let failed = 0;

  // 2. Check them one by one
  for (const session of sessions) {
    try {
      const capacity = await getArtisiaCapacity(session.slot_id);

      // Artisia already has the right number: nothing to do
      if (capacity === session.last_pushed_capacity) continue;

      await pushCapacity(session.slot_id);
      repaired++;
    } catch (e) {
      // One slot failed: keep going with the others
      console.error("Sync failed for slot", session.slot_id, e);
      failed++;
    }
  }

  return { checked: sessions.length, repaired, failed };
}

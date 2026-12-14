import { getArtisiaCapacity } from "./artisia";
import { supabase } from "./supabase";

// Lists the problems the artisan should know about
export async function getAlerts() {
  // 1. Read the open slots, with their bookings and their Artisia session
  const { data: slots, error } = await supabase
    .from("slots")
    .select("id, starts_at, capacity, bookings(seats, status), partner_sessions(last_pushed_capacity)")
    .eq("status", "open");

  if (error) throw new Error(error.message);

  const alerts = [];

  for (const slot of slots) {
    // 2. Too many people for this slot?
    let sold = 0;
    for (const booking of slot.bookings) {
      if (booking.status !== "cancelled") sold += booking.seats;
    }
    if (sold > slot.capacity) {
      alerts.push({
        slotId: slot.id,
        startsAt: slot.starts_at,
        message: `Surréservation : ${sold} places vendues pour ${slot.capacity} places.`,
      });
    }

    // 3. Does Artisia have the right number?
    for (const session of slot.partner_sessions) {
      const expected = await getArtisiaCapacity(slot.id);
      if (session.last_pushed_capacity !== expected) {
        alerts.push({
          slotId: slot.id,
          startsAt: slot.starts_at,
          message: `Artisia n'est pas à jour. Dernier envoi : ${session.last_pushed_capacity ?? "aucun"}. Nombre actuel : ${expected}.`,
        });
      }
    }
  }

  return alerts;
}

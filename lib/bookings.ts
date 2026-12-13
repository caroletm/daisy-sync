import { supabase } from "./supabase";

export async function bookSeats(slotId: string, seats: number) {
  // The check and the insert happen inside the database (see db/functions.sql)
  const { data, error } = await supabase.rpc("book_seats", {
    p_slot_id: slotId,
    p_seats: seats,
  });

  if (error) throw new Error(error.message);
  return data;
}

export async function bookPartnerSeats(sessionId: string, partnerBookingId: string, seats: number) {
  const { data, error } = await supabase.rpc("book_partner_seats", {
    p_session_id: sessionId,
    p_partner_booking_id: partnerBookingId,
    p_seats: seats,
  });

  if (error) throw new Error(error.message);
  return data;
}

export async function cancelPartnerBooking(partnerBookingId: string) {
  const { data, error } = await supabase
    .from("bookings")
    .update({ status: "cancelled" })
    .eq("partner_booking_id", partnerBookingId)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}
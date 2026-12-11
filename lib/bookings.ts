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
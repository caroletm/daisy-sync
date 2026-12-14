import { supabase } from "./supabase";

// Changes the total number of seats of a slot.
// Going below the seats already sold is allowed: the artisan knows their workshop.
export async function updateCapacity(slotId: string, capacity: number) {
  const { data, error } = await supabase
    .from("slots")
    .update({ capacity })
    .eq("id", slotId)
    .select()
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("slot_not_found");
  return data;
}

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

type SlotRow = {
  id: string;
  starts_at: string;
  capacity: number;
  status: "open" | "cancelled";
  courses: { title: string };
  bookings: { seats: number; source: "daisy" | "artisia"; status: string }[];
};

// Reads all the slots with their course title and the seats sold on each side
export async function getSlotsWithSales() {
  const { data, error } = await supabase
    .from("slots")
    .select("id, starts_at, capacity, status, courses(title), bookings(seats, source, status)")
    .order("starts_at")
    .overrideTypes<SlotRow[], { merge: false }>();

  if (error) throw new Error(error.message);

  return data.map((slot) => {
    const sold = { daisy: 0, artisia: 0 };
    for (const booking of slot.bookings) {
      if (booking.status !== "cancelled") sold[booking.source] += booking.seats;
    }

    return {
      id: slot.id,
      title: slot.courses.title,
      startsAt: slot.starts_at,
      capacity: slot.capacity,
      status: slot.status,
      soldByDaisy: sold.daisy,
      soldByArtisia: sold.artisia,
      // Never below 0, even if the slot is overbooked
      seatsLeft: Math.max(0, slot.capacity - sold.daisy - sold.artisia),
    };
  });
}

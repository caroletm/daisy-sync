import { pushCapacity } from "@/lib/artisia";
import { bookSeats } from "@/lib/bookings";
import { after } from "next/server";

export async function POST(request: Request) {
  // 1. Read the JSON body sent by the client
  const body = await request.json();
  const slotId = body.slotId;
  const seats = body.seats;

  // 2. Basic validation
  if (!slotId || !seats || seats <= 0) {
    return Response.json({ error: "slotId and seats > 0 are required" }, { status: 400 });
  }

  // 3. Call the business logic and map errors to HTTP status codes
  try {
    const booking = await bookSeats(slotId, seats);

    // Tell Artisia after the customer has received their answer
    after(async () => {
      try {
        await pushCapacity(slotId);
      } catch (e) {
        // The booking is kept, even if Artisia is down
        console.error("Capacity push failed:", e);
      }
    });
    return Response.json(booking, { status: 201 });
  } catch (e) {
    const message = (e as Error).message;
    if (message === "not_enough_seats" || message === "slot_cancelled") {
      return Response.json({ error: message }, { status: 409 });
    }
    if (message === "slot_not_found") {
      return Response.json({ error: message }, { status: 404 });
    }
    console.error("Unexpected booking error:", e);
    return Response.json({ error: "internal_error" }, { status: 500 });
  }

}
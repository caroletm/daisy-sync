import { after } from "next/server";
import { pushCapacity } from "@/lib/artisia";
import { updateCapacity } from "@/lib/slots";

export async function PATCH(request: Request, context: RouteContext<"/api/slots/[slotId]">) {
  const { slotId } = await context.params;
  const { capacity } = await request.json();

  if (!Number.isInteger(capacity) || capacity < 0) {
    return Response.json({ error: "capacity must be a whole number, 0 or more" }, { status: 400 });
  }

  try {
    const slot = await updateCapacity(slotId, capacity);

    // Tell Artisia after the artisan has received their answer
    after(async () => {
      try {
        await pushCapacity(slotId);
      } catch (e) {
        // The new capacity is kept: the sync will try again
        console.error("Capacity push failed:", e);
      }
    });
    return Response.json(slot, { status: 200 });
  } catch (e) {
    if ((e as Error).message === "slot_not_found") {
      return Response.json({ error: "slot_not_found" }, { status: 404 });
    }
    console.error("Capacity update error:", e);
    return Response.json({ error: "internal_error" }, { status: 500 });
  }
}

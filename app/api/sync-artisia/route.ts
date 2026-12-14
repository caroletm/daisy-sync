import { syncCapacities } from "@/lib/artisia";

// Repairs the gaps with Artisia, for example after an outage.
// Vercel calls this route every 15 minutes: the schedule is in vercel.json (JSON files cannot have comments).
// It can also be called by hand.
export async function POST() {
  try {
    const result = await syncCapacities();
    return Response.json(result, { status: 200 });
  } catch (e) {
    console.error("Sync error:", e);
    return Response.json({ error: "internal_error" }, { status: 500 });
  }
}

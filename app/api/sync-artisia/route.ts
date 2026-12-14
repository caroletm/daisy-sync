import { syncCapacities } from "@/lib/artisia";

// Called by Vercel every 15 minutes (or by hand) to repair the gaps with Artisia
export async function POST() {
  try {
    const result = await syncCapacities();
    return Response.json(result, { status: 200 });
  } catch (e) {
    console.error("Sync error:", e);
    return Response.json({ error: "internal_error" }, { status: 500 });
  }
}

import { getAlerts } from "@/lib/alerts";

// What the artisan should see: overbooked slots, and slots not up to date on Artisia
export async function GET() {
  try {
    const alerts = await getAlerts();
    return Response.json(alerts, { status: 200 });
  } catch (e) {
    console.error("Alerts error:", e);
    return Response.json({ error: "internal_error" }, { status: 500 });
  }
}

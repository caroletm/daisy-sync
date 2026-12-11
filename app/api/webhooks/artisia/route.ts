import { supabase } from "@/lib/supabase";

export async function POST(request: Request) {
  // 1. Read the JSON body sent by Artisia
  const body = await request.json();
  console.log("Received webhook:", body);
  // Try to record the event. If it's already there, it's a duplicate.
const { error } = await supabase
  .from("webhook_events")
  .insert({ event_id: body.event_id, type: body.type });

if (error?.code === "23505") {
  // Already received: answer 200 so Artisia stops resending it
  return Response.json({ received: true, duplicate: true }, { status: 200 });
}

if (error) {
  // Real database problem: answer 500 so Artisia retries later
  console.error("Webhook insert error:", error);
  return Response.json({ error: "internal_error" }, { status: 500 });
}
  // New event: recorded
  return Response.json({ received: true }, { status: 200 });
}
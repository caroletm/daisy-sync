import { supabase } from "@/lib/supabase";

// Fake Artisia API, for the demo only. It copies PATCH /sessions/{session_id}
// with its real problems: ~4% of 500 errors and ~10% of slow answers (3 to 6 s).

export async function PATCH(request: Request, context: RouteContext<"/api/mock-artisia/sessions/[sessionId]">) {
  const { sessionId } = await context.params;
  const { capacity } = await request.json();

  // 1. Sometimes Artisia crashes, with an empty answer
  if (Math.random() < 0.04) {
    return new Response(null, { status: 500 });
  }

  // 2. Sometimes Artisia is slow
  if (Math.random() < 0.1) {
    const delay = 3000 + Math.random() * 3000;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  // 3. Find the session. The mock has no database of its own, so it reads ours.
  const { data: session, error } = await supabase
    .from("partner_sessions")
    .select("slot_id")
    .eq("partner", "artisia")
    .eq("session_id", sessionId)
    .maybeSingle();

  if (error) return new Response(null, { status: 500 });
  if (!session) return Response.json({ error: "session_not_found" }, { status: 404 });

  // 4. Count the seats sold by Artisia (overbooked ones were sold there too)
  const { data: bookings, error: bookingsError } = await supabase
    .from("bookings")
    .select("seats")
    .eq("slot_id", session.slot_id)
    .eq("source", "artisia")
    .in("status", ["confirmed", "overbooked"]);

  if (bookingsError) return new Response(null, { status: 500 });

  const booked = bookings.reduce((total, booking) => total + booking.seats, 0);

  // 5. Artisia refuses a capacity lower than what it has already sold
  if (capacity < booked) {
    return Response.json({ error: "capacity_below_booked", booked }, { status: 409 });
  }

  return Response.json({ session_id: sessionId, capacity, booked, status: "published" });
}

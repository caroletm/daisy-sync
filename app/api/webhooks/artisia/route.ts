import { supabase } from "@/lib/supabase";
import { bookPartnerSeats, cancelPartnerBooking } from "@/lib/bookings";

export async function POST(request: Request) {
  // 1. Read the message sent by Artisia
  const body = await request.json();
  console.log("Received webhook:", body);

  // 2. Save the message in webhook_events.
  // event_id is unique, so saving the same message twice gives error 23505.
  const { error } = await supabase
    .from("webhook_events")
    .insert({ event_id: body.event_id, type: body.type });

  // Any other error is a real problem: answer 500, Artisia will send it again later
  if (error && error.code !== "23505") {
    console.error("Webhook insert error:", error);
    return Response.json({ error: "internal_error" }, { status: 500 });
  }

  // 3. We already have this message. Did we finish processing it last time?
  // processed_at has a date = yes. processed_at is null = no, it crashed before the end.
  if (error?.code === "23505") {
    const { data: event, error: readError } = await supabase
      .from("webhook_events")
      .select("processed_at")
      .eq("event_id", body.event_id)
      .single();

    if (readError) {
      console.error("Webhook read error:", readError);
      return Response.json({ error: "internal_error" }, { status: 500 });
    }

    if (event.processed_at) {
      return Response.json({ received: true, duplicate: true }, { status: 200 });
    }
  }

  // 4. Process the message
  try {
    if (body.type === "booking.created") {
      const { session_id, booking_id, seats } = body.data;
      const booking = await bookPartnerSeats(session_id, booking_id, seats);

      if (booking.status === "overbooked") {
        console.warn("Booking overbooked:", booking);
      }
    }

     if (body.type === "booking.cancelled") {
      await cancelPartnerBooking(body.data.booking_id);
    }

    // 5. Everything worked: save the date, so this message is ignored next time
    const { error: updateError } = await supabase
      .from("webhook_events")
      .update({ processed_at: new Date().toISOString() })
      .eq("event_id", body.event_id);

    if (updateError) throw new Error(updateError.message);
  } catch (e) {
    console.error("Webhook processing error:", e);
    return Response.json({ error: "internal_error" }, { status: 500 });
  }

  return Response.json({ received: true }, { status: 200 });
}

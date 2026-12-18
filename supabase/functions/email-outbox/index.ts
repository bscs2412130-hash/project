import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import QRCode from "npm:qrcode@1.5.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

type Ticket = {
  ticket_code: string;
  qr_token: string;
  seat_number: number | null;
  status: string;
};

type Booking = {
  booking_code: string;
  quantity: number;
  total_amount: number;
  student_id: string;
  events: { name: string; venue: string; starts_at: string; ends_at: string } | null;
  tickets: Ticket[];
};

type RefundRow = {
  amount: number;
  status: string;
  refund_method: string | null;
  refund_account_last4: string | null;
};

type OutboxRow = {
  id: string;
  to_email: string;
  subject: string;
  status: string;
  attempts: number;
};

function respond(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatPakistanDate(value: string): string {
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Asia/Karachi",
  }).format(new Date(value));
}

function dataUrlBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}

async function markAttempt(
  admin: ReturnType<typeof createClient>,
  row: OutboxRow,
  errorMessage: string,
): Promise<void> {
  await admin
    .from("email_outbox")
    .update({
      attempts: row.attempts + 1,
      last_error: errorMessage,
    })
    .eq("id", row.id);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "method_not_allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL");
    const authorization = request.headers.get("Authorization");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) return respond({ error: "service_unavailable" }, 503);
    if (!authorization) return respond({ error: "not_authenticated" }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: userResult, error: userError } = await userClient.auth.getUser();
    if (userError || !userResult.user) return respond({ error: "not_authenticated" }, 401);

    let body: { booking_id?: unknown; email_type?: unknown } = {};
    try {
      body = await request.json() as { booking_id?: unknown; email_type?: unknown };
    } catch {
      return respond({ error: "invalid_request" }, 400);
    }

    const bookingId = typeof body.booking_id === "string" ? body.booking_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(bookingId)) return respond({ error: "invalid_request" }, 400);
    const emailType = body.email_type === "cancellation" ? "cancellation" : "ticket";

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    const { data: outbox, error: outboxError } = await admin
      .from("email_outbox")
      .select("id, to_email, subject, status, attempts")
      .eq("booking_id", bookingId)
      .eq("student_id", userResult.user.id)
      .eq("email_type", emailType)
      .maybeSingle() as { data: OutboxRow | null; error: unknown };

    if (outboxError) return respond({ error: "service_unavailable" }, 503);
    if (!outbox) return respond({ error: "email_not_found" }, 404);

    if (emailType === "cancellation") {
      return await sendCancellationEmail(admin, userClient, bookingId, userResult.user.id, outbox, {
        resendKey,
        fromEmail,
      });
    }
    if (outbox.status === "sent") return respond({ sent: true, already_sent: true });

    const { data: bookingData, error: bookingError } = await admin
      .from("bookings")
      .select("booking_code, quantity, total_amount, student_id, events(name, venue, starts_at, ends_at), tickets(ticket_code, qr_token, seat_number, status)")
      .eq("id", bookingId)
      .eq("student_id", userResult.user.id)
      .maybeSingle();

    if (bookingError || !bookingData) return respond({ error: "ticket_not_found" }, 404);
    const booking = bookingData as unknown as Booking;
    const tickets = (booking.tickets ?? []).filter((ticket) => ticket.status === "valid" || ticket.status === "used");
    if (!booking.events || tickets.length === 0) return respond({ error: "ticket_not_found" }, 404);

    if (!resendKey || !fromEmail) {
      await markAttempt(admin, outbox, "Email provider is not configured");
      return respond({ error: "email_queued" }, 503);
    }

    const attachments: { filename: string; content: string; content_id: string; content_type: string }[] = [];
    const ticketCards: string[] = [];

    for (const ticket of tickets) {
      const qrDataUrl = await QRCode.toDataURL(`unipass://ticket/${ticket.qr_token}`, {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 280,
      });
      const contentId = `qr-${ticket.ticket_code.toLowerCase()}`;
      attachments.push({
        filename: `${ticket.ticket_code}.png`,
        content: dataUrlBase64(qrDataUrl),
        content_id: contentId,
        content_type: "image/png",
      });
      ticketCards.push(`
        <div style="display:inline-block;vertical-align:top;width:240px;margin:8px;padding:16px;border:1px solid #dbe5e7;border-radius:16px;text-align:center;background:#ffffff">
          <img src="cid:${contentId}" width="220" height="220" alt="QR code for ${escapeHtml(ticket.ticket_code)}" style="display:block;margin:0 auto 12px" />
          <strong style="font-family:Arial,sans-serif;color:#0f2942">${escapeHtml(ticket.ticket_code)}</strong>
          <p style="font:12px Arial,sans-serif;color:#64748b;margin:6px 0 0">Seat ${escapeHtml(ticket.seat_number ?? "Unassigned")}</p>
        </div>`);
    }

    const event = booking.events;
    const eventName = escapeHtml(event.name);
    const eventDate = escapeHtml(formatPakistanDate(event.starts_at));
    const venue = escapeHtml(event.venue);
    const html = `
      <div style="margin:0;background:#f5f8f8;padding:32px 16px">
        <div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #dbe5e7">
          <div style="background:#0f2942;padding:28px 32px;color:#ffffff">
            <div style="font:700 12px Arial,sans-serif;letter-spacing:2px;color:#70e2d3">UNIPASS DIGITAL TICKET</div>
            <h1 style="font:700 28px Arial,sans-serif;margin:10px 0 0">${eventName}</h1>
          </div>
          <div style="padding:28px 32px;font-family:Arial,sans-serif;color:#23384a">
            <p style="font-size:16px;line-height:1.6;margin-top:0">Your payment is confirmed. Show one QR code at the gate for each ticket.</p>
            <div style="background:#eefaf8;border-radius:14px;padding:14px 16px;font-size:13px;line-height:1.7">
              <strong>${eventDate}</strong><br />${venue}<br />Booking code: <strong>${escapeHtml(booking.booking_code)}</strong>
            </div>
            <div style="margin:20px -8px 4px">${ticketCards.join("")}</div>
            <p style="font-size:12px;line-height:1.6;color:#64748b">Keep this email available at the entrance. Your digital tickets also remain available in My Tickets inside UniPass.</p>
          </div>
        </div>
      </div>`;

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [outbox.to_email],
        subject: outbox.subject,
        html,
        text: `Your UniPass ticket for ${event.name} is ready. Booking code: ${booking.booking_code}. Open My Tickets to view your QR code.`,
        attachments,
      }),
    });

    if (!emailResponse.ok) {
      await markAttempt(admin, outbox, "Email provider rejected the message");
      return respond({ error: "email_queued" }, 502);
    }

    await admin
      .from("email_outbox")
      .update({ status: "sent", sent_at: new Date().toISOString(), last_error: null })
      .eq("id", outbox.id);

    return respond({ sent: true });
  } catch {
    return respond({ error: "service_unavailable" }, 503);
  }
});

async function sendCancellationEmail(
  admin: ReturnType<typeof createClient>,
  userClient: ReturnType<typeof createClient>,
  bookingId: string,
  studentId: string,
  outbox: OutboxRow,
  provider: { resendKey: string | undefined; fromEmail: string | undefined },
): Promise<Response> {
  const { data: bookingData, error: bookingError } = await admin
    .from("bookings")
    .select("booking_code, quantity, total_amount, student_id, events(name, venue, starts_at, ends_at)")
    .eq("id", bookingId)
    .eq("student_id", studentId)
    .maybeSingle();

  if (bookingError || !bookingData) return respond({ error: "email_not_found" }, 404);
  const booking = bookingData as unknown as Booking;
  if (!booking.events) return respond({ error: "email_not_found" }, 404);

  const { data: refundData } = await admin
    .from("refunds")
    .select("amount, status, refund_method, refund_account_last4")
    .eq("booking_id", bookingId)
    .eq("student_id", studentId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const refund = (refundData ?? null) as RefundRow | null;

  if (!provider.resendKey || !provider.fromEmail) {
    await markAttempt(admin, outbox, "Email provider is not configured");
    return respond({ error: "email_queued" }, 503);
  }

  const event = booking.events;
  const methodName = refund?.refund_method === "jazzcash"
    ? "JazzCash"
    : refund?.refund_method === "easypaisa"
    ? "Easypaisa"
    : refund?.refund_method === "bank"
    ? "bank account"
    : null;
  const refundLine = refund
    ? `<p style="background:#eefaf8;border-radius:14px;padding:14px 16px;font-size:13px;line-height:1.7">Refund: <strong>PKR ${escapeHtml(refund.amount)}</strong> to your ${escapeHtml(methodName ?? "chosen destination")}${refund.refund_account_last4 ? ` ending in ${escapeHtml(refund.refund_account_last4)}` : ""}. It will appear in your transaction history.</p>`
    : `<p style="background:#f1f5f9;border-radius:14px;padding:14px 16px;font-size:13px;line-height:1.7;color:#64748b">No payment was taken for this booking, so there is nothing to refund.</p>`;

  const html = `
    <div style="margin:0;background:#f5f8f8;padding:32px 16px">
      <div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #dbe5e7">
        <div style="background:#0f2942;padding:28px 32px;color:#ffffff">
          <div style="font:700 12px Arial,sans-serif;letter-spacing:2px;color:#70e2d3">UNIPASS BOOKING CANCELLED</div>
          <h1 style="font:700 28px Arial,sans-serif;margin:10px 0 0">${escapeHtml(event.name)}</h1>
        </div>
        <div style="padding:28px 32px;font-family:Arial,sans-serif;color:#23384a">
          <p style="font-size:16px;line-height:1.6;margin-top:0">Your booking has been cancelled at your request and the seats have been released.</p>
          <div style="background:#f1f5f9;border-radius:14px;padding:14px 16px;font-size:13px;line-height:1.7">
            <strong>${escapeHtml(formatPakistanDate(event.starts_at))}</strong><br />${escapeHtml(event.venue)}<br />Booking code: <strong>${escapeHtml(booking.booking_code)}</strong><br />Tickets cancelled: ${escapeHtml(booking.quantity)}
          </div>
          <div style="margin:16px 0 0">${refundLine}</div>
          <p style="font-size:12px;line-height:1.6;color:#64748b">Your digital tickets for this booking are no longer valid for entry. You can book again any time from the UniPass event marketplace.</p>
        </div>
      </div>
    </div>`;

  const emailResponse = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${provider.resendKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: provider.fromEmail,
      to: [outbox.to_email],
      subject: outbox.subject,
      html,
      text: `Your UniPass booking (${booking.booking_code}) for ${event.name} has been cancelled and the seats released.${refund ? ` Refund of PKR ${refund.amount} initiated.` : ""}`,
    }),
  });

  if (!emailResponse.ok) {
    await markAttempt(admin, outbox, "Email provider rejected the message");
    return respond({ error: "email_queued" }, 502);
  }

  await admin
    .from("email_outbox")
    .update({ status: "sent", sent_at: new Date().toISOString(), last_error: null })
    .eq("id", outbox.id);

  return respond({ sent: true });
}

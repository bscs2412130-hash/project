# Project memory

## Product intent & audience

- UniPass: mobile-first university event ticketing & attendance management web app (Vite + React).
- Multi-university support; SZABIST, IBA, IoBM pre-loaded, admin can add more.
- Three roles:
  - **Students**: register with university email (domain-validated), upload profile photo + ID document for verification, browse/filterable event marketplace, book seats (overselling prevented at DB level), pay via sandbox JazzCash/Easypaisa/card with OTP, cancel with penalty rules, rate attended events, send suggestions/complaints, receive notifications (bell). Can request photo/ID change anytime (independent photo-only or document-only submissions); new image hidden pending admin approval (old one shows until then).
  - **Organizers**: dashboard analytics, create/edit events (incl. gender restriction), CSV export, complimentary tickets, camera gate scanner with attendee-photo verification, offline scan mode with queue + sync, bookings search, ticket revocation, student suspension, scan log, complaint/suggestion reports. Registration captures organizer type (university society vs external company) with identity proof upload. Analytics include sales-timeline charts (per-day bars, 24-hour chart, cumulative line, highlights, plain-language peak insight), revenue breakdown (total earnings, avg ticket price, earnings/day, best earning day/hour, combined tickets+money tooltips, PKR bar chart), and a gender-split bar (male/female/not-set counts + percentages) in the Capacity & attendance card for security planning.
  - **Super admins**: approve organizers, verify students, approve photo/ID change requests, manage universities, suspend/delete students, review reports. Organizer deletion cascades: cancel upcoming events and fully refund ticket-holders first.

## Brand personality & voice

- (No explicit guidance; inferred: friendly, trust-focused, plain-language microcopy — e.g. helpful countdowns, gentle "too early to complain" messaging.)

## Visual design & UX direction

- Tailwind CSS + lucide-react icons; `@/` path alias; charts built with custom SVG/CSS (no chart package).
- Navy-to-teal gradient accents, teal/orange glow, soft shadows; shine-on-hover cards; gradient fallback covers for photo-less events.
- Frosted-glass header; avatar dropdown (name, role, log-out, notifications bell, "Update photo / ID" for students); animated teal underline on active tabs.
- Split-screen premium sign-in on desktop, single card on mobile.
- Discover: gradient hero with embedded search; event cards with date chip, sold-out overlay, hover zoom/shine, white price pill; filters/sorting in one row.
- Page transitions fade-up; gradient primary buttons with press-down animation; blurred-backdrop modals (slide-up on mobile).
- Transaction History: outgoing/incoming arrows; refunds show destination (e.g. "Easypaisa ••1234").
- Admin verification: side-by-side photo + ID review (PDF support), one-click approve; rejection requires typed reason; grace-period warning for ticket-holding students.
- Signup: password eye toggles, live password checklist, inline email-domain validation.
- Refund selector (JazzCash/Easypaisa/bank) with 03-prefix mobile / account validation; card form with MM/YY + CVC checks.
- Females-only badges; penalty tiers shown before payment; red grace-period banner during rejection window.
- My Tickets: live 30-minute unpaid-booking countdown; one-click unpaid cancellation with explanatory screen; "Give feedback" button on bookings for finished events.
- Feedback page: star ratings (vibe, ambience, overall) gated to gate-scanned attendees, plus a shared suggestion/complaint card (type picker + message) shown on the form, ineligible-for-stars, and submitted outcome screens.
- Sales analytics style: amber highlights for peak day/hour, hover/tap tooltips, "X of Y tickets sold" badge, plain-language insight line; earnings tooltips combine counts + money; gender-split bar with percentages.

## Decisions, constraints & rationale

- Tech: Vite + React, JSX, hooks; no extra UI/icon/chart packages unless necessary (per `.bolt/prompt`).
- `tickets.booking_id` nullable for complimentary tickets (`issue_complimentary`).
- Refunds: only last 4 digits of account stored; card details validated at payment only, never stored.
- Cancellation penalty tiers (6h/24h); organizer revoke = SOP violation, no refund, gate-invalid, student notified with reason.
- **Payment window:** unpaid bookings auto-cancel after 30 minutes via pg_cron sweep every 5 min — seats released, student notified, no refund. Countdown may read as expired up to ~5 min before DB job flips status.
- **Rejection grace period:** rejecting a ticket-holding approved student gives 48h (capped at 72h before earliest event); tickets valid during window, auto-cancelled with full refund on expiry; enforced via DB incl. `scan_ticket`; immediate rejection if no upcoming events; same pg_cron sweep.
- **Photo/ID change flow:** upload → "pending" → admin approves/declines with reason; approved photo is the rendered source everywhere (avatar, gate scanner); fields independently optional; legacy records auto-repaired.
- **Feedback rules (DB-enforced):** suggestions accepted any time for a booked event; complaints only after event ends. Any ticket holder can send suggestions/complaints even when ineligible for star ratings; all reports surface on organizer dashboard ("Student reports for this event").
- Duplicate prevention: one account per email; one registration ID per student per university in DB. Email-domain mismatch blocked at signup step 1. Approval/rejection actions queue confirmation emails.
- **Sales analytics:** "sold" = payment-confirmed or checked-in bookings only; daily/hourly buckets from booking timestamps per event; revenue = ticket price × confirmed sales; event-switcher aware.
- **Demo event:** "Sun Struck — Beach Party 2026": Sandspit Beach, Karachi, Dec 20 2026, 3–9 PM, **PKR 1,800** (updated from 1,200 at user request), capacity 150, real beach-party-at-sunset cover photo, description covering DJs, bonfire zones, food stalls, sunset dance set; entry notes round-trip campus transport included and swimming restricted to marked area. Organized by demo organizer "SZABIST Student Council" (app cannot create new auth accounts from the chat). 20 seeded tickets across last 8 days with two peak days and evening-weighted (7–10 PM) sales; seeded totals re-priced to match → organizer revenue analytics shows PKR 36,000. A separate live pending (unpaid) booking kept its original reserved amount, excluded from re-pricing. `events.name` has no unique constraint — seeding uses NOT EXISTS guard.
- Scan log records gate label, scanner identity, timestamp. Demo accounts exist (credentials/OTP omitted); payments sandbox-only.
- **Ticket & cancellation emails:** checkout queues a QR digital-ticket email in `email_outbox` (type 'ticket', partial unique index per booking) and cancellation queues a confirmation email (type 'cancellation', own partial unique index, `ON CONFLICT DO NOTHING`, returns `email_queued`); both are sent by the single `email-outbox` edge function (`verify_jwt` true), which accepts `email_type` in the body (default 'ticket'), verifies the caller owns the booking/student pair, builds branded HTML server-side (QR attachments for tickets; refund destination + masked last-4 line for cancellations), sends via Resend, marks sent/attempts. Messages actually deliver only when RESEND_API_KEY/RESEND_FROM_EMAIL secrets exist — otherwise UI shows "Email delivery is queued." MyTickets cancel success message mentions the email (sent vs queued). Typecheck + production build verified passing.

## Open questions & assumptions

- Awaiting user test of: gender-split bar, feedback page suggestion/complaint flow, revenue breakdown, Sun Struck demo analytics (at new 1,800 price), photo-change flow, unpaid-booking countdown, organizer signup with identity proof, admin organizer management.
- Manual preview walkthrough pending: females-only booking as male test account, ticket revocation, full rejection-grace flow, split-screen login, Discover cards.
- User has adjusted Sun Struck pricing once; watch for further timing/price/capacity tweaks.
- Production payment provider keys? Automated refund payouts supported?
- Which provider will plug into the notification log for email/WhatsApp?
- Verification requirements for societies vs external companies beyond ID card/CNIC?
- Additional universities/email domains beyond the pre-loaded three?
- Scanner: hardware/device constraints beyond browser camera?
- Analytics expansion (export, timeframe filters)? Cover-image uploads replacing URLs? Should Sun Struck…
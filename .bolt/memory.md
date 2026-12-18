# Project memory

## Product intent & audience

- UniPass: mobile-first university event ticketing & attendance management web app (Vite + React).
- Multi-university support; SZABIST, IBA, IoBM pre-loaded, admin can add more.
- Three roles:
  - **Students**: register with university email (domain-validated), upload profile photo + ID document for verification, browse/filterable event marketplace, book seats (overselling prevented at DB level), pay via sandbox JazzCash/Easypaisa/card with OTP, cancel with penalty rules, rate attended events, receive notifications (bell), gender-verified at signup. Can request photo/ID change anytime — photo-only or document-only submissions allowed; new image stays hidden pending admin approval (old one shows until then).
  - **Organizers**: dashboard analytics, create/edit events (incl. gender restriction), CSV export, complimentary tickets, camera gate scanner with attendee-photo verification, offline scan mode with queue + sync, bookings search, ticket revocation, student suspension, scan log, complaint/suggestion reports. Registration captures organizer type (university society vs external company) with identity proof upload; applications can't be submitted without it. Dashboard now includes a **sales-timeline analytics section**: per-day bar chart of tickets sold, 24-hour-of-day chart, cumulative sales line, highlights (best day, busiest hour, avg/day, active selling days), plain-language peak-window insight. "Sold" = payment confirmed or gate check-in; cancelled/unpaid excluded; empty days shown as zero bars; event-switcher aware; mobile tooltips (tap instead of hover).
  - **Super admins**: approve organizers (ID/CNIC review), verify students, approve photo/ID change requests, manage universities, suspend/delete students, review reports. Organizer tab lists all with type/status; deletion cancels upcoming events and fully refunds ticket-holders first.

## Brand personality & voice

- Trustworthy, official, campus-oriented tone; premium, non-cookie-cutter quality expected (per `.bolt/prompt`); user pushes for richer visuals and overall experience improvements.

## Visual design & UX direction

- Tailwind CSS + lucide-react icons; `@/` path alias; charts built with no extra chart package (custom SVG/CSS).
- Navy-to-teal gradient accents, teal/orange glow, soft shadows; shine-on-hover cards, gradient fallback covers for photo-less events.
- Header: frosted-glass bar; avatar dropdown (name, role, log-out, notifications bell, "Update photo / ID" for students); animated teal underline on active tabs.
- Split-screen premium sign-in on desktop, single card on mobile.
- Discover: gradient hero with embedded search; event cards with date chip, sold-out overlay, hover zoom/shine, white price pill; filters/sorting in one row.
- Page transitions fade-up; gradient primary buttons with press-down animation; blurred-backdrop modals (slide-up on mobile).
- Transaction History: outgoing/incoming arrows; refunds show destination (e.g. "Easypaisa ••1234").
- Admin verification: side-by-side photo + ID review (PDF support), one-click approve; rejection requires typed reason; grace-period warning for ticket-holding students; organizer review modal shows uploaded ID/CNIC.
- Signup: password eye toggles, live password checklist (red-cross → green-tick per rule), inline email-domain validation.
- Refund selector UX (JazzCash/Easypaisa/bank) with 03-prefix mobile / account validation; card form with MM/YY + CVC checks.
- Females-only badges; penalty tiers shown before payment; red grace-period banner during rejection window.
- My Tickets: live 30-minute countdown for unpaid bookings; one-click unpaid cancellation with explanatory screen.
- "Update photo / ID" banner on My Tickets for approved students.
- All seeded events have real cover photos incl. females-only "Women in Tech" summit; organizer form has "Cover image URL" field.
- Sales analytics: amber highlight for best-selling day/busiest hour, hover/tap tooltips, "X of Y tickets sold" badge, insight summary line at bottom.

## Decisions, constraints & rationale

- Tech: Vite + React, JSX, hooks; no extra UI/icon/theme/chart packages unless necessary (per `.bolt/prompt`).
- `tickets.booking_id` nullable for complimentary tickets (`issue_complimentary`).
- Refunds: only last 4 digits of account stored; card details validated at payment only, never stored.
- Gender verification at signup and gate for females-only events.
- Cancellation penalty tiers (6h/24h); organizer revoke = SOP violation, no refund, gate-invalid, student notified with reason.
- **Payment window:** unpaid bookings auto-cancel after 30 minutes via pg_cron sweep every 5 min — seats released, student notified, no refund. Countdown may read as expired up to ~5 min before DB job flips status.
- **Rejection grace period:** rejecting a ticket-holding approved student gives 48h (capped at 72h before earliest event); tickets valid during window, auto-cancelled with full refund on expiry; enforced via DB incl. `scan_ticket`; immediate rejection if no upcoming events; automated via the same pg_cron sweep.
- **Photo/ID change flow:** upload → "pending" → admin approves/declines with reason; approved photo is the rendered source everywhere (avatar, gate scanner); fields independently optional; legacy records auto-repaired.
- Duplicate prevention: one account per email; one registration ID per student per university in DB.
- Email-domain mismatch blocked at signup step 1.
- Approval/rejection actions queue confirmation emails to students.
- Organizer applications require identity proof; organizer deletion cascades: cancel upcoming events → full refunds.
- **Sales analytics:** "sold" counts payment-confirmed or checked-in bookings only, so cancellations/unpaid don't skew numbers; daily/hourly buckets derived from booking timestamps per event.
- Scan log records gate label, scanner identity, timestamp. Demo accounts exist (credentials/OTP omitted); payments sandbox-only.
- Notification log + dedup table ready for edge function; real email/WhatsApp not wired.
- Ratings restricted to attendees. Typecheck and production build verified passing. UI polish passes stay additive to core booking/scanner logic.

## Open questions & assumptions

- Awaiting user test of: sales-timeline analytics section, photo-change flow, unpaid-booking countdown/cancellation, organizer signup with identity proof, admin organizer management tab.
- Manual preview walkthrough pending: females-only booking as male test account, ticket revocation, full rejection-grace flow, split-screen login, Discover cards.
- Production payment provider keys? Automated refund payouts supported?
- Which provider will plug into the notification log for email/WhatsApp?
- Verification requirements for societies vs external companies beyond ID card/CNIC?
- Additional universities/email domains beyond the pre-loaded three?
- Scanner: hardware/device constraints beyond browser camera?
- Whether analytics should expand (e.g. export, per-timeframe filters) or cover-image uploads replace URLs long-term.
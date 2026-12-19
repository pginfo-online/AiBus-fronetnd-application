# AiBus web

AiBus is a customer-facing Next.js App Router application for intercity bus search, seat selection, Razorpay test checkout, and ticket management. The Express API and its booking provider own eligibility, seat holds, pricing, payments, ticket issuance, and cancellation.

## Run locally

Use Node.js 22.12 or later. From this directory:

```sh
npm ci
cp .env.example .env.local
```

Set `AIBUS_API_URL` to a configured AiBus backend base ending in `/api/v1`. Use a test backend with SMS, GDS, and Razorpay test credentials for write workflows. Use a backend URL on HTTPS, or HTTP over loopback for local development. Add `AIBUS_WEB_ORIGIN` when the browser-facing origin differs from the host seen by Next.js.

```sh
npm run dev
```

Open [the local app](http://localhost:3000). To run the optimized server, use `npm run build` and `npm start`. If the API URL is missing or invalid, the API boundary returns a configuration error and the public shell remains available.

## Pages and API contracts

All paths in the API column are relative to the backend base. Browser calls use the same-origin `/api/aibus` boundary.

| Web route | Backend API | Behavior |
| --- | --- | --- |
| `/`, `/offers` | GET `/cities`, GET `/offers` | Popular and debounced city suggestions, date shortcuts, live bus offers, paginated offer listing |
| `/search` | GET `/search`, GET `/buses/:busId/chart` | URL-driven search, server filters and sorting, fare and schedule cards, actual deck and seat availability |
| Search seat drawer | POST `/holds`, `/bookings/checkout-session`, `/payments/verify` | Select seats and stops, enter or reuse passengers, submit a coupon code, and open the backend-generated Razorpay test order |
| `/account` and sign-in gates | POST `/auth/otp/send`, `/auth/otp/verify`, `/auth/refresh`, `/auth/logout`; GET/PATCH `/users/profile`; GET/POST `/users/passengers`; PATCH `/users/passengers/:id` | Phone OTP, cookie session, personal information, saved passenger management |
| `/bookings` | GET `/bookings/my-bookings` | Upcoming, past, and cancelled trips with cursor pagination |
| `/bookings/:id` | GET `/bookings/:id`, `/tickets/booking/:id/pdf`, `/cancellations/:id/check`; POST `/cancellations/:id` | Authoritative status, PNR, downloadable ticket, refund display, per-seat cancellation quote and confirmation |
| `/help` | — | Booking FAQs and the support contacts configured in the native app |

Search results are scoped to a route and date. The current API returns the complete filtered result set, so the web app progressively renders cards in groups of 24. Duration sorting appears in backend validation but has no corresponding service behavior. The web UI offers the implemented sorts for fare and departure. Seat statuses 2 and 3 have a passenger gender restriction that the backend also enforces. The hold accepts at most six seats. Checkout uses the local hold UUID and takes the amount and order ID directly from the backend-issued order.

Journey dates refer to calendar days in India. Provider schedule times are shown as supplied in local time, with seconds removed for readability and an arrival date shown for overnight trips when present. Ticket and booking amounts are rendered as INR. Seat totals are estimates formed in paise, and the gateway displays the server-issued payment amount.

## Deployment

1. Deploy the frontend as a Node.js Next.js service behind HTTPS. Set `AIBUS_API_URL` and the exact `AIBUS_WEB_ORIGIN` at runtime. Assign enough request time for the 25-second upstream timeout.
2. Run `npm ci`, `npm run build`, and `npm start`. Keep PostgreSQL, Redis, provider, SMS, and Razorpay settings with the backend. The frontend needs no gateway secret.
3. Configure the Razorpay test webhook on the backend at `/api/v1/payments/webhook/razorpay` and enable the backend reconciliation worker. The browser sends the Razorpay receipt to the backend for signature and capture verification. The booking screen reads ticket status independently of the browser callback.
4. Verify staging sign-in, seat hold and expiry, checkout success and dismissal, interrupted verification, ticket issuance, and partial cancellation using a test customer. An uncertain mutation routes the customer to booking status before another attempt.
5. Track the Next.js structured upstream error event, HTTP status, and request reference in deployment logs. Use the same reference to look up the corresponding backend request. Review backend rate limits for traffic through the Next.js service. The proxy sends its own request ID and leaves client-provided forwarding headers out.

## Research and design

- redBus organizes search around origin, destination, date shortcuts, and a route-specific results view. Its operator comparisons, trip filtering, and inline access to the seat flow informed AiBus search and the staged seat drawer. [redBus booking](https://www.redbus.in/) · [redBus search and filtering features](https://www.redbus.in/blog/redbus-features-making-travel-easier-for-indians/)
- AbhiBus places date shortcuts alongside the search fields and surfaces offers, ticket management, and help as independent entry points. AiBus follows this hierarchy with actual offer records and a separate signed-in bookings screen. [AbhiBus](https://www.abhibus.com/)
- FlixBus makes booking management and help available directly from travel navigation. AiBus puts both in its desktop header and four-tab mobile navigation. [FlixBus](https://www.flixbus.com/)
- The repository’s six screenshots informed the desktop composition, autocomplete placement, filter rail, seat drawer, and booking navigation. The native app established the mobile tab and booking-step conventions. AiBus uses its own palette, coach artwork, and web-specific layout.
- The starter Next.js version matched the npm stable release at implementation time. Checkout uses the order creation and backend verification model in Razorpay Standard Checkout. [Next.js support policy](https://nextjs.org/support-policy) · [Razorpay Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps)

See [the verification and readiness report](VERIFICATION.md) for checks, remaining risks, and scope limits.

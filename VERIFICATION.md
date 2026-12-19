# Verification and production readiness

Verified November 23, 2026, Pacific time.

## Baseline and final checks

| Check | Result |
| --- | --- |
| Frontend baseline: `npm run lint`, `npx tsc --noEmit`, `npm run build` | Passed. The initial project contained a single starter page and no test script. |
| Frontend: `npm run format:check`, `npm run lint`, `npm run typecheck`, `git diff --check` | Passed. |
| Frontend: `npm test` | 8 passed. Covered route allowlisting, API configuration, hold and payment contracts, India dates, local schedule formatting, and integer-paise addition. |
| Frontend: `npm run build` | Passed. Home, offers, help, account, and the bookings entry page build as prerendered routes. Search, booking details, and API handlers run dynamically. |
| Frontend: `npm exec playwright install chromium` | Passed. |
| Frontend: `npm run test:e2e -- --workers=2` | 13 passed against the production Next.js build and isolated Express-compatible fixture. Covered all eight requested widths, search keyboard controls, filter history, OTP cookies and rotation, checkout and receipt verification, ticket download, cancellation, localization and theme persistence. Automated axe WCAG A/AA checks passed for the primary mobile screens and seat picker, with an additional dark home scan. |
| Frontend: `npm audit --audit-level=moderate` | 0 reported vulnerabilities. |
| Live API: read-only requests for cities, offers, search, and seats | HTTP 200. A Pune–Mumbai query returned zero results. A Bangalore–Hyderabad query returned one GDS Demo Test result, and the web UI rendered its 31-seat chart at 390px and 1440px. Four offer cards rendered with backend-supplied content. |
| Backend: `npm test` in the original workspace | Failed before collection. The installed command shim and native Rolldown binding were unsuitable for this host. |
| Backend: `npm ci`, `npm run build`, `npm test` in a clean temporary copy of the backend HEAD | Install and build passed. 42 tests passed across 8 files. The install audit reported 17 findings including dev dependencies. The production-only audit reported 9 findings, 3 high and 6 moderate. |
| Mobile: `npm run lint`, `npm run type-check`, `npm test` | Passed. Lint reported existing warnings. 49 tests passed. |

The initial frontend browser run timed out starting a development server. The final suite runs against the production build and a loopback fixture. It caught contrast and accessible-name defects in the navigation and seat picker, which were corrected and rechecked. Backend and mobile source files were read for contract and design verification.

## Readiness

- **Security.** The API boundary uses an explicit route and method allowlist, same-origin JSON writes, server-only backend configuration, HttpOnly cookies, production Secure cookies, and private, uncached API responses. For backend routes with optional authentication, the boundary checks the access token against the authenticated profile endpoint before forwarding. The backend retains ownership and authorization decisions. The CSP limits third-party resources to Razorpay for checkout and allows inline styles and scripts needed by the current Next.js setup. The backend production dependency audit findings remain open.
- **Payment recovery.** The browser opens the existing backend order with a test-mode publishable key and submits the receipt for backend verification. Checkout and cancellation mutations have no automatic retry. The customer can reopen a known order after dismissal, or inspect booking status when an outcome is uncertain. Real SMS delivery, gateway capture, webhook delivery, and provider ticket issuance or cancellation still need staging verification with a test customer and a Razorpay test account.
- **Accessibility.** Layout and no horizontal overflow were checked at 375, 390, 414, 768, 1024, 1280, 1440, and 1920 pixels in Chromium. Keyboard checks cover combobox selection, validation, modal Escape, and focus restoration. Controls include accessible names, reduced-motion support, and text for critical statuses. Manual screen-reader and Safari/Firefox testing remain pending.
- **Performance.** The hero uses a responsive WebP and the search page loads the seat drawer code on demand. Autocomplete cancels obsolete requests and debounces new input. Booking lists paginate through backend cursors. Search renders up to 24 cards initially because the backend lacks result pagination. Initial verification targets are 300 KiB of encoded home-page JavaScript and hero transfer below 120 KiB on desktop and 60 KiB on mobile. Unthrottled localhost Chromium samples used 239 KiB of encoded JavaScript on both widths and 87 KiB / 13 KiB for the desktop / mobile hero. At 1440px, observed LCP was 52 ms and CLS was 0.0012. At 390px, observed LCP was 32 ms and CLS was 0.0001, after moving the loading fallback off the home route. These samples describe the local build. Field Core Web Vitals, a Lighthouse pass, and concurrent-load testing remain pending.
- **Observability and deployment.** Upstream failures include a generated request reference and status. The bridge avoids logging bodies, tokens, or passenger details. Deployment requires Node.js, HTTPS, a configured backend origin, and backend booking/reconciliation worker and webhook health. A shared bridge egress may consume a shared IP-based backend limit. Validate that limit under expected staging traffic. The repository changes and local preview are ready for staging evaluation.
- **Scope.** The application implements the customer booking flow with the supplied web references and a responsive adaptation of the native app. Hindi covers navigation, home, search entry, help, sign-in, and key booking steps. Some form labels, error text, and backend-supplied content are still English. Admin and agent consoles, wallet checkout, guest checkout, alternate gateways, and live tracking are outside this implementation. Backend admin routes use separate role and permission middleware. Duration sorting is declared by the backend schema but absent from the search implementation.

See [the setup and deployment guide](README.md) for environment variables and the API integration map.

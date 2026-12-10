# TIMS security design

TIMS runs on the public internet, so it is **closed by default**:
- Nothing is visible without signing in, except a repair customer's own status page, opened by the long random link on their receipt (see [Repair status page](#repair-status-page)).
- There is no public sign-up.
- Each person gets only the access their role needs.

This document describes how sign-in works, and how TIMS handles each risk in the [OWASP Top 10:2025](https://owasp.org/Top10/2025/). Everything here is built as of Phase 1 unless it's marked with a later phase.

## Accounts and roles

- **First run.** The first start prints a one-time setup link in the server log, and the Owner account is created through it. No default password exists.
- **Invites.** New users join through a single-use invite link that expires after 48 hours.
- **Roles:**

  | Role | Can do |
  |---|---|
  | Owner | Everything, including managing users and settings |
  | Editor | Create and change inventory, purchases, tests and locations |
  | Viewer | Read only |

- **Removing access.** The Owner can disable a user or end all their sessions immediately.

## Passwords

TIMS follows NIST SP 800-63B-4:
- **Length:** at least 15 characters when the password is the only factor, or 8 once two-step sign-in is on. The maximum is 128.
- **No extra rules:** no required character types and no forced expiry. Paste and password managers are allowed.
- **Blocklist:** passwords are checked offline against a bundled list of the most common passwords. Variants built from them also fail: a common word padded with digits, a keyboard run or a repeated chunk. No password data leaves the server. A full breached-password list can be dropped in later.
- **Storage:** passwords are hashed with Argon2id.

## Two-step sign-in and passkeys

- **Authenticator apps (TOTP),** with 10 single-use backup codes.
- **Passkeys** (WebAuthn): Face ID, Touch ID or a hardware security key. Passkeys can't be phished.
- **The Owner must use two-step sign-in.** For other users it is optional, but encouraged.

## The login screen

- **One error message for every failure:** "Username or password is incorrect". It never reveals whether a username exists, and responses take the same time either way.
- **Rate limits per IP address and per account.** Each IP gets 5 sign-in tries a minute. After 5 failures on an account, each further try waits longer: 30 seconds, then 1, 2, 4 minutes, up to 15. There's no hard lockout, so an attacker can't lock a real user out.
- **Alerts.** Failed sign-ins in the last 24 hours show at the top of the Owner's Home page, with a link to the audit log.
- **Cross-site requests blocked.** Any state-changing request whose `Origin` isn't TIMS's own, or that the browser marks `Sec-Fetch-Site: cross-site`, gets a 403. This prevents CSRF and login-CSRF. Server actions also check `Origin` against `Host`.

## Sessions

- **Storage:** sessions live on the server. The browser only holds an opaque `__Secure-tims.session_token` cookie marked HttpOnly, Secure and SameSite=Lax.
- **Rotation:** every sign-in creates a new session. A role change, a disabled account or a password reset ends all of that user's sessions, and changing your own password ends your other sessions.
- **Expiry:** sessions end after 24 hours without activity, and after 30 days at most.
- **Devices:** each user sees their signed-in devices and can sign out everywhere.
- **Re-authentication:** changing your password or two-step settings, making new backup codes and, later, exporting data all ask for your password again.

## Recovery

- **Reset links.** The Owner can issue one-time password reset links, so no email server is needed.
- **Anyone locked out, including the Owner.** `docker compose exec tims node scripts/reset-link.mjs <username>` prints a one-time reset link, valid for 1 hour. Add `--reset-two-step` if the phone and backup codes are lost too. It needs shell access to the server and is written to the audit log.

## Customer data

The Storefront keeps repair customers' personal data, so it gets these rules:

- **What's kept:** name, phone, email, an optional address, how they like to be contacted, and notes. Devices record brand, model, serial and IMEI. **Device passcodes are never stored**; a ticket records only whether the customer will unlock the device when asked.
- **Who sees it:** Owners and Editors. Viewers see customer names, devices and tickets, but phone numbers, emails and addresses are removed on the server before the page or search result is built, including on printed receipts.
- **Out of URLs and logs:** the Storefront search and the ⌘K search send what's typed in a POST body (a server action and `POST /api/search`), so names and phone numbers don't reach the address bar or Caddy's access log. "Add new customer" is filled in on the page, not through a link. Customer pages use the `CU-` code in their URL, never a name. The audit log records customer codes and which fields changed, never the values.
- **Deleting a customer:** Owner only. Their name becomes "Deleted customer" and phone, email, address and notes are cleared from the database (not just hidden). Their tickets and payments stay for the books. Deleted customers never match a search. The deletion is audited.
- **Exports:** customers are in no CSV export except `/api/export/customers`, which is Owner only, audited, and defuses spreadsheet formulas like every export.
- **Audit:** creating and editing customers and devices, creating tickets, status changes, status page link resets, parts added or removed, payments and refunds, and shop-detail changes are all written to the audit log.

## Repair status page

The QR code on a repair receipt opens `/r/TOKEN`: a read-only page for the customer, with no sign-in. The link itself is the key, so it's built and limited like one.

- **The token.** Each ticket has a random 128-bit nonce. The token is the HMAC-SHA256 of that nonce with the server secret (`TIMS_SESSION_SECRET`), 43 base64url characters (256 bits), so it can't be guessed or enumerated. The database stores the nonce and only the token's SHA-256 hash, which is what a request is looked up by. A copy of the database alone can't rebuild a working link, but the server can, so a receipt can be reprinted with the same link.
- **What it shows.** The shop's details, the ticket code, the customer's **first name only**, the device's brand, model and drawing, the status with a sentence about it, key dates (checked in, promised, ready, collected, warranty end), parts ordered for the repair with only their stage (Ordered, On its way with an expected date, Delivered, Arrived) and the estimate, total, paid and left to pay.
- **What it never shows.** Phone, email, address, serial, IMEI, condition notes, staff notes and timeline messages, photos, part costs or margins, sellers, carriers or tracking numbers, purchase order numbers and anything about other customers. The page builds its data in one server function (`publicStatus` in `src/lib/status-link.ts`) that selects only those fields.
- **How long it works.** While the repair is open, and for 30 days after it's collected, cancelled or found unrepairable. It also stops working when the customer is deleted, when staff reset the link, or if the server secret changes. Every one of those cases, and any malformed or unknown token, gets the same "This link isn't working" page with a 404, so a visitor can't tell them apart.
- **Reset.** Owners and Editors can reset a ticket's link from the ticket page (for a lost receipt, say). That's audited and noted on the ticket's timeline; printed receipts stop working and a reprint carries the new link.
- **Leakage.** The page is sent with `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, has `noindex`, and links only to the shop's phone and email. Like any link-as-key, the token is in the URL, so it appears in Caddy's access log and the customer's browser history.
- **Staff.** A signed-in user visiting the page gets an "Open in TIMS" link. Scanning a receipt on `/scan` looks the token up on the server and opens the ticket; the scan page still only reads codes and tokens from a scan, never follows links.

## Budget

- `/budget`, its ledger, expenses and limits are for Owners and Editors. Viewers don't get the nav link, the pages refuse them, and ⌘K search leaves expenses out for them.
- The ledger CSV (`/api/export/ledger`) is Owner and Editor only, audited with its date range, and defuses formulas like every export.
- Adding, editing and deleting expenses, and changing monthly limits, are written to the audit log. Deleting an expense is Owner only, and its receipt photos are deleted with it.

## OWASP Top 10:2025 mapping

| Risk | Controls in TIMS |
|---|---|
| **A01 Broken Access Control** | <ul><li>Deny by default.</li><li>Every page, API route and server action checks the session and role on the server.</li><li>Viewers cannot change anything.</li><li>The server never fetches URLs that users enter. Listing links are stored but never visited, which also prevents SSRF. Tracking calls go only to fixed USPS, UPS and FedEx hosts; the tracking number is validated (letters and digits only) and URL-encoded.</li><li>Deleting a purchase order is Owner-only, like deleting items and tools. A tool that came from a purchase order can only be retired, never deleted, so spending stays complete.</li><li>Scanning and CSV export are Owner and Editor only. Each export is written to the audit log, and the export buttons are plain links so they're never prefetched.</li></ul> |
| **A02 Security Misconfiguration** | <ul><li>No default accounts.</li><li>Strict headers: CSP with nonces, HSTS, `frame-ancestors 'none'`, `nosniff`, Referrer-Policy, and a Permissions-Policy that allows the camera on TIMS's own pages only.</li><li>Production errors show no stack traces.</li><li>The container runs as a non-root user, with a read-only filesystem except for `/data`.</li><li>The installer's native mode runs TIMS under systemd as a dedicated <code>tims</code> system user with no password or login shell. The app code is root-owned and read-only to it, the settings file is <code>root:tims 640</code>, and only <code>tims</code> can open the data folder. The service has no capabilities, a read-only system (<code>ProtectSystem=strict</code>), a private <code>/tmp</code>, and listens on localhost only behind Caddy.</li><li>Only ports 22, 80 and 443 are open.</li></ul> |
| **A03 Software Supply Chain Failures** | <ul><li>Few dependencies, a committed lockfile, and installs with `npm ci`.</li><li>New dependencies are pinned to an exact version and checked first for licence, install scripts and their own dependencies. The QR decoder, jsQR 1.4.0, is Apache-2.0, plain JavaScript with no dependencies or install scripts, and is loaded only when the camera starts.</li><li>Dependabot, CodeQL, secret scanning and push protection on the repo.</li><li>Base images pinned to exact versions, kept current by Dependabot.</li><li>Installs run with `npm ci --ignore-scripts`, so no package runs code at install time. The native modules (SQLite, sharp, Argon2) ship prebuilt binaries.</li><li>CI fails on known high-severity vulnerabilities.</li></ul> |
| **A04 Cryptographic Failures** | <ul><li>HTTPS only, with HSTS.</li><li>Argon2id for passwords.</li><li>TOTP secrets encrypted at rest with a key derived from `TIMS_SESSION_SECRET`.</li><li>Reset, invite and setup tokens are 256-bit random values. Only their SHA-256 is stored, and they travel in the URL fragment, so they never reach server logs.</li><li>Off-server backups encrypted with restic.</li></ul> |
| **A05 Injection** | <ul><li>Database access only through Drizzle or prepared statements with bound parameters; no user input is ever joined into SQL.</li><li>Search text is a bound parameter too, and any <code>%</code> or <code>_</code> in it is escaped so it matches literally. The ⌘K search is sent as a POST, which keeps what was typed out of URLs and access logs.</li><li>CSV exports defuse spreadsheet formulas: a cell starting with = + - @ gets a leading apostrophe.</li><li>Listing links must be http or https with no user name or password, and open with <code>rel="noopener noreferrer"</code>. A scanned QR code is read only for its code; its host is ignored. Camera frames are decoded in the browser and never uploaded; only the code is sent to the server.</li><li>Every server input validated with Zod.</li><li>React escaping, with no raw HTML.</li><li>Uploads are capped in size and type-checked from their actual bytes. They're re-encoded with sharp, which strips EXIF data and GPS location, and stored under random names.</li></ul> |
| **A06 Insecure Design** | <ul><li>Invite-only accounts and least-privilege roles.</li><li>Re-authentication for sensitive actions.</li><li>Rate limits on sign-ins and uploads.</li><li>This threat model is reviewed every phase.</li></ul> |
| **A07 Authentication Failures** | The password, two-step sign-in, login screen and session rules above. |
| **A08 Software or Data Integrity Failures** | <ul><li>CI builds the production image on every change.</li><li>Fonts and scripts self-hosted, with no third-party CDNs at runtime.</li><li>Database migrations reviewed before release.</li><li>Backup restores tested.</li></ul> |
| **A09 Security Logging and Alerting Failures** | <ul><li>An audit log of sign-ins, failed sign-ins, user and role changes, exports and deletions, visible to the Owner.</li><li>Logs never contain passwords, codes or session IDs.</li><li>Failed sign-ins surfaced on the Owner's Home page.</li></ul> |
| **A10 Mishandling of Exceptional Conditions** | <ul><li>Fail closed: if a permission check errors, access is denied.</li><li>Multi-step jobs run in a single database transaction, so a failure never leaves half-finished data. That covers creating an item with its tag, saving a purchase order with its lines and parcels, receiving, saving a checklist with the categories that use it, finishing a test, and part-out.</li><li>Carrier API calls have a 10-second timeout and a 2 MB response cap, never follow redirects, and store their errors on the parcel instead of failing the page.</li><li>One generic error page.</li></ul> |

## Libraries

| Purpose | Library |
|---|---|
| Sessions, TOTP, passkeys and rate limiting | [Better Auth](https://better-auth.com) with its Drizzle/SQLite adapter |
| Password hashing | Argon2id via `@node-rs/argon2` |
| Input validation | Zod |

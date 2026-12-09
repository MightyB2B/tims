# TIMS project status

**Last updated:** 9 December 2026.
**Update this file at the end of each phase.**

## Where it stands

| Phase | Scope | Status |
|---|---|---|
| Planning | Plan, mock-ups, security design, deploy guide | **Done**, on `main` |
| 1 | Sign-in and users, Items with photos and pulled parts, locations, labels, Docker deployment | **Built** on branch `phase-1`, [PR #1](https://github.com/MightyB2B/tims/pull/1). Merge once CI is green. |
| 2 | Purchase orders, pipeline board, free USPS/UPS/FedEx tracking, receiving, landed cost | **Next** |
| 3 | Test checklists, testing queue, phone test runs, part-out wizard | Not started |
| 4 | Dashboard polish, phone scanning, selling, profit roll-ups, CSV export | Not started |

The first CI run on PR #1 failed. The Docker base-image tag didn't exist, and CodeQL flagged the photo previews. Both are fixed in `d9b945f`.

## What Phase 1 delivers

**Sign-in and users**
- A one-time setup link creates the Owner. The Owner must turn on two-step sign-in before the rest of the app opens.
- Users join by invite links that expire in 48 hours, with Owner, Editor or Viewer roles. The Owner can change roles, disable users and issue reset links.
- Sign-in methods: password, authenticator code, backup code or passkey.
- Each account page has two-step setup, passkeys, password change and a list of signed-in devices.
- The audit log records sign-ins, failed sign-ins and account changes.
- Recovery from the server: `node scripts/reset-link.mjs <username> [--reset-two-step]`.

**Inventory**
- Items show as a photo-first gallery or a list, with status and category filters and ⌘K search.
- Item pages have:
  - a photo gallery
  - a journey bar
  - the test result
  - the storage location
  - the "Parts pulled" grid with a cost-split bar
  - a timeline and notes
- Pulled parts each get their own tag and stay linked to their parent, any number of levels deep. Today you add them one at a time with "Add pulled part"; the guided wizard is Phase 3.
- Photos come from the camera or an upload. They're validated, re-encoded with EXIF and GPS removed, and shown only to signed-in users.
- Locations nest as rooms, shelves and bins, drawn as a shelf grid with thumbnails.
- Labels are printable 62 × 29 mm QR labels that open the item or location.
- The Home page shows the bench queue, value by category, recent items and a failed-sign-in alert.

**Security:** see [`SECURITY-DESIGN.md`](SECURITY-DESIGN.md) for the full OWASP Top 10:2025 mapping.

## How Phase 1 was tested

- 20 unit tests cover the password policy, role checks and money parsing. All pass.
- Lint, type check and the production build are clean.
- Tested in the browser:
  - Owner setup and two-step setup
  - invites
  - weak-password rejection
  - items, pulled parts and photo upload
  - locations
  - Home page
  - phone layout at 375 px wide
- Tested from the command line:
  - Requests without a session, or with a forged session cookie, are refused.
  - Editors can't open Owner pages.
  - Switched-off endpoints return 404.
  - The rate limit returns 429.
  - Cross-site POSTs return 403.
  - Response time is the same for known and unknown usernames.
- Production build with the strict nonce-only security policy: no browser errors.
- Not tested locally: the Docker image build. CI builds it.

## Open items

- **Password blocklist:** a short built-in list. A full breached-password list can be added later.
- **Failed sign-in alerts:** shown in the app and the audit log only. No push or email alerts yet.
- **GitHub repo settings to turn on:**
  - Private vulnerability reporting, under Settings → Code security
  - Dependabot alerts
  - Secret scanning and push protection

## Phase 2 brief

Read [`PLAN.md`](PLAN.md) first. It has the workflows and the data model, including the `PurchaseOrder`, `PurchaseLine` and `Shipment` tables.

**Purchase orders**
- Marketplace, seller, listing URL, order number, ordered date, shipping, fees (such as Vinted's buyer-protection fee), tax and status.
- Store listing URLs, but never fetch them on the server. Fetching would open an SSRF hole.

**Pipeline board**
- Ordered → In transit → Testing → In stock / For parts, as cards with photos.
- Drag a card between lanes to change its status. The plan suggests dnd-kit for dragging.

**Tracking**
- Use the free USPS, UPS and FedEx developer APIs directly. No paid aggregator.
- Detect the carrier from the tracking number's format.
- Check each parcel on a timer every few hours, with timeouts on every request.
- Without API keys, just link to the carrier's own tracking page.
- Keys go in `.env` (see `.env.example`).
- USPS retired Web Tools in January 2026. Use the new USPS APIs, with OAuth.

**Receiving**
- Tick each line as it arrives, and each line creates Items.
- Split shipping, fees and tax across the lines by price to give each Item its landed cost.
- Do all of this in one database transaction.

**Same rules as Phase 1**
- Every server action checks the user's role on the server.
- Every input is validated with Zod.
- Important actions are written to the audit log.

## Working on it

The setup steps are in [`DEPLOY.md`](DEPLOY.md#developing-locally). In short: install Node.js 24, run `npm ci --ignore-scripts`, then `npm run dev`. The first start prints a one-time setup link. `npm run seed:demo` adds sample inventory.

Run these checks before opening a PR:

```
npm run lint && npm run typecheck && npm test && npm run build
```

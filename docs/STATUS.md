# TIMS project status

**Last updated:** 9 December 2026.
**Update this file at the end of each phase.**

## Where it stands

| Phase | Scope | Status |
|---|---|---|
| Planning | Plan, mock-ups, security design, deploy guide | **Done**, on `main` |
| 1 | Sign-in and users, Items with photos and pulled parts, locations, labels, Docker deployment | **Done**, on `main` ([PR #1](https://github.com/MightyB2B/tims/pull/1), CI fixes in [PR #8](https://github.com/MightyB2B/tims/pull/8)) |
| 2 | Purchase orders, pipeline board, free USPS/UPS/FedEx tracking, receiving, landed cost | **Built** on branch `phase-2`, in review |
| 3 | Test checklists, testing queue, phone test runs, part-out wizard | **Next** |
| 4 | Dashboard polish, phone scanning, selling, profit roll-ups, CSV export | Not started |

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

## What Phase 2 delivers

**Purchase orders** (`/purchases`)
- Marketplace (eBay, Vinted, Facebook Marketplace, Whatnot, Mercari, local, other), seller, order number, order date, listing link, notes.
- Lines with description, category, quantity and price, plus shipping, fees and tax. The form shows the total and each line's landed cost as you type.
- Listing links are stored and shown, but the server never opens them.
- Order status follows the parcels and receiving: Ordered → In transit → Ready to receive → Partly received → Received. Cancelled is set by hand.
- Only the Owner can delete an order, and only before anything has been received from it.

**Tracking**
- Paste tracking numbers; the carrier (USPS, UPS or FedEx) is worked out from the format, with a link to the carrier's own page.
- With API keys in `.env`, TIMS checks open parcels every `TIMS_TRACKING_HOURS` hours (default 4) and once right after they're added. "Check now" is on the order page. Every carrier call has a 10-second timeout and a size cap, and goes only to fixed carrier hosts.
- Without keys, "Mark shipped" and "Mark delivered" move the order along by hand.
- USPS uses the OAuth Tracking 3.0 API, supported until 31 July 2027.

**Receiving** (`/purchases/PO-…/receive`)
- Tick what arrived, set how many, and choose a separate item per unit or one lot item. Partial deliveries work.
- Shipping, fees and tax are split across lines by price, then across units, to the cent. Each Item gets its landed cost, a "Received from PO-…" timeline entry and a link back to the order.
- Everything happens in one database transaction. Labels for the new items are one click away.

**Pipeline board** (`/pipeline`)
- Lanes: Ordered, In transit and To receive (orders), then Received, Testing, In stock and For parts (items), with counts and values.
- Drag an item between lanes to change its status (dnd-kit, mouse and touch). Each card also has a Move menu for keyboards and phones.

**Also**
- The audit log records purchase changes, receiving and hand-set parcel statuses. Its "Deletions" filter now covers items, locations and purchases, and there's a new "Purchases" filter.
- `npm run seed:demo` adds three sample purchase orders.

## How Phase 2 was tested

- 38 unit tests, all passing. The new ones cover the cost split (including a 400-case check that every split adds up exactly), carrier detection, the USPS, UPS and FedEx parsers against sample responses and junk input, and order status.
- Lint, type check and the production build are clean.
- Tested in the browser on a fresh database:
  - the board, dragging an item between lanes, and the Move menu; both changes saved and showed in the item's timeline
  - receiving part of an order, then the rest: landed costs $52.41, $11.80 and $11.79, adding up exactly to the $76.00 order
  - creating an order (a bad listing link is refused and the form keeps what was typed), editing it, and marking its parcel delivered
  - the order page, form and board at 375 px wide
  - the canvas photo preview on the new-item form
- **Not tested:** live calls to the USPS, UPS and FedEx APIs, because no keys were available. The parsers are tested against sample responses built from each carrier's documentation.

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
- **Carrier APIs:** check each one with real keys. USPS Tracking 3.0 retires on 31 July 2027; move to Tracking v3r2 before then.
- **GitHub repo settings to turn on:**
  - Private vulnerability reporting, under Settings → Code security
  - Dependabot alerts
  - Secret scanning and push protection

## Phase 3 brief

Read [`PLAN.md`](PLAN.md) first, especially the Test and Part out workflows and the `TestTemplate` / `TestRun` tables.

**Test checklists**
- Templates of steps, attached to a Model or a Category. An Item uses its Model's template, or else its Category's.

**Testing queue**
- Items that are Received or Testing, oldest first. Receiving (Phase 2) already puts new items there.

**Phone test runs**
- One step per screen: a photo, one question, and Pass, Fail or Skip. Every run is kept.
- The result sets the Item's test result. A failed Item can be marked For parts in one click.

**Part-out wizard**
- Suggest parts from the Model's template. ICs are added by part number and marking.
- Enter a rough value for each part, and split the parent's cost basis in proportion (reuse `src/lib/landed-cost.ts`).
- Create every child in one transaction, and set the parent to Parted out.

**Same rules as before:** role checks on the server, Zod on every input, important actions in the audit log.

## Working on it

The setup steps are in [`DEPLOY.md`](DEPLOY.md#developing-locally). In short: install Node.js 24, run `npm ci --ignore-scripts`, then `npm run dev`. The first start prints a one-time setup link. `npm run seed:demo` adds sample inventory.

Run these checks before opening a PR:

```
npm run lint && npm run typecheck && npm test && npm run build
```

# TIMS project status

**Last updated:** 9 December 2026.
**Update this file at the end of each phase.**

## Where it stands

| Phase | Scope | Status |
|---|---|---|
| Planning | Plan, mock-ups, security design, deploy guide | **Done**, on `main` |
| 1 | Sign-in and users, Items with photos and pulled parts, locations, labels, Docker deployment | **Done**, on `main` ([PR #1](https://github.com/MightyB2B/tims/pull/1), CI fixes in [PR #8](https://github.com/MightyB2B/tims/pull/8)) |
| 2 | Purchase orders, pipeline board, free USPS/UPS/FedEx tracking, receiving, landed cost | **Done**, on `main` ([PR #9](https://github.com/MightyB2B/tims/pull/9), UI fixes in #10 to #13) |
| 3 | Test checklists, testing queue, phone test runs, part-out wizard | **Done**, on `main` ([PR #14](https://github.com/MightyB2B/tims/pull/14)) |
| 4 | Dashboard polish, phone scanning, selling, profit roll-ups, CSV export | **Done**, on `main` ([PR #15](https://github.com/MightyB2B/tims/pull/15)); camera scanning on every phone in review on `feat/camera-scanning` |
| Locations A | Places and boxes, loose or shelf-row layouts, moving and reordering, location photos and notes | **Done**, on `main` ([PR #20](https://github.com/MightyB2B/tims/pull/20)) |
| 5 | Simpler pipeline board, search everywhere, purchase line kinds and tools, Storefront for repairs, Budget | **Built**, on `feat/phase5-close`, ready for review. The plan is in [`PHASE-5-PLAN.md`](PHASE-5-PLAN.md). |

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
- Pulled parts each get their own tag and stay linked to their parent, any number of levels deep. Add them one at a time with "Add pulled part", or all at once with the Phase 3 part-out wizard.
- Photos come from the camera or an upload. They're validated, re-encoded with EXIF and GPS removed, and shown only to signed-in users.
- Locations nest as rooms, shelves and bins, drawn as a shelf grid with thumbnails. (Reworked in the locations overhaul, below.)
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

## What Phase 3 delivers

**Models** (`/models`)
- Optional references such as "Nintendo Wii RVL-001": brand, name, model number, category, notes, a checklist, and the parts it usually yields (parts and chips, each with a rough value).
- Items link to a Model from the item form.

**Checklists** (`/testing/checklists`)
- Named lists of yes-or-no steps with optional hints, reorderable. Attach one to categories from the checklist, or to a Model from the Model.
- An item uses its Model's checklist, or else its category's.

**Testing queue** (`/testing`)
- Every Received or Testing item, oldest first, with the checklist it will use, how long it has waited and the progress of any test in progress. Recently tested items alongside.

**Test runs** (`/items/TIMS-…/test`)
- One step per screen, sized for a phone: the item's photo, the question, the hint, an optional note, and big Fail, Skip and Pass buttons. A progress bar shows each answer's colour and jumps to any step.
- Answers save as you go, so a test can be picked up later or on another device. Starting a test moves a Received item to Testing.
- The review screen works out the result: all passed is Working, all failed is Dead, a mix is Partial, and skips don't count. One click finishes and moves the item on (In stock, or For parts for a dead item, by default).
- Every run keeps its own copy of the steps, so editing a checklist never changes past results. The item page shows the last run as a coloured bar and lists failed steps with their notes.
- Items with no checklist can have their result recorded directly.

**Part-out wizard** (`/items/TIMS-…/part-out`)
- Starts from the linked Model's part list; add or remove rows. Chips take a part number and the marking printed on them.
- The parent's cost (less anything earlier pulled parts already carry) is split by the rough values, to the cent, with a live preview bar. Blank values split equally.
- One transaction creates every part with its own tag, location and status (In stock, the testing queue, or For parts), and marks the parent Parted out. A link prints all their labels.
- A pulled part's timeline includes its parent's history up to the moment it was pulled.

**Also**
- Audit log entries for checklist and Model changes and for part-outs. Deleting a checklist or Model is Owner-only.
- `npm run seed:demo` adds two checklists and two Models.

## What Phase 5 delivers

Phase 5 was built as five parts, each its own commit, in this order:

**5.1 Simpler pipeline board**
- The board ends at Testing. In stock and For parts are drop targets in a Done strip with counts, so stock no longer fills the board. Lane dollar totals are gone; each card keeps its own price.

**5.2 Search every record from one place**
- Ctrl K (Windows and Linux) or ⌘K (macOS) searches items, purchase orders and their lines and tracking numbers, locations, Models, checklists, tools, customers, devices, repair tickets and expenses, grouped by kind. Exact codes, serials, IMEIs and order numbers come first.
- Prefixes narrow it: `i:`, `po:`, `l:`, `m:`, `ck:`, `tl:`, `c:`, `t:`, `d:` and `e:`.
- Searches are sent as a POST, so typed text stays out of URLs and logs. Viewers never see customer contact details or expenses in results.

**5.3 Purchase line kinds and a tool register**
- Each purchase line is Stock to resell, a Repair part, a Tool or a Supply. Receiving makes the right thing: items for the testing queue, repair parts straight to In stock, tools in the register, or nothing for supplies. Landed cost still splits across every line.
- Tools (`/tools`, TL- codes) have photos, labels, scanning onto shelves, and retire or restore.

**5.4 Storefront** (`/store`)
- One search finds a customer by name, phone digits, email, code, device serial or IMEI, or ticket number. When nothing matches, "Add new customer" opens filled in from what was typed. Device lists have "Add device" the same way.
- Customer pages show contact details, devices and repair history.
- Checking a device in records the problem, condition, intake photos, accessories, estimate, deposit and promised date, then prints an 80 mm receipt (Letter as a fallback) with a QR code that opens a read-only status page for the customer (below). Staff scanning it are taken to the ticket.
- Tickets move through statuses on a board. Parts come from stock (the item becomes "Used in repair") or are ordered on a purchase order linked to the ticket, which moves it to Waiting on parts and logs "Part arrived" on receiving. Labour, payments and refunds are recorded; refunds can't exceed what was paid. Warranty shows once collected.
- Shop details for receipts are set by the Owner under Shop details.
- Device passcodes are never stored. Customer contact details are hidden from Viewers, kept out of URLs and the audit log, exported only by the Owner, and wiped when the Owner deletes a customer.

**5.5 Budget** (`/budget`, Owner and Editor)
- Cash basis: sales count after fees and postage on the day sold; repair payments count less refunds on the day paid; purchase orders count on their order date, each line kind carrying its share of shipping, fees and tax; cancelled orders are left out; expenses count on the day paid.
- Period tabs (this month, last month, this quarter, this year, custom), totals for money in, out and net, the last 12 months as paired bars, spending by kind, and income by source and marketplace.
- Monthly limits per kind of spending, shown as bars that turn amber at 80% and red when over.
- A ledger with a text and kind filter, links back to each record, and an audited CSV export.
- Expenses with receipt photos for spending that isn't a purchase order (rent, software, shipping supplies, fees). Only the Owner can delete one.

**Choices made** (the plan's open questions, all on their defaults)
- Device passcodes are not stored; the intake form has a "Customer will unlock when needed" tick box.
- A public status page was added after review: the receipt QR code opens `/r/TOKEN`, a read-only page behind a 256-bit link, with the customer's first name, device, status, dates, parts on order and what's left to pay. Nothing else about the customer is on it. It stops working 30 days after the repair closes, and staff can reset it. Details are in SECURITY-DESIGN.md under "Repair status page".
- No sales tax on repairs; charges are recorded as totals.
- Receipts print for 80 mm thermal printers, with a Letter layout.
- Budget is for Owners and Editors only.

## How Phase 5 was tested

- 78 unit tests, all passing. New ones cover search parsing and prefixes, line kinds on receiving, phone matching and customer prefill, ticket status moves and money, and the Budget: period sums match the ledger, shipping and tax land on the right line kind and add up to the order total (checked on 300 random orders), refunds reduce income, cancelled orders are left out, and the 80% and over-limit colours.
- Lint, type check and the production build are clean.
- Tested in the browser on the dev database:
  - search by tag, serial, order number, tracking number, phone, IMEI, ticket code and expense vendor, and each prefix
  - receiving a mixed order: a stock item to testing, a repair part to In stock, a tool to the register
  - the whole repair flow: add a customer from a search with no match, add a device, check it in, print the receipt and scan its QR code, order a part on a linked purchase order, receive it, use it, record labour, a refused over-refund, a payment, Ready and Collected with the warranty shown
  - deleting a customer: contact details wiped, nothing personal in the audit log
  - the Budget: a bad amount refused with the form kept, an expense with its receipt, limits in all three colours, the ledger filters and its CSV
  - at 375 px wide: the pipeline, Storefront, customer, ticket, receipt, tools, purchases, Budget, ledger, expense and limits pages, and search. None scrolls sideways; the ledger filter, the limit boxes and the customer device cards were changed to fit.
  - `npm run seed:demo` on a copy of the dev database: it adds tools, two customers with three devices and tickets (one in repair with a part from stock, one collected, one waiting on the customer), expenses and two monthly limits
- **Not tested:** printing on a real 80 mm thermal printer.

## What Phase 4 delivers

**Selling** (on every item page)
- A Selling card: the listing link (http or https only, stored and shown but never fetched) and an asking price. Saving can mark the item Listed.
- Mark sold: price, fees, postage, marketplace and date. The Sold card then shows where the money went as a bar (cost, fees, postage, profit) with the figures beside it.
- A sale can be undone; the item goes back to Listed (or In stock if it was never listed).

**Profit roll-ups**
- On a parted-out item: what its parts have sold for, profit so far, and the cost still in stock.
- On a purchase order: the same across everything that came on the order and everything later pulled from it.
- A part-out moves cost into the parts, so each cent of cost is counted once: sold items count their sale less their cost, scrapped items and any cost a part-out didn't hand on are written off, and everything else is still in stock.

**Phone scanning** (`/scan`, Owner and Editor)
- Scan a shelf or bin label, then the items going onto it; each one is moved as it's scanned and the move goes on its timeline. A list shows what moved this session.
- Scanning an item with no shelf picked just looks it up. Sold, scrapped and parted-out items aren't moved.
- Scans with the phone's camera on iPhone and Android. Chrome on Android uses its own QR reader; everywhere else (Safari on iPhone, Firefox, desktop browsers) TIMS uses the bundled jsQR decoder, which reads a 25 mm label from about 10 to 25 cm. You can also type a code, or use a USB or Bluetooth scanner, which types into the box.
- Browsers only allow the camera on `https://` addresses (or localhost), which the Caddy setup in DEPLOY.md provides. On a plain `http://` address the page says so and offers the code box.
- Each location page has a "Scan items in" button. Only the code is read from a scanned link; its host is ignored.

**Home dashboard**
- A pipeline strip with the count in each stage, this month's sales with a profit ring, money tied up in stock (and how much of it is listed), listed items, and recent sales with their profit.

**CSV export**
- Items, sales and purchases, from buttons on the Items and Purchases pages. Owner and Editor only, and each export is written to the audit log.
- Cells starting with `=`, `+`, `-` or `@` are prefixed with an apostrophe, so a spreadsheet won't run them as formulas.

## How Phase 4 was tested

- 52 unit tests, all passing. The 6 new ones cover profit, the roll-up (including a part-out where every cent of cost is accounted for), walking a family of items, reading scans, and CSV quoting and formula defusing.
- Lint, type check and the production build are clean.
- Tested in the browser on the dev database:
  - listing a pulled part: a `javascript:` link was refused and the form kept what was typed; a real link and $30 asking price saved and marked it Listed
  - selling it for $28 with $3.64 fees and $5 postage: profit $3.61 on the item, the parent, Home and the sales CSV; then undoing the sale
  - scanning at phone size: a shelf label link, then an item (moved, on its timeline), the same item again, a sold item (not moved) and nonsense (refused)
  - the three exports: right headers and file names, 401 without a session, 404 for an unknown kind
- Camera scanning (added after Phase 4): unit tests decode real label codes with soft focus and noise at every size from 25 cm to close up; in the browser, a simulated 1280 × 720 camera showing a tilted shelf label was read and set the shelf, and a refused camera showed the right help.
- **Not tested:** a real phone camera. Try it on the deployed (https) site on an iPhone and an Android phone.

## How Phase 3 was tested

- 46 unit tests, all passing. The 8 new ones cover the result rule, the checklist choice, reading stored checklists, runs and part lists defensively, and the part-out split (including 300 random cases that always add up).
- Lint, type check and the production build are clean.
- Tested in the browser on the dev database:
  - making a checklist with three steps, reordering them and attaching it to Consoles
  - the queue showing each item's checklist
  - a test on a phone-sized screen: pass, fail with a note, reload (it picked up at step 3), pass, finish as Partial and In stock
  - making a Model with two parts and a chip, linking an item to it, and parting it out: $15.75 + $21.00 + $5.25 = the $42.00 cost, the chip filed under ICs with its marking, and the parent's history on the chip's timeline
- **Not built:** taking a photo inside a test step. Each step shows the item's photo; add photos on the item page.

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

## Install modes

`scripts/install.sh` installs with Docker (the default) or, with `--mode native`, straight on the server: Node.js 24 and Caddy from apt, and TIMS under systemd as a dedicated `tims` system user. CI installs and upgrades in both modes on Ubuntu 24.04.

## Locations overhaul

The aim is to make locations fit a small shop, not a warehouse: boxes that aren't on a shelf grid. There are three parts.

**A. Model and editing (built)**
- Two groups of kinds. Places stay put: Room, Shelving unit, Shelf, Drawer, Area. Boxes move: Box, Bin, Tote, Bag. A box can sit anywhere, including the top level or inside another box.
- Each location shows its contents as loose cards, or as shelf rows with N to a row. New locations take their layout from their kind (rows for shelving units). Existing locations keep rows, so they look the same as before.
- One "Add a location" form, with "Goes in" set to the top level or any location. Layout, note and photo sit under "more".
- Moving a location takes everything in it along. It can't go inside itself or anything inside it, and nesting stops at 12 levels. Each item inside gets a "Moved with …" timeline line, and the move is in the audit log as `location.moved`.
- Up and down buttons reorder a location among the others next to it.
- One photo and a note per location. The photo is re-encoded like item photos, replaces the old one when you add a new one, and is deleted with the location.
- The Locations page lists top-level boxes under "Boxes not inside anything".
- Migration `0004_locations` adds `location.layout`, `notes` and `photo_id`, plus `photo.location_id`.

**B. Putting things away (next):** a searchable location picker with "+ New box here" in the item and receiving forms, "Put this delivery in a new box", "Add items" on a location page, and moving several items at once.

**C. Scanning and cleanup:** scanning a location while another is the target offers to move it there. Deleting a location that isn't empty offers to move its contents up a level first. A "Print its label" prompt after adding a box.

## Open items

- **Setting Sold from the status menu** records no price, so that item counts as still in stock in profit roll-ups. Use "Mark sold" instead.
- **Password blocklist:** a short built-in list. A full breached-password list can be added later.
- **Failed sign-in alerts:** shown in the app and the audit log only. No push or email alerts yet.
- **Carrier APIs:** check each one with real keys. USPS Tracking 3.0 retires on 31 July 2027; move to Tracking v3r2 before then.
- **GitHub repo settings to turn on:**
  - Private vulnerability reporting, under Settings → Code security
  - Dependabot alerts
  - Secret scanning and push protection

## Next

All five planned phases are built. Candidates for what comes next, in no order:
- a full breached-password list and push or email alerts for failed sign-ins
- checking the carrier APIs with real keys, and moving to USPS Tracking v3r2 before 31 July 2027
- profit reports by month, category and marketplace (the Budget covers cash in and out, not profit per item)
- the alternatives to the Phase 5 defaults if they're wanted: sales tax on repairs, or stored device passcodes
- texting or emailing the status link to the customer

## Working on it

The setup steps are in [`DEPLOY.md`](DEPLOY.md#developing-locally). In short: install Node.js 24, run `npm ci --ignore-scripts`, then `npm run dev`. The first start prints a one-time setup link. `npm run seed:demo` adds sample inventory, purchases, tools, repair customers and tickets, and expenses.

Run these checks before opening a PR:

```
npm run lint && npm run typecheck && npm test && npm run build
```

# Phase 5 plan: search, storefront, budget, tools

**Drafted:** 9 December 2026. **Status:** built; see [`STATUS.md`](STATUS.md#what-phase-5-delivers). The open questions below all took their defaults.

Phase 5 has six requests. This plan splits them into five pull requests in build order, so each one can ship and be tested on its own:

| PR | Scope | Depends on |
|---|---|---|
| 5.1 | Simpler pipeline board | none |
| 5.2 | Search on every page and record | none (5.3 to 5.5 add their records to it) |
| 5.3 | Purchase line types (stock, repair part, tool, supply) and a tool register | none |
| 5.4 | Storefront: customers, devices, repair tickets, printed receipts | 5.2, 5.3 |
| 5.5 | Budget: money in, money out, monthly limits | 5.3, 5.4 |

## UI rule for everything in this phase

Nothing new gets its own look. Every new screen is built only from what's already there:

- **Layout:** `PageHead`, `Card`, `Field`, `Input`, `Select`, `Textarea`, `Pill`, `Alert` and `Empty` from `src/components/ui.tsx`; the rounded pill tab row from the Purchases page; the `repeat(auto-fill,minmax(220px,1fr))` card grid.
- **Pictures:** every customer device, ticket, tool and expense shows a photo or a category drawing. New drawings (phone, tablet, desktop, tool, receipt) go into `src/components/art.tsx` in the same line style as the others.
- **Colour means status only.** Tickets reuse the existing tones: blue while waiting on someone else, amber while on the bench, green when ready, red when it can't be fixed, grey when closed.
- **Money as shapes:** bars and rings with the figure beside them, drawn in SVG the way the cost-split and profit bars are now. No chart library.
- **Detail pages** follow the item page: a picture, a journey bar for status, cards down the side, and a timeline.
- **Printing** follows `/labels/print`.
- **Mock-ups first:** before 5.4 and 5.5 are built, the Storefront, customer, ticket, receipt and Budget screens get added to `docs/mockups.html` for sign-off.

## 5.1 Simpler pipeline board

**What changes**
- Remove the In stock and For parts lanes. `ITEM_LANES` in `src/lib/pipeline.ts` becomes Received and Testing, so the board runs Ordered → In transit → To receive → Received → Testing.
- Remove the dollar totals from every lane header: the total on order lanes and the value bar on item lanes. Lanes keep their card count.
- Keep the price on each card: the order total on purchase cards and the cost on item cards, so you can still see what to deal with first.

**Finishing an item off the board**
- Each item card's Move menu still offers In stock and For parts.
- A slim "Done" strip at the end of the board has two drop targets, In stock and For parts. They show no cards, only a count that links to `/items?status=…`.
- Testing still moves items on as it does now.

**Files:** `src/lib/pipeline.ts`, `src/app/(app)/pipeline/page.tsx`, `board.tsx`, `actions.ts` (the allowed target statuses stay the same). The Home page pipeline strip keeps all its counts.

## 5.2 Search on every page and record

**One search module**

`src/lib/search.ts` takes the place of the item and location queries in `/api/search`. Each record type gets a small searcher that returns the same `Hit` shape (`kind`, `href`, `title`, `sub`, `art`, `photo`), with a cap for each type.

| Record | Searchable fields |
|---|---|
| Item | tag, name, brand, model, part number, serial, notes, category name, Model name |
| Purchase order | PO number, marketplace order number, seller, notes, line descriptions, tracking numbers |
| Customer (5.4) | customer code, name, phone, email, notes |
| Device (5.4) | serial, IMEI, brand, model, colour, owner's name |
| Repair ticket (5.4) | ticket code, issue, customer name, device |
| Tool (5.3) | tool code, name, brand, serial |
| Expense (5.5) | vendor, description |
| Location, Model, Checklist | name, code, model number |

**Behaviour**
- **Exact codes jump straight to the record:** `PO-0007`, a marketplace order number, a tracking number, an item tag, a ticket code or a customer code.
- **Phone numbers match on digits only,** so "(555) 123-4567", "5551234567" and "123-4567" all find the customer. Customers get a stored digits-only `phone_digits` column with an index for this.
- **Results are grouped by type** in the ⌘K palette, with a heading and icon for each group. Optional prefixes narrow the search: `po:`, `c:` (customers), `t:` (tickets), `d:` (devices).
- **List pages get their own search box,** a `?q=` filter like Items has: Purchases, Customers, Tickets, Tools and the Budget ledger.
- **Matching:** parameterised `LIKE` (as `listItems` does now) with indexes on the code columns. That's plenty at this scale (tens of thousands of rows). SQLite FTS5 can come later if it gets slow.

**Privacy:** customer searches would put names and phone numbers in the query string, and so in Caddy's access log. The palette and the Storefront search therefore send customer lookups as a `POST` body. The `?q=` filter on list pages leaves customer fields out.

**Tests:** prefix parsing, phone normalisation, exact-code detection, and that `%` and `_` stay parameterised.

## 5.3 Purchase line types and a tool register

**Schema**

`purchase_line.kind` takes one of these values (default `stock`):

| Kind | On receiving | Counted in Budget as |
|---|---|---|
| `stock` | Items to resell, as now | Inventory purchases |
| `part` | Items in a "Repair parts" category, In stock, and reserved for a ticket if the line names one | Repair parts |
| `tool` | A **Tool** record (no Item) | Tools and equipment |
| `supply` | Nothing; marked received | Supplies and consumables |

- `purchase_line.ticket_id` (nullable, added in 5.4) links a part to the repair it's for.
- A new **`tool`** table: code `TL-0001`, name, brand, serial, cost (landed, from the line), purchase line, location, photo, notes, retired date.
- `MARKETPLACES` gains `amazon`, `aliexpress` and `supplier`, for parts and tool buying.
- Shipping, fees and tax are still split across every line, whatever its kind.

**UI**
- **Purchase form:** a Kind select on each line next to Category, with Stock as the default.
- **Receiving:** tool lines say "Becomes a tool". Supply lines only need a tick.
- **Purchases page:** a new "Tools & supplies" tab.
- **`/tools`:** a card grid of tools with photos, each with its own page (the item page's layout without the selling and testing cards) and a printable label. Tool labels print through `/labels/print?tools=` and resolve through `/s/TL-…`.

**Tests:** receiving a mixed order (stock, part, tool, supply) adds up to the order total exactly. Supply lines create nothing.

## 5.4 Storefront

A walk-in desk: find or add the customer, find or add their device, open a repair ticket, and print a receipt with a QR code.

### Data

| Table | Key fields |
|---|---|
| `customer` | code `CU-0001`, name, phone, phone_digits, email, address, preferred contact, notes, created_at |
| `device` | customer_id, kind (art), brand, model, serial, IMEI, colour, notes |
| `repair_ticket` | code `RT-0001`, customer_id, device_id, status, issue, condition at intake, accessories left, estimate, approved_at, promised_by, labour, deposit, warranty days, resolution notes, timestamps |
| `ticket_part` | ticket_id, item_id (a part taken from stock), description, cost (from the item), price charged |
| `ticket_payment` | ticket_id, amount, method (cash, card, other), kind (deposit, payment, refund), at |
| `ticket_event` | the ticket's timeline, same shape as `event` |
| `photo.ticket_id` | intake photos showing the condition at drop-off |
| `setting` | key/value for the shop name, address, phone, receipt terms and default warranty, edited at `/settings/shop` (Owner) |

**Codes:** item tags match `TAG_RE`, a broad `ANY-123` pattern. `/s/[code]` and the scanner therefore check `RT-`, `CU-` and `TL-` before item tags, and setup refuses those three as an item tag prefix.

**Ticket statuses:**

| Status | Colour |
|---|---|
| Checked in | grey |
| Diagnosing | amber |
| Waiting on customer (quote sent) | blue |
| Waiting on parts | blue |
| Repairing | amber |
| Ready for pickup | green |
| Collected | grey |
| Can't repair | red |
| Cancelled | grey |

### Screens

**`/store`, the Storefront (in the nav after Home)**
- A large search box at the top. It finds customers by name, phone, email or code, devices by serial or IMEI, and tickets by code.
- Each result is a customer card with their device thumbnails and any open ticket.
- **If nothing matches, an "Add new customer" button appears,** pre-filled from what was typed: digits go into Phone, `@` text into Email, anything else into Name.
- Below the search, open tickets are shown as a board by status, like the pipeline's card lanes. Each card shows the device drawing or photo, the customer, days in the shop and the promised date. Overdue promised dates get the amber Pill.

**`/store/customers/[code]`**
- A contact card (editable), with tap-to-call and tap-to-mail links.
- A Devices grid. A device search filters it, and **an "Add device" button appears when nothing matches**, pre-filled the same way.
- Ticket history: every ticket, its status and what it was charged.
- Totals: lifetime spent and the number of repairs.
- "New ticket" on each device card.

**`/store/tickets/new?customer=…&device=…`**
- An intake form, one card per step: the issue, the condition with intake photos (the existing camera and upload path), accessories left, estimate, deposit taken and promised date.
- Saving prints the receipt.

**`/store/tickets/[code]`**
- A status journey bar with one-tap moves to the next status.
- A Parts card:
  - Add from stock, which searches In stock Items in the Repair parts category.
  - "Order part", which opens `/purchases/new?ticket=RT-0001` with a `part` line linked to this ticket and moves the ticket to Waiting on parts.
- When that order is received, the part is reserved for the ticket, and the ticket and the Storefront board show "Part arrived".
- Using a part changes its Item to a new **Used in repair** status. It leaves stock, and its cost goes to the ticket.
- A Labour and charges card: the job total (parts price plus labour), less payments, with the balance due as a bar.
- A Payments card: take a deposit or payment, or give a refund.
- Timeline, notes, and buttons to print the receipt and the device tag.

**`/store/tickets/[code]/receipt`**
- A printable receipt, 80 mm wide for thermal receipt printers. It also prints cleanly on Letter paper.
- It shows the shop details, ticket code, date, customer name and phone, the device and serial, the issue, accessories left, the estimate, the deposit paid, the promised date, the terms and warranty, and a QR code for `${baseURL}/s/RT-0001`.
- A second option prints the existing 62 × 29 mm label to stick on the device.

**Scanning:** scanning a ticket's QR code (on the receipt or the device tag) on `/scan` or with a phone camera opens the ticket. A returning customer hands over the receipt and the ticket opens straight away.

### Roles and security

- Owner and Editor can do everything in the Storefront.
- Viewers can see tickets and devices, but customers' phone numbers, emails and addresses are hidden from them.
- Only the Owner can delete a customer. Deleting one anonymises it (the name becomes "Deleted customer" and the contact fields are cleared) and keeps the tickets for the books. It's written to the audit log.
- The audit log also records ticket creation, status changes, payments, refunds and customer edits.
- Customer data is in no CSV export except a new Owner-only customers export, which is audited and defuses formulas.
- **Device passcodes are not stored** (see open questions).
- `SECURITY-DESIGN.md` gets a "Customer data" section: what's kept, who sees it, deletion, and keeping it out of URLs and logs.

**Tests:**
- ticket totals and balance due
- allowed status moves
- part reservation on receiving
- a part used in a repair leaving the stock value
- anonymising a customer
- prefilling "Add new customer" from what was typed

## 5.5 Budget

`/budget` (Owner and Editor) works on a **cash basis:** what came in and went out, and when. Profit per item and per order stays where it is, on those pages.

**Money in**
- Item sales: the sale price less fees and postage, on the sold date.
- Repair payments, less refunds, on the payment date.

**Money out**
- Purchase orders by line kind (stock, repair parts, tools, supplies), each line with its share of shipping, fees and tax, on the order date. Cancelled orders don't count.
- **Expenses:** a new `expense` table for spending that doesn't come through a purchase order. It holds the date, vendor, description, category, amount, payment method, notes and an optional receipt photo. The categories are:
  - Rent and utilities
  - Software and subscriptions
  - Shipping supplies
  - Marketplace and payment fees
  - Tools
  - Other

**Screens**
- **Period picker:** pill tabs for This month, Last month, This quarter, This year and Custom.
- **Summary row:** money in, money out and net, each with a ring or bar.
- **Last 12 months:** paired in and out bars for each month, with the figures beside them.
- **Breakdowns:** spending by kind and category, and income by source (resale or repair, and by marketplace), as horizontal bars.
- **Monthly limits:** a `budget_target` table sets an optional limit for each spending category. Each shows as a progress bar, amber at 80% and red when over.
- **Ledger:** every money-in and money-out row for the period in one list, with search, a kind filter, links back to the item, order, ticket or expense, and a CSV export (Owner and Editor, audited).
- **"Add expense"** opens a short form with the same fields and layout as the purchase form header.

**Tests:**
- Period sums match the ledger rows.
- Allocated shipping lands on the right line kind, and the total matches the order total.
- Refunds reduce income.
- Cancelled orders are left out.

## Working practice for each PR

- Schema change, then `npm run db:generate`. One migration for each PR (`0004_…` onwards).
- Server actions start with `assertUser(role)`, validate with Zod and write to the audit log.
- `npm run seed:demo` gains sample customers, devices, tickets, tools and expenses.
- Before each PR: `npm run lint && npm run typecheck && npm test && npm run build`, a browser pass at desktop and 375 px, and updates to `STATUS.md` and `PLAN.md`.

## Open questions (defaults shown)

1. **Device passcodes.** Default: not stored. The intake form has a "Customer will unlock when needed" tick box. The alternative is storing them encrypted, the way TOTP secrets are, shown only to Owner and Editor, and deleted when the ticket closes.
2. **Customer-facing status page.** **Decided: built** (see `SECURITY-DESIGN.md`, "Repair status page"). The original default was none. The receipt QR code opens the ticket for staff only, after sign-in, which keeps TIMS closed by default. The alternative is a public read-only status page behind a long random token. That would need its own threat model.
3. **Sales tax on repairs.** Default: none. Charges are recorded as totals. The alternative is a tax rate in shop settings, with tax shown on receipts and a "Sales tax collected" line in Budget.
4. **Receipt printer.** Default: 80 mm thermal, with a Letter layout as a fallback. Tell me if you use a different printer.
5. **Budget access.** Default: Owner and Editor. Viewers don't see it.

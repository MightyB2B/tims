# TIMS plan

## Core idea

InvenTree splits a **Part** (the definition) from a **Stock Item** (the physical unit), then adds BOMs, builds and variants on top. That suits a factory. Second-hand hardware is the opposite: you buy one unit at a time, and each unit has its own condition and history.

TIMS makes the physical unit the main record:

- **Item**: one physical thing, with a tag (`TIMS-00042`), photos, status, test result, location, cost basis and an optional parent.
- **Model** (optional): reusable reference such as "Nintendo Wii RVL-001", holding specs, a photo, a test checklist and a part-out template. You never need a Model before receiving something.

| You want to… | InvenTree | TIMS |
|---|---|---|
| Log a console you bought | Create a Part, then a Stock Item | Receive it, and it becomes an Item |
| Pull the drive out | Build order or manual stock edits | "Part out", then tick the drive |
| See where a chip came from | Not tracked | Its parent chain, on its page |
| Know what you paid for it | Purchase price per stock item | Cost basis that flows down to children |
| Find it on the shelf | Stock location | Scan the bin's QR label |

## Lifecycle

`Ordered → In transit → Received → Testing → In stock | For parts → Parted out · Sold · Scrapped`

The test result is a separate field: Untested, Working, Partial or Dead. There's also an optional cosmetic grade from A to D. "Kept" (part of your own collection) is a flag, not a status.

## Workflows

**Buy (purchase order)**
1. Pick the marketplace and seller.
2. Paste the listing URL and order number.
3. Add a line for each thing bought. Record the shipping, buyer-protection fee and tax.
4. Paste the tracking number. TIMS detects the carrier and checks USPS, UPS or FedEx every few hours. Once a parcel is delivered, its order moves to *Ready to receive*.

**Receive**
1. Tick each line as it arrives. Every line becomes an Item, and a lot line can become several.
2. Shipping and fees are split across the lines by price to give each Item its landed cost.
3. Take arrival photos and print labels.

**Test**
1. Received Items wait in the testing queue.
2. A test run uses the checklist from the Item's Model or category. On a phone, each step gets the full screen: a photo, one question, and Pass, Fail or Skip.
3. A failed Item can be marked *For parts* in one click.

**Store**
1. Locations are places that stay put (room, shelving unit, shelf, drawer, area) or boxes that move (box, bin, tote, bag). Boxes can sit anywhere, including the top level or inside another box, and anything can be moved with everything in it. Nesting stops at 12 levels.
2. Every location and Item gets a QR label.
3. To move things, scan a bin and then scan the Items going into it.

**Part out**
1. Open an Item and choose **Part out**.
2. The Model's template suggests parts. ICs are added by part number and chip marking.
3. Enter a rough value for each part, and the parent's cost basis is split in proportion.
4. Each child gets its own tag and inherits the parent's history. The parent's status becomes *Parted out*. Children can be parted out again.

**Sell (later)**
- Record the listing link, asking price, sale price, fees and postage.
- See profit per Item, rolled up to the original purchase.

## Data model

| Table | Key fields |
|---|---|
| Item | tag, name, model_id, parent_id, status, test_result, grade, location_id, cost_basis, serial, quantity, notes |
| Model | brand, name, model_number, category_id, specs (JSON), test_template_id, part_template (JSON) |
| Category | name, parent_id, default_test_template_id |
| PurchaseOrder | number, marketplace, seller, order_ref, url, ordered_at, shipping, fees, tax, status |
| PurchaseLine | po_id, description, price, qty, received_qty, allocated_cost |
| Shipment | po_id, carrier, tracking_number, status, eta, last_checked, events (JSON) |
| Location | name, kind, parent_id, code, layout (loose or rows), columns, sort, notes, photo_id |
| TestTemplate / TestRun | steps; for each run: item_id, date, step results, result, notes |
| Event | item_id, type, at, data. Drives the timeline and undo. |
| Photo | owner type and id, file, caption |
| User | username, password hash (Argon2id), role (Owner, Editor or Viewer), two-step settings, passkeys, disabled flag |
| Session / Invite | Server-side sessions; single-use invite and reset links |
| AuditLog | who, what, when, IP address, for sign-ins, user changes, exports and deletions |

## Login and users

- **Accounts:** no public sign-up and no default password. The first start prints a one-time setup link for creating the Owner. Everyone else joins through an invite link that expires in 48 hours.
- **Roles:** Owner (everything, including users and settings), Editor (changes inventory) and Viewer (read only).
- **Passwords:** follow NIST SP 800-63B-4. The minimum is 15 characters, or 8 with two-step sign-in on. They're checked against an offline list of breached passwords and stored with Argon2id.
- **Two-step sign-in:** TOTP with backup codes, and passkeys. Required for the Owner.
- **Login screen:** one generic error message, rate limits that slow attackers down without locking accounts, and alerts on bursts of failures.
- **Sessions:** HttpOnly `__Host-` cookies, rotated at sign-in, with a 24-hour idle limit and a 30-day maximum. Users can see their devices and sign out everywhere. Sensitive actions ask for the password again.

The full design and its mapping to the OWASP Top 10:2025 are in [`SECURITY-DESIGN.md`](SECURITY-DESIGN.md).

## Design rules

1. **Show a picture on everything.** When there's no photo, use a drawing for the Item's category.
2. **Default to cards.** Board, Gallery and List views are all available. List is for bulk edits.
3. **Colour means status, nothing else:** green working, amber testing, red failed, blue in transit.
4. **Show money as shapes,** such as bars and rings, with the exact figure beside them.
5. **Make places look like places:** draw shelving as rows and everything else as loose cards, each with a photo or drawing and thumbnails of what's in it.
6. **Build for the bench:** big tap targets, photo capture first, and one question per screen.

## Phases

1. Items, locations, labels, sign-in (two-step sign-in, passkeys, roles), security headers and Docker deployment
2. Purchases, receiving, pipeline board and carrier tracking
3. Testing and part-out
4. Dashboard, phone scanning, selling and export

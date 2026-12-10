import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { LOCATION_KINDS, LOCATION_LAYOUTS } from "../lib/location-kinds";

const ts = (name: string) => integer(name, { mode: "timestamp_ms" });
const bool = (name: string) => integer(name, { mode: "boolean" });
const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

/* ───────────── Better Auth tables (shape required by better-auth 1.7 + username, twoFactor, passkey) ───────────── */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(), // synthetic (<username>@users.tims.invalid); TIMS stores no real email
  emailVerified: bool("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: ts("created_at").notNull().default(now),
  updatedAt: ts("updated_at").notNull().default(now),
  username: text("username").unique(),
  displayUsername: text("display_username"),
  twoFactorEnabled: bool("two_factor_enabled").default(false),
  role: text("role", { enum: ["owner", "editor", "viewer"] }).notNull().default("viewer"),
  disabled: bool("disabled").notNull().default(false),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: ts("created_at").notNull().default(now),
  updatedAt: ts("updated_at").notNull().default(now),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().default(now),
  updatedAt: ts("updated_at").notNull().default(now),
});

export const twoFactor = sqliteTable("two_factor", {
  id: text("id").primaryKey(),
  secret: text("secret").notNull(),
  backupCodes: text("backup_codes").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  verified: bool("verified"),
  failedVerificationCount: integer("failed_verification_count"),
  lockedUntil: ts("locked_until"),
});

export const passkey = sqliteTable("passkey", {
  id: text("id").primaryKey(),
  name: text("name"),
  publicKey: text("public_key").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  credentialID: text("credential_id").notNull(),
  counter: integer("counter").notNull(),
  deviceType: text("device_type").notNull(),
  backedUp: bool("backed_up").notNull(),
  transports: text("transports"),
  createdAt: ts("created_at"),
  aaguid: text("aaguid"),
});

export const rateLimit = sqliteTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: integer("last_request").notNull(),
});

/* ───────────── TIMS security tables ───────────── */

/** Single-use invite links. Only the SHA-256 of the token is stored. */
export const invite = sqliteTable("invite", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tokenHash: text("token_hash").notNull().unique(),
  role: text("role", { enum: ["owner", "editor", "viewer"] }).notNull(),
  note: text("note"),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().default(now),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  usedBy: text("used_by").references(() => user.id, { onDelete: "set null" }),
  kind: text("kind", { enum: ["invite", "reset", "setup"] }).notNull().default("invite"),
  /** For reset links: the user whose password is being reset. */
  targetUserId: text("target_user_id").references(() => user.id, { onDelete: "cascade" }),
});

/** Per-account failed sign-in tracking for growing delays (no hard lockout). */
export const loginThrottle = sqliteTable("login_throttle", {
  key: text("key").primaryKey(), // lower-cased username
  failures: integer("failures").notNull().default(0),
  lastFailureAt: integer("last_failure_at").notNull().default(0),
});

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: ts("at").notNull().default(now),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    actor: text("actor"), // username at the time, kept if the user is deleted
    action: text("action").notNull(),
    target: text("target"),
    ip: text("ip"),
    detail: text("detail"), // JSON, never secrets
  },
  (t) => [index("audit_at_idx").on(t.at), index("audit_action_idx").on(t.action)],
);

/* ───────────── Inventory ───────────── */

export const ITEM_STATUSES = [
  "ordered", "in_transit", "received", "testing", "in_stock", "for_parts", "parted_out", "listed", "sold", "scrapped", "used",
] as const;
export const TEST_RESULTS = ["untested", "working", "partial", "dead"] as const;
export const ART_KINDS = ["console", "console_dark", "handheld", "laptop", "board", "drive", "psu", "chip", "module", "shell", "box", "tool", "phone", "tablet"] as const;
export { BOX_KINDS, LOCATION_KINDS, LOCATION_LAYOUTS, PLACE_KINDS } from "../lib/location-kinds";

/** A test checklist. steps is JSON: { q: string; hint?: string }[]. */
export const testTemplate = sqliteTable("test_template", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  steps: text("steps").notNull().default("[]"),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().default(now),
  updatedAt: ts("updated_at").notNull().default(now),
});

export const category = sqliteTable("category", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  parentId: integer("parent_id").references((): AnySQLiteColumn => category.id, { onDelete: "set null" }),
  art: text("art", { enum: ART_KINDS }).notNull().default("box"),
  /** Checklist used for items in this category when their Model has none. */
  testTemplateId: integer("test_template_id").references(() => testTemplate.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().default(now),
});

/**
 * A reusable reference such as "Nintendo Wii RVL-001". Optional: nothing needs a Model.
 * parts is JSON: { name; kind: "part" | "ic"; categoryId: number | null; valueCents: number }[],
 * the part-out wizard's suggestions.
 */
export const model = sqliteTable(
  "model",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    brand: text("brand"),
    name: text("name").notNull(),
    modelNumber: text("model_number"),
    categoryId: integer("category_id").references(() => category.id, { onDelete: "set null" }),
    testTemplateId: integer("test_template_id").references(() => testTemplate.id, { onDelete: "set null" }),
    parts: text("parts").notNull().default("[]"),
    notes: text("notes"),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [index("model_category_idx").on(t.categoryId)],
);

export const location = sqliteTable(
  "location",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    code: text("code").notNull().unique(), // label code, e.g. L-0007
    name: text("name").notNull(),
    kind: text("kind", { enum: LOCATION_KINDS }).notNull().default("other"),
    parentId: integer("parent_id").references((): AnySQLiteColumn => location.id, { onDelete: "restrict" }),
    layout: text("layout", { enum: LOCATION_LAYOUTS }).notNull().default("loose"),
    columns: integer("columns").notNull().default(4), // boxes to a row when layout is "rows"
    sort: integer("sort").notNull().default(0),
    notes: text("notes"),
    photoId: text("photo_id"), // what the place or box looks like

    createdAt: ts("created_at").notNull().default(now),
  },
  (t) => [index("location_parent_idx").on(t.parentId)],
);

export const item = sqliteTable(
  "item",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tag: text("tag").notNull(),
    name: text("name").notNull(),
    brand: text("brand"),
    model: text("model"),
    partNumber: text("part_number"),
    serial: text("serial"),
    notes: text("notes"),
    categoryId: integer("category_id").references(() => category.id, { onDelete: "set null" }),
    modelId: integer("model_id").references(() => model.id, { onDelete: "set null" }),
    parentId: integer("parent_id").references((): AnySQLiteColumn => item.id, { onDelete: "restrict" }),
    locationId: integer("location_id").references(() => location.id, { onDelete: "set null" }),
    status: text("status", { enum: ITEM_STATUSES }).notNull().default("in_stock"),
    testResult: text("test_result", { enum: TEST_RESULTS }).notNull().default("untested"),
    grade: text("grade", { enum: ["A", "B", "C", "D"] }),
    kept: bool("kept").notNull().default(false),
    /** Bought as a part for repair jobs, not to resell. */
    repairPart: bool("repair_part").notNull().default(false),
    quantity: integer("quantity").notNull().default(1),
    costCents: integer("cost_cents").notNull().default(0),
    coverPhotoId: text("cover_photo_id"),
    /** Selling: the listing link is stored and shown, never fetched by the server. */
    listingUrl: text("listing_url"),
    askingCents: integer("asking_cents"),
    soldCents: integer("sold_cents"),
    saleFeesCents: integer("sale_fees_cents"),
    postageCents: integer("postage_cents"),
    soldOn: text("sold_on"), // a MARKETPLACES value
    soldAt: ts("sold_at"),
    /** The purchase order line this item was received from, if any. */
    purchaseLineId: integer("purchase_line_id").references((): AnySQLiteColumn => purchaseLine.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("item_tag_uq").on(t.tag),
    index("item_parent_idx").on(t.parentId),
    index("item_location_idx").on(t.locationId),
    index("item_status_idx").on(t.status),
    index("item_purchase_line_idx").on(t.purchaseLineId),
    index("item_model_idx").on(t.modelId),
    index("item_sold_at_idx").on(t.soldAt),
  ],
);

export const photo = sqliteTable(
  "photo",
  {
    id: text("id").primaryKey(), // random UUID, also the file name
    itemId: integer("item_id").references(() => item.id, { onDelete: "cascade" }),
    locationId: integer("location_id").references(() => location.id, { onDelete: "cascade" }),
    toolId: integer("tool_id").references((): AnySQLiteColumn => tool.id, { onDelete: "cascade" }),
    /** Intake photos: the device's condition when it was dropped off. */
    ticketId: integer("ticket_id").references((): AnySQLiteColumn => repairTicket.id, { onDelete: "cascade" }),
    /** A scanned or photographed receipt for an expense. */
    expenseId: integer("expense_id").references((): AnySQLiteColumn => expense.id, { onDelete: "cascade" }),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    caption: text("caption"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().default(now),
  },
  (t) => [index("photo_item_idx").on(t.itemId), index("photo_location_idx").on(t.locationId), index("photo_tool_idx").on(t.toolId), index("photo_ticket_idx").on(t.ticketId), index("photo_expense_idx").on(t.expenseId)],
);

/** Item history: drives the timeline and, later, undo. */
export const event = sqliteTable(
  "event",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    itemId: integer("item_id").notNull().references(() => item.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    message: text("message").notNull(),
    data: text("data"),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    at: ts("at").notNull().default(now),
  },
  (t) => [index("event_item_idx").on(t.itemId)],
);

export const STEP_RESULTS = ["pass", "fail", "skip"] as const;

/**
 * One test of one item. steps is a JSON snapshot of the checklist with the answers:
 * { q; hint?; result: "pass" | "fail" | "skip" | null; note?: string }[], so editing the
 * template later never changes a past run. result and finishedAt are set when it's finished.
 */
export const testRun = sqliteTable(
  "test_run",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    itemId: integer("item_id").notNull().references(() => item.id, { onDelete: "cascade" }),
    templateId: integer("template_id").references(() => testTemplate.id, { onDelete: "set null" }),
    templateName: text("template_name"),
    steps: text("steps").notNull().default("[]"),
    result: text("result", { enum: TEST_RESULTS }),
    notes: text("notes"),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    startedAt: ts("started_at").notNull().default(now),
    finishedAt: ts("finished_at"),
  },
  (t) => [index("test_run_item_idx").on(t.itemId)],
);

export const counter = sqliteTable("counter", {
  name: text("name").primaryKey(),
  value: integer("value").notNull().default(0),
});

/* ───────────── Purchasing ───────────── */

export const MARKETPLACES = ["ebay", "vinted", "facebook", "whatnot", "mercari", "amazon", "aliexpress", "supplier", "local", "other"] as const;
/**
 * What a purchase line is for. stock: things to resell (become Items). part: parts for repair jobs
 * (become Items flagged as repair parts). tool: equipment for the bench (becomes a Tool). supply:
 * consumables such as solder or flux (nothing to track, only the spend).
 */
export const LINE_KINDS = ["stock", "part", "tool", "supply"] as const;
/** ordered → in_transit → ready (delivered) → partial → received. cancelled is set by hand. */
export const PO_STATUSES = ["ordered", "in_transit", "ready", "partial", "received", "cancelled"] as const;
export const CARRIERS = ["usps", "ups", "fedex", "other"] as const;
export const SHIPMENT_STATUSES = ["unknown", "pre_transit", "in_transit", "out_for_delivery", "delivered", "exception"] as const;

export const purchaseOrder = sqliteTable(
  "purchase_order",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    number: text("number").notNull(), // PO-0007
    marketplace: text("marketplace", { enum: MARKETPLACES }).notNull().default("ebay"),
    seller: text("seller"),
    orderRef: text("order_ref"), // the marketplace's order number
    url: text("url"), // listing link: stored and shown, never fetched by the server
    orderedAt: ts("ordered_at").notNull().default(now),
    shippingCents: integer("shipping_cents").notNull().default(0),
    feesCents: integer("fees_cents").notNull().default(0), // buyer-protection and other fees
    taxCents: integer("tax_cents").notNull().default(0),
    status: text("status", { enum: PO_STATUSES }).notNull().default("ordered"),
    notes: text("notes"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [uniqueIndex("po_number_uq").on(t.number), index("po_status_idx").on(t.status)],
);

export const purchaseLine = sqliteTable(
  "purchase_line",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    poId: integer("po_id").notNull().references(() => purchaseOrder.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    kind: text("kind", { enum: LINE_KINDS }).notNull().default("stock"),
    categoryId: integer("category_id").references(() => category.id, { onDelete: "set null" }),
    qty: integer("qty").notNull().default(1),
    unitPriceCents: integer("unit_price_cents").notNull().default(0),
    receivedQty: integer("received_qty").notNull().default(0),
    /** For repair parts bought for one job: the ticket they're reserved for when they arrive. */
    ticketId: integer("ticket_id").references((): AnySQLiteColumn => repairTicket.id, { onDelete: "set null" }),
    /** This line's share of the order's shipping, fees and tax. */
    allocatedCents: integer("allocated_cents").notNull().default(0),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [index("line_po_idx").on(t.poId)],
);

export const shipment = sqliteTable(
  "shipment",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    poId: integer("po_id").notNull().references(() => purchaseOrder.id, { onDelete: "cascade" }),
    carrier: text("carrier", { enum: CARRIERS }).notNull().default("other"),
    trackingNumber: text("tracking_number").notNull(),
    status: text("status", { enum: SHIPMENT_STATUSES }).notNull().default("unknown"),
    statusText: text("status_text"),
    eta: ts("eta"),
    deliveredAt: ts("delivered_at"),
    /** JSON array of { at, text, place }, newest first, as last reported by the carrier. */
    events: text("events"),
    lastCheckedAt: ts("last_checked_at"),
    lastError: text("last_error"),
    /** Set when someone changes the status by hand; the poller then leaves it alone. */
    manual: bool("manual").notNull().default(false),
    createdAt: ts("created_at").notNull().default(now),
  },
  (t) => [index("shipment_po_idx").on(t.poId), index("shipment_status_idx").on(t.status)],
);

/* ───────────── Tools ───────────── */

/** Equipment for the bench (soldering station, scope, hot air). Bought on a purchase order or added by hand. */
export const tool = sqliteTable(
  "tool",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    code: text("code").notNull(), // TL-0001
    name: text("name").notNull(),
    brand: text("brand"),
    serial: text("serial"),
    notes: text("notes"),
    quantity: integer("quantity").notNull().default(1),
    costCents: integer("cost_cents").notNull().default(0),
    acquiredAt: ts("acquired_at").notNull().default(now),
    purchaseLineId: integer("purchase_line_id").references(() => purchaseLine.id, { onDelete: "set null" }),
    locationId: integer("location_id").references(() => location.id, { onDelete: "set null" }),
    coverPhotoId: text("cover_photo_id"),
    retiredAt: ts("retired_at"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [uniqueIndex("tool_code_uq").on(t.code), index("tool_purchase_line_idx").on(t.purchaseLineId)],
);

/* ───────────── Storefront ───────────── */

/** How a customer prefers to hear from you. */
export const CONTACT_PREFS = ["phone", "text", "email"] as const;
/** What a customer's device is, which picks its drawing. */
export const DEVICE_KINDS = ["phone", "tablet", "laptop", "console", "handheld", "other"] as const;
/**
 * A repair ticket's life: checked in → diagnosing → waiting on the customer's go-ahead or on parts →
 * repairing → ready → collected. Can't repair and cancelled also close it.
 */
export const TICKET_STATUSES = ["checked_in", "diagnosing", "waiting_customer", "waiting_parts", "repairing", "ready", "collected", "unrepairable", "cancelled"] as const;
export const PAYMENT_KINDS = ["deposit", "payment", "refund"] as const;
export const PAYMENT_METHODS = ["cash", "card", "other"] as const;

/**
 * A repair customer. Contact details are personal data: they're shown only to Owners and Editors,
 * kept out of URLs, and cleared (not just hidden) when the Owner deletes the customer.
 */
export const customer = sqliteTable(
  "customer",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    code: text("code").notNull(), // CU-0001
    name: text("name").notNull(),
    phone: text("phone"),
    /** Digits only, so any way of typing the number finds it. */
    phoneDigits: text("phone_digits"),
    email: text("email"),
    address: text("address"),
    contactPref: text("contact_pref", { enum: CONTACT_PREFS }).notNull().default("phone"),
    notes: text("notes"),
    anonymizedAt: ts("anonymized_at"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [uniqueIndex("customer_code_uq").on(t.code), index("customer_phone_idx").on(t.phoneDigits), index("customer_name_idx").on(t.name)],
);

export const device = sqliteTable(
  "device",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    customerId: integer("customer_id").notNull().references(() => customer.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: DEVICE_KINDS }).notNull().default("phone"),
    brand: text("brand"),
    model: text("model").notNull(),
    serial: text("serial"),
    imei: text("imei"),
    color: text("color"),
    notes: text("notes"),
    createdAt: ts("created_at").notNull().default(now),
  },
  (t) => [index("device_customer_idx").on(t.customerId), index("device_serial_idx").on(t.serial), index("device_imei_idx").on(t.imei)],
);

export const repairTicket = sqliteTable(
  "repair_ticket",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    code: text("code").notNull(), // RT-0001
    customerId: integer("customer_id").notNull().references(() => customer.id, { onDelete: "restrict" }),
    deviceId: integer("device_id").notNull().references(() => device.id, { onDelete: "restrict" }),
    status: text("status", { enum: TICKET_STATUSES }).notNull().default("checked_in"),
    issue: text("issue").notNull(),
    condition: text("condition"),
    accessories: text("accessories"),
    /** Device passcodes are never stored. This records whether the customer will unlock it when asked. */
    customerUnlocks: bool("customer_unlocks").notNull().default(true),
    estimateCents: integer("estimate_cents"),
    labourCents: integer("labour_cents").notNull().default(0),
    promisedAt: ts("promised_at"),
    warrantyDays: integer("warranty_days").notNull().default(30),
    resolution: text("resolution"),
    readyAt: ts("ready_at"),
    closedAt: ts("closed_at"),
    /**
     * The customer's status page link (/r/TOKEN) is an HMAC of this random nonce with the server secret.
     * Only the token's SHA-256 hash is stored, for lookup. A new nonce resets the link.
     */
    statusNonce: text("status_nonce"),
    statusTokenHash: text("status_token_hash"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [uniqueIndex("ticket_code_uq").on(t.code), uniqueIndex("ticket_status_token_uq").on(t.statusTokenHash), index("ticket_customer_idx").on(t.customerId), index("ticket_device_idx").on(t.deviceId), index("ticket_status_idx").on(t.status)],
);

/** A part used on a job: an Item taken from stock (its cost moves to the job) or a free-text line. */
export const ticketPart = sqliteTable(
  "ticket_part",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ticketId: integer("ticket_id").notNull().references(() => repairTicket.id, { onDelete: "cascade" }),
    itemId: integer("item_id").references(() => item.id, { onDelete: "set null" }),
    description: text("description").notNull(),
    costCents: integer("cost_cents").notNull().default(0),
    priceCents: integer("price_cents").notNull().default(0),
    createdAt: ts("created_at").notNull().default(now),
  },
  (t) => [index("ticket_part_ticket_idx").on(t.ticketId), index("ticket_part_item_idx").on(t.itemId)],
);

export const ticketPayment = sqliteTable(
  "ticket_payment",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ticketId: integer("ticket_id").notNull().references(() => repairTicket.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: PAYMENT_KINDS }).notNull(),
    method: text("method", { enum: PAYMENT_METHODS }).notNull().default("card"),
    amountCents: integer("amount_cents").notNull(),
    at: ts("at").notNull().default(now),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [index("ticket_payment_ticket_idx").on(t.ticketId), index("ticket_payment_at_idx").on(t.at)],
);

/** A ticket's timeline, like an item's. */
export const ticketEvent = sqliteTable(
  "ticket_event",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ticketId: integer("ticket_id").notNull().references(() => repairTicket.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    message: text("message").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    at: ts("at").notNull().default(now),
  },
  (t) => [index("ticket_event_ticket_idx").on(t.ticketId)],
);

/** Small key/value settings, such as the shop details printed on receipts. */
export const setting = sqliteTable("setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: ts("updated_at").notNull().default(now),
});

/* ───────────── Budget ───────────── */

/**
 * Where spending goes. Purchase lines land in the bucket of their kind (stock, part, tool, supply);
 * expenses pick one of these. A tool bought as an expense shares the Tools bucket with tool lines.
 */
export const EXPENSE_CATEGORIES = ["rent", "software", "shipping", "fees", "tool", "other"] as const;
export const BUDGET_BUCKETS = ["stock", "part", "tool", "supply", "rent", "software", "shipping", "fees", "other"] as const;
export const EXPENSE_METHODS = ["card", "cash", "bank", "other"] as const;

/** Spending that doesn't come through a purchase order: rent, subscriptions, postage supplies, fees. */
export const expense = sqliteTable(
  "expense",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    spentAt: ts("spent_at").notNull(),
    vendor: text("vendor").notNull(),
    description: text("description"),
    category: text("category", { enum: EXPENSE_CATEGORIES }).notNull().default("other"),
    amountCents: integer("amount_cents").notNull(),
    method: text("method", { enum: EXPENSE_METHODS }).notNull().default("card"),
    notes: text("notes"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [index("expense_spent_idx").on(t.spentAt), index("expense_category_idx").on(t.category)],
);

/** An optional monthly spending limit for one bucket. */
export const budgetTarget = sqliteTable("budget_target", {
  bucket: text("bucket", { enum: BUDGET_BUCKETS }).primaryKey(),
  monthlyCents: integer("monthly_cents").notNull(),
  updatedAt: ts("updated_at").notNull().default(now),
});

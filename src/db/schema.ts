import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";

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
  "ordered", "in_transit", "received", "testing", "in_stock", "for_parts", "parted_out", "listed", "sold", "scrapped",
] as const;
export const TEST_RESULTS = ["untested", "working", "partial", "dead"] as const;
export const ART_KINDS = ["console", "console_dark", "handheld", "laptop", "board", "drive", "psu", "chip", "module", "shell", "box"] as const;
export const LOCATION_KINDS = ["room", "shelf", "bin", "box", "other"] as const;

export const category = sqliteTable("category", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  parentId: integer("parent_id").references((): AnySQLiteColumn => category.id, { onDelete: "set null" }),
  art: text("art", { enum: ART_KINDS }).notNull().default("box"),
  createdAt: ts("created_at").notNull().default(now),
});

export const location = sqliteTable(
  "location",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    code: text("code").notNull().unique(), // label code, e.g. L-0007
    name: text("name").notNull(),
    kind: text("kind", { enum: LOCATION_KINDS }).notNull().default("other"),
    parentId: integer("parent_id").references((): AnySQLiteColumn => location.id, { onDelete: "restrict" }),
    columns: integer("columns").notNull().default(4), // how children are drawn as a grid
    sort: integer("sort").notNull().default(0),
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
    parentId: integer("parent_id").references((): AnySQLiteColumn => item.id, { onDelete: "restrict" }),
    locationId: integer("location_id").references(() => location.id, { onDelete: "set null" }),
    status: text("status", { enum: ITEM_STATUSES }).notNull().default("in_stock"),
    testResult: text("test_result", { enum: TEST_RESULTS }).notNull().default("untested"),
    grade: text("grade", { enum: ["A", "B", "C", "D"] }),
    kept: bool("kept").notNull().default(false),
    quantity: integer("quantity").notNull().default(1),
    costCents: integer("cost_cents").notNull().default(0),
    coverPhotoId: text("cover_photo_id"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("item_tag_uq").on(t.tag),
    index("item_parent_idx").on(t.parentId),
    index("item_location_idx").on(t.locationId),
    index("item_status_idx").on(t.status),
  ],
);

export const photo = sqliteTable(
  "photo",
  {
    id: text("id").primaryKey(), // random UUID, also the file name
    itemId: integer("item_id").references(() => item.id, { onDelete: "cascade" }),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    caption: text("caption"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().default(now),
  },
  (t) => [index("photo_item_idx").on(t.itemId)],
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

export const counter = sqliteTable("counter", {
  name: text("name").primaryKey(),
  value: integer("value").notNull().default(0),
});

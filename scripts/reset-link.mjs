#!/usr/bin/env node
/**
 * Server-side account recovery. Only someone with shell access to the server can run it.
 *
 *   docker compose exec tims node scripts/reset-link.mjs <username> [--reset-two-step]
 *
 * Prints a one-time password reset link (valid 1 hour). With --reset-two-step it also removes the
 * user's authenticator and backup codes, for when the phone and the codes are both lost.
 */
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import Database from "better-sqlite3";

const args = process.argv.slice(2);
const username = args.find((a) => !a.startsWith("--"))?.toLowerCase();
const resetTwoStep = args.includes("--reset-two-step");
if (!username) {
  console.error("Usage: node scripts/reset-link.mjs <username> [--reset-two-step]");
  process.exit(1);
}

const dataDir = path.resolve(process.env.TIMS_DATA_DIR ?? "./data");
const db = new Database(path.join(dataDir, "tims.db"));
db.pragma("foreign_keys = ON");

const user = db.prepare("select id, username, role from user where username = ?").get(username);
if (!user) {
  console.error(`No user named ${username}.`);
  process.exit(1);
}

const token = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token).digest("hex");
const now = Date.now();
const baseURL = process.env.TIMS_BASE_URL ?? (process.env.TIMS_DOMAIN ? `https://${process.env.TIMS_DOMAIN}` : "http://localhost:3000");

db.transaction(() => {
  db.prepare("delete from invite where kind = 'reset' and target_user_id = ? and used_at is null").run(user.id);
  db.prepare("insert into invite (token_hash, role, kind, target_user_id, created_at, expires_at, note) values (?, ?, 'reset', ?, ?, ?, 'server recovery')").run(
    hash,
    user.role,
    user.id,
    now,
    now + 3600_000,
  );
  db.prepare("update user set disabled = 0 where id = ?").run(user.id);
  if (resetTwoStep) {
    db.prepare("delete from two_factor where user_id = ?").run(user.id);
    db.prepare("update user set two_factor_enabled = 0 where id = ?").run(user.id);
  }
  db.prepare("insert into audit_log (at, actor, action, target, detail) values (?, 'server', 'password.reset_link', ?, ?)").run(
    now,
    user.username,
    JSON.stringify({ via: "server script", resetTwoStep }),
  );
})();

console.log(`\nReset link for ${user.username} (valid 1 hour, one use):\n\n  ${baseURL}/welcome#${token}\n`);
if (resetTwoStep) console.log("Two-step sign-in was removed. Set it up again right after signing in.\n");

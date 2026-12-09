import "server-only";
import path from "node:path";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}. See .env.example.`);
  return value;
}

const isProd = process.env.NODE_ENV === "production";
// `next build` loads server modules to analyse them; secrets are only needed when the server really runs.
const isBuild = process.env.NEXT_PHASE === "phase-production-build";

function sessionSecret() {
  if (!isProd || isBuild) return process.env.TIMS_SESSION_SECRET ?? "dev-only-secret-change-me-dev-only-secret";
  const value = required("TIMS_SESSION_SECRET");
  if (value.length < 32) throw new Error("TIMS_SESSION_SECRET must be at least 32 characters. Generate one with: openssl rand -hex 32");
  return value;
}

/** Server configuration, read once. Fails closed: a missing or short secret stops the server. */
export const env = {
  isProd,
  /** Public origin, e.g. https://tims.example.com. Defaults to localhost in development. */
  baseURL: process.env.TIMS_BASE_URL ?? (process.env.TIMS_DOMAIN ? `https://${process.env.TIMS_DOMAIN}` : "http://localhost:3000"),
  /** Used to sign sessions and encrypt two-step secrets at rest. */
  secret: sessionSecret(),
  dataDir: path.resolve(/*turbopackIgnore: true*/ process.env.TIMS_DATA_DIR ?? "./data"),
  tagPrefix: (process.env.TIMS_TAG_PREFIX ?? "TIMS").replace(/[^A-Z0-9]/gi, "").toUpperCase() || "TIMS",
};

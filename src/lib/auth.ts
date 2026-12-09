import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor, username } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { env } from "@/lib/env";
import { hashPassword, verifyPassword } from "@/lib/password";

const origin = new URL(env.baseURL);

export const SESSION_IDLE_SECONDS = 60 * 60 * 24; // signed out after 24 h without activity
export const SESSION_MAX_SECONDS = 60 * 60 * 24 * 30; // and after 30 days no matter what

export const auth = betterAuth({
  appName: "TIMS",
  baseURL: env.baseURL,
  secret: env.secret,
  trustedOrigins: [origin.origin],
  database: drizzleAdapter(db, { provider: "sqlite", schema }),

  emailAndPassword: {
    enabled: true,
    // Accounts are created only by the setup link and invites, never by public sign-up.
    disableSignUp: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: false,
    password: { hash: hashPassword, verify: verifyPassword },
  },

  user: {
    additionalFields: {
      role: { type: "string", required: true, defaultValue: "viewer", input: false },
      disabled: { type: "boolean", required: true, defaultValue: false, input: false },
    },
  },

  session: {
    // Sliding idle timeout: each active day pushes expiry forward; the 30-day cap is enforced in lib/session.ts.
    expiresIn: SESSION_IDLE_SECONDS,
    updateAge: 60 * 15,
    freshAge: 60 * 10, // sensitive actions need a sign-in from the last 10 minutes
    cookieCache: { enabled: false },
  },

  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/username": { window: 60, max: 5 },
      "/sign-in/email": { window: 60, max: 5 },
      "/two-factor/verify-totp": { window: 60, max: 5 },
      "/two-factor/verify-backup-code": { window: 60, max: 5 },
      "/passkey/verify-authentication": { window: 60, max: 10 },
    },
  },

  // Endpoints TIMS doesn't use are switched off to shrink the attack surface.
  // Password changes, account creation and recovery go through TIMS's own server actions instead.
  disabledPaths: [
    "/sign-up/email",
    "/sign-in/email",
    "/change-password",
    "/set-password",
    "/change-email",
    "/update-user",
    "/delete-user",
    "/request-password-reset",
    "/reset-password",
    "/forget-password",
    "/send-verification-email",
    "/verify-email",
    "/link-social",
    "/unlink-account",
    "/list-accounts",
    "/refresh-token",
    "/get-access-token",
    "/account-info",
    "/is-username-available",
  ],

  advanced: {
    cookiePrefix: "tims",
    useSecureCookies: env.isProd,
    defaultCookieAttributes: { sameSite: "lax", httpOnly: true, secure: env.isProd },
    // Caddy overwrites X-Real-IP with the true client address, so clients can't spoof it.
    ipAddress: { ipAddressHeaders: ["x-real-ip"] },
  },

  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await db.query.user.findFirst({ where: (u, { eq }) => eq(u.id, session.userId) });
          if (!user || user.disabled) return false; // disabled users can't start sessions
          return { data: session };
        },
      },
    },
  },

  plugins: [
    username({ minUsernameLength: 3, maxUsernameLength: 32 }),
    twoFactor({ issuer: "TIMS", skipVerificationOnEnable: false }),
    passkey({ rpID: origin.hostname, rpName: "TIMS", origin: origin.origin }),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;

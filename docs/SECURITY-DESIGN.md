# TIMS security design

TIMS runs on the public internet, so it is **closed by default**:
- Nothing is visible without signing in.
- There is no public sign-up.
- Each person gets only the access their role needs.

This document describes how sign-in works, and how TIMS handles each risk in the [OWASP Top 10:2025](https://owasp.org/Top10/2025/).

## Accounts and roles

- **First run.** The first start prints a one-time setup link in the server log, and the Owner account is created through it. No default password exists.
- **Invites.** New users join through a single-use invite link that expires after 48 hours.
- **Roles:**

  | Role | Can do |
  |---|---|
  | Owner | Everything, including managing users and settings |
  | Editor | Create and change inventory, purchases, tests and locations |
  | Viewer | Read only |

- **Removing access.** The Owner can disable a user or end all their sessions immediately.

## Passwords

TIMS follows NIST SP 800-63B-4:
- **Length:** at least 15 characters when the password is the only factor, or 8 once two-step sign-in is on. The maximum is 128.
- **No extra rules:** no required character types and no forced expiry. Paste and password managers are allowed.
- **Blocklist:** passwords are checked against a bundled list of common and breached passwords. The check runs offline, so no password data leaves the server.
- **Storage:** passwords are hashed with Argon2id.

## Two-step sign-in and passkeys

- **Authenticator apps (TOTP),** with 10 single-use backup codes.
- **Passkeys** (WebAuthn): Face ID, Touch ID or a hardware security key. Passkeys can't be phished.
- **The Owner must use two-step sign-in.** For other users it is optional, but encouraged.

## The login screen

- **One error message for every failure:** "Username or password is incorrect". It never reveals whether a username exists, and responses take the same time either way.
- **Rate limits per IP address and per account.** Repeated failures add increasing delays instead of a hard lockout, so an attacker can't lock a real user out.
- **Alerts.** The Owner is alerted to bursts of failed sign-ins.

## Sessions

- **Storage:** sessions live on the server. The browser only holds a `__Host-` cookie marked HttpOnly, Secure and SameSite=Lax.
- **Rotation:** the session ID changes at every sign-in and every role change.
- **Expiry:** sessions end after 24 hours without activity, and after 30 days at most.
- **Devices:** each user sees their signed-in devices and can sign out everywhere.
- **Re-authentication:** changing passwords, users or two-step settings, or exporting data, asks for the password again.

## Recovery

- **Reset links.** The Owner can issue one-time password reset links, so no email server is needed.
- **Owner locked out.** A command run on the server resets the Owner. It requires SSH access to the VPS.

## OWASP Top 10:2025 mapping

| Risk | Controls in TIMS |
|---|---|
| **A01 Broken Access Control** | <ul><li>Deny by default.</li><li>Every page, API route and server action checks the session and role on the server.</li><li>Viewers cannot change anything.</li><li>The server never fetches URLs that users enter. Listing links are stored but never visited, which also prevents SSRF.</li></ul> |
| **A02 Security Misconfiguration** | <ul><li>No default accounts.</li><li>Strict headers: CSP with nonces, HSTS, `frame-ancestors 'none'`, `nosniff`, Referrer-Policy, and a Permissions-Policy that allows the camera on TIMS's own pages only.</li><li>Production errors show no stack traces.</li><li>The container runs as a non-root user, with a read-only filesystem except for `/data`.</li><li>Only ports 22, 80 and 443 are open.</li></ul> |
| **A03 Software Supply Chain Failures** | <ul><li>Few dependencies, a committed lockfile, and installs with `npm ci`.</li><li>Dependabot, CodeQL, secret scanning and push protection on the repo.</li><li>Base images pinned by digest.</li><li>CI fails on known high-severity vulnerabilities.</li></ul> |
| **A04 Cryptographic Failures** | <ul><li>HTTPS only, with HSTS.</li><li>Argon2id for passwords.</li><li>TOTP secrets encrypted at rest with `TIMS_ENCRYPTION_KEY`.</li><li>Off-server backups encrypted with restic.</li></ul> |
| **A05 Injection** | <ul><li>Database access only through Drizzle's parameterised queries.</li><li>Every server input validated with Zod.</li><li>React escaping, with no raw HTML.</li><li>Uploads are capped in size and type-checked from their actual bytes. They're re-encoded with sharp, which strips EXIF data and GPS location, and stored under random names.</li></ul> |
| **A06 Insecure Design** | <ul><li>Invite-only accounts and least-privilege roles.</li><li>Re-authentication for sensitive actions.</li><li>Rate limits on sign-ins and uploads.</li><li>This threat model is reviewed every phase.</li></ul> |
| **A07 Authentication Failures** | The password, two-step sign-in, login screen and session rules above. |
| **A08 Software or Data Integrity Failures** | <ul><li>Images built in CI from tagged commits.</li><li>Fonts and scripts self-hosted, with no third-party CDNs at runtime.</li><li>Database migrations reviewed before release.</li><li>Backup restores tested.</li></ul> |
| **A09 Security Logging and Alerting Failures** | <ul><li>An audit log of sign-ins, failed sign-ins, user and role changes, exports and deletions, visible to the Owner.</li><li>Logs never contain passwords, codes or session IDs.</li><li>Alerts on bursts of failed sign-ins.</li></ul> |
| **A10 Mishandling of Exceptional Conditions** | <ul><li>Fail closed: if a permission check errors, access is denied.</li><li>Multi-step jobs such as receiving and part-out run in a single database transaction, so a failure never leaves half-finished data.</li><li>Timeouts on carrier API calls.</li><li>One generic error page.</li></ul> |

## Libraries

| Purpose | Library |
|---|---|
| Sessions, TOTP, passkeys and rate limiting | [Better Auth](https://better-auth.com) with its Drizzle/SQLite adapter |
| Password hashing | Argon2id via `@node-rs/argon2` |
| Input validation | Zod |

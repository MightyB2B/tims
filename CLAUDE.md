@AGENTS.md

# TIMS

Tech Inventory Management System: a self-hosted, photo-first inventory for second-hand electronics.

## Read these first

- `docs/STATUS.md`: what's built, what's next, and the brief for the next phase
- `docs/PLAN.md`: data model, workflows and design rules
- `docs/SECURITY-DESIGN.md`: sign-in, roles and the OWASP Top 10:2025 controls every change must keep

## Conventions

- **Stack:** Node.js 24, Next.js 16 App Router, SQLite through Drizzle, Better Auth. Cache Components is off, and every page renders per request so it gets a fresh CSP nonce.
- **Server actions:** start with `assertUser(role)`, validate input with Zod, and write important actions to the audit log. Pages call `requireUser(role)`.
- **Database:** change `src/db/schema.ts`, then run `npm run db:generate` and commit the new file in `drizzle/`. Migrations run automatically on startup.
- **UI:** visual first. Photos or category drawings (`src/components/art.tsx`) on everything, and colour only for status.
- **Privacy:** never commit `data/` or `.env`. Commits use the GitHub noreply email set in this repo's git config.
- **Before a PR:** `npm run lint && npm run typecheck && npm test && npm run build`.

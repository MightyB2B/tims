# TIMS

**Tech Inventory Management System.** TIMS is a self-hosted, photo-first inventory app for people who buy second-hand electronics, then test, store, repair, part out and resell them.

It does the same job as InvenTree, but it's built around one idea: **every physical thing is one Item.** A console, the motherboard you pull out of it and the chip you pull off that board are all Items. Each has its own tag, photo, location and history, and each is linked to the Item it came from.

> **Status: planning.** No code yet. The plan and mock-ups are in [`docs/`](docs/). Phase 1 is next.

## What it does

- **Purchase orders** for buys on Vinted, eBay, Facebook Marketplace, Whatnot, Mercari or locally. Each order stores the seller, listing link, shipping, fees and tax.
- **Free package tracking** for USPS, UPS and FedEx, using each carrier's own developer API. The carrier is detected from the tracking number.
- **Receiving.** Each order line becomes an Item. Shipping and fees are split across the lines, so every Item has a landed cost.
- **Testing.** A queue of untested Items, a checklist per model or category, and a full-screen phone view for working at the bench. Every test run is kept.
- **Storage.** Nested locations (room › shelf › bin), drawn as a visual shelf, with QR labels you can scan from a phone.
- **Part-out.** Mark a system as for parts and pick the components you pulled: board, drive, PSU, modules, ICs by part number. Each one becomes a child Item, and the parent's cost is split between them.
- **Secure sign-in.** Invite-only accounts with Owner, Editor and Viewer roles, two-step sign-in and passkeys. Built against the OWASP Top 10:2025; see [`docs/SECURITY-DESIGN.md`](docs/SECURITY-DESIGN.md).
- **Visual first.** Photos on everything, with Board, Gallery and List views. Colour is only used for status.

## Planned stack

| Layer | Choice |
|---|---|
| App | Next.js with TypeScript |
| UI | Tailwind CSS, shadcn/ui, Geist font, light and dark themes |
| Auth | Better Auth with Argon2id hashing, TOTP, passkeys and rate limits |
| Database | SQLite through Drizzle ORM: one file, easy to back up |
| Photos | Stored on disk, thumbnails made with sharp |
| Deploy | Docker Compose with Caddy, which sets up HTTPS automatically, on an Ubuntu VPS |

## Running it

The goal is that you can run it on an Ubuntu server with a few commands:

```bash
git clone https://github.com/MightyB2B/tims.git && cd tims
cp .env.example .env   # set your domain and generate the secrets
docker compose up -d
```

These commands won't work until Phase 1 adds the Dockerfile and `docker-compose.yml`. [`docs/DEPLOY.md`](docs/DEPLOY.md) has the full VPS guide.

## Roadmap

1. **Items, locations, labels:** the app shell, sign-in with two-step and passkeys, users and roles, photos, Item pages with the parts grid, drawn shelves, search, QR labels and Docker deployment.
2. **Purchases and receiving:** purchase orders, the pipeline board, USPS/UPS/FedEx tracking and landed cost.
3. **Testing and part-out:** test templates, the testing queue, phone test runs and the part-out wizard.
4. **Polish and selling:** the Home dashboard, phone scanning, listings, profit roll-ups and CSV export.

## Docs

- [`docs/PLAN.md`](docs/PLAN.md): the data model, workflows and design rules
- [`docs/mockups.html`](docs/mockups.html): visual mock-ups (open it in a browser)
- [`docs/DEPLOY.md`](docs/DEPLOY.md): the Ubuntu VPS deployment plan
- [`docs/SECURITY-DESIGN.md`](docs/SECURITY-DESIGN.md): sign-in, roles and OWASP Top 10 controls
- [`SECURITY.md`](SECURITY.md): how to report a vulnerability

## License

[MIT](LICENSE)

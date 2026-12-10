# Deploying TIMS on an Ubuntu VPS

## Shape

```
Internet ──443──▶ Caddy (automatic HTTPS) ──▶ tims (Next.js, port 3000)
                                                │
                                                ▼
                                    ./data/tims.db   (SQLite)
                                    ./data/photos/   (images)
```

- By default everything runs in two containers, `caddy` and `tims`. The installer's [native mode](#native-mode-no-docker) runs the same two without Docker instead.
- The `tims` container runs as a non-root user (uid 1000) with a read-only filesystem, no Linux capabilities and no privilege escalation. Only Caddy can reach it.
- Everything you'd need to back up is in `./data`.
- A small VPS is enough: 1 vCPU, 1 GB RAM and Ubuntu 24.04 LTS.

## Quick install (recommended)

On a fresh Ubuntu 22.04 or 24.04 VPS:

1. **Create a DNS record.** Add an `A` record, such as `tims.example.com`, pointing to the VPS IP address.
2. **Download the installer and read it** (it runs as root, so look before you run):
   ```bash
   curl -fsSLo install.sh https://raw.githubusercontent.com/MightyB2B/tims/main/scripts/install.sh
   less install.sh
   ```
3. **Run it:**
   ```bash
   sudo bash install.sh
   ```

It asks for the domain, then:

- checks the server (Ubuntu version, 64-bit, 5 GB free disk, ports 80 and 443 free) and that the domain points at it
- installs Docker from Docker's own package repository
- adds a swap file on servers with less than about 2.5 GB of memory, so the build doesn't run out
- turns on the firewall, allowing SSH (on whatever port it really uses), 80 and 443, and warns if SSH still accepts passwords
- turns on automatic Ubuntu security updates
- clones TIMS into `/opt/tims`, writes `.env` with a new session secret, and creates the private data folder
- sets up a nightly database backup to `/var/backups/tims` (14 days kept)
- builds and starts TIMS, waits until it's healthy and served over HTTPS, and prints the one-time link to create the Owner

The link is shown on screen but kept out of the install log (`/var/log/tims-install.log`). Open it, create the Owner, and turn on two-step sign-in.

**To upgrade later**, run it again: `cd /opt/tims && sudo bash scripts/install.sh`. It pulls the latest code, rebuilds, and keeps `.env` and `data/`.

**Without questions**, for scripts: `sudo bash install.sh --yes --domain tims.example.com`. See `--help` for the rest, such as `--dir`, `--ref` (a branch or tag) and `--skip-firewall`.

Every change to the installer is tested on fresh Ubuntu 24.04 machines in CI, in both modes: a new install, the backup, and an upgrade.

### Native mode (no Docker)

For bare-metal servers, or anywhere you'd rather not run Docker, the installer can run TIMS straight on the server. Pick option 2 when it asks how TIMS runs, or pass `--mode native`:

```bash
sudo bash install.sh --mode native
```

What's different from the Docker mode:

- Node.js 24 comes from NodeSource's apt repository and Caddy from Caddy's own apt repository, both with signed keys. Both get updates through `apt`.
- TIMS runs under systemd (`tims.service`) as its own `tims` system user, which has no password and no login shell.
- The service is sandboxed: read-only system, no Linux capabilities, no privilege escalation, private `/tmp`, and TIMS listens on `127.0.0.1:3000` only, so Caddy is the only way in.

| What | Where | Who |
|---|---|---|
| Source code | `/opt/tims` | root only |
| Built app | `/opt/tims-app` | root owns it; `tims` can read it but not change it |
| Settings | `/etc/tims/tims.env` | root can change it; `tims` can read it |
| Database and photos | `/var/lib/tims/data` | only `tims` |
| Caddy settings | `/etc/caddy/Caddyfile` | written by the installer; an existing one is saved as `Caddyfile.before-tims` |

Commands in native mode:

```bash
sudo bash /opt/tims/scripts/install.sh   # upgrade
journalctl -u tims -f                    # logs
sudo systemctl restart tims              # restart
sudo tims-reset-link <username>          # locked out (add --reset-two-step if needed)
```

An upgrade keeps the mode it finds. Switching between Docker and native isn't automatic: back up, remove the old install, and install again, then restore `tims.db` and `photos/` into the new data folder.

## Steps by hand

The installer does these for you. They're here if you'd rather do it yourself.

1. **Create a DNS record.** Add an `A` record, such as `tims.example.com`, pointing to the VPS IP address.
2. **Install Docker:**
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
3. **Set up the firewall:**
   ```bash
   sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
   ```
4. **Clone the repo and add your settings:**
   ```bash
   git clone https://github.com/MightyB2B/tims.git && cd tims
   cp .env.example .env
   ```
   Set `TIMS_DOMAIN`, then generate the session secret:
   ```bash
   sed -i "s/^TIMS_SESSION_SECRET=.*/TIMS_SESSION_SECRET=$(openssl rand -hex 32)/" .env
   ```
5. **Create the data folder** and give it to the app's user:
   ```bash
   mkdir -p data && sudo chown 1000:1000 data && chmod 700 data
   ```
6. **Start it:**
   ```bash
   docker compose up -d --build
   ```
   Caddy gets a Let's Encrypt certificate the first time someone visits the domain. Database migrations run automatically on every start.
7. **Create the Owner account.** Print the one-time setup link:
   ```bash
   docker compose logs tims | grep -A2 setup
   ```
   Open the link, create the Owner, and turn on two-step sign-in, which is required for the Owner. The link works once and expires after 24 hours. If it expires, run `docker compose restart tims` to print a new one.
8. **Update it later:**
   ```bash
   git pull && docker compose up -d --build
   ```

## Package tracking (optional)

Without keys, TIMS links each parcel to the carrier's own tracking page, and you mark parcels shipped or delivered by hand. To have TIMS check them for you:

1. Create a free developer app with each carrier you use: [USPS](https://developers.usps.com), [UPS](https://developer.ups.com) (add the Tracking product) and [FedEx](https://developer.fedex.com) (a Track API project with production keys).
2. Put the client ID and secret in `.env` (`USPS_CLIENT_ID`, `UPS_CLIENT_ID`, `FEDEX_API_KEY` and their secrets), then run `docker compose up -d`.
3. The log shows `[tracking] checking open parcels every 4 h`. Change the interval with `TIMS_TRACKING_HOURS` (1 to 24).

The server needs outbound HTTPS to `apis.usps.com`, `onlinetools.ups.com` and `apis.fedex.com`. If a check fails, the error appears on the parcel in the order page.

## Security

- Every page requires a login. There is no default account. See [`SECURITY-DESIGN.md`](SECURITY-DESIGN.md).
- Secrets (the session secret and carrier API keys) only go in `.env`. That file is in `.gitignore` and must never be committed.
- Disable SSH password login and use SSH keys only.
- **If someone is locked out** (including the Owner): make a one-time reset link from the server. This needs SSH access, so nobody can do it over the web:
  ```bash
  docker compose exec tims node scripts/reset-link.mjs <username>
  ```
  In native mode, run `sudo tims-reset-link <username>` instead. If they also lost their phone and their backup codes, add `--reset-two-step` to remove their authenticator too. Every use is written to the audit log.

## Backups

The installer sets up the nightly snapshot below as `/usr/local/sbin/tims-backup`. By hand:

- Run a nightly cron job that takes a consistent snapshot of the database:
  ```bash
  sqlite3 data/tims.db ".backup data/backup.db"
  ```
- Then copy `data/` off the server with `restic` or `rclone`. Any S3-compatible storage works, or your home machine.

## Developing locally

You need Node.js 24.

```bash
npm ci --ignore-scripts
npm run dev
```

The first start prints a setup link in the terminal. To fill the database with sample inventory:

```bash
npm run seed:demo
```

Checks that CI also runs:

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

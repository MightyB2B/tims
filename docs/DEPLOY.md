# Deploying TIMS on an Ubuntu VPS

> **Planned.** The Dockerfile and `docker-compose.yml` are added in Phase 1. This guide describes the setup they are built for.

## Shape

```
Internet ──443──▶ Caddy (automatic HTTPS) ──▶ tims (Next.js, port 3000)
                                                │
                                                ▼
                                    ./data/tims.db   (SQLite)
                                    ./data/photos/   (images)
```

- Everything runs in two containers, `caddy` and `tims`.
- Everything you'd need to back up is in `./data`.
- A small VPS is enough: 1 vCPU, 1 GB RAM and Ubuntu 24.04 LTS.

## Steps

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
   cp .env.example .env && nano .env
   ```
5. **Start it:**
   ```bash
   docker compose up -d
   ```
   Caddy gets a Let's Encrypt certificate the first time someone visits the domain.
   Then create the Owner account:
   ```bash
   docker compose logs tims | grep setup
   ```
   Open the one-time setup link it prints, create the Owner, and turn on two-step sign-in.
6. **Update it later:**
   ```bash
   git pull && docker compose up -d --build
   ```

## Security

- Every page requires a login. There is no default account. The Owner is created through the one-time setup link. See [`SECURITY-DESIGN.md`](SECURITY-DESIGN.md).
- Secrets (the session secret, encryption key and carrier API keys) only go in `.env`. That file is in `.gitignore` and must never be committed.
- Disable SSH password login and use SSH keys only.

## Backups

- Run a nightly cron job that takes a consistent snapshot of the database with `sqlite3 data/tims.db ".backup data/backup.db"`.
- Then copy `data/` off the server with `restic` or `rclone`. Any S3-compatible storage works, or your home machine.

#!/usr/bin/env bash
# TIMS installer for Ubuntu 22.04 / 24.04 VPSes.
#
# Sets up Docker, the firewall, swap, automatic security updates and nightly backups, then installs
# (or upgrades) TIMS behind Caddy with automatic HTTPS and prints the one-time Owner setup link.
# Running it again on an installed server upgrades TIMS and keeps your settings and data.
#
# Read it before you run it:
#   curl -fsSLo install.sh https://raw.githubusercontent.com/MightyB2B/tims/main/scripts/install.sh
#   less install.sh
#   sudo bash install.sh
#
# Options (all optional; you're asked for anything missing):
#   --domain NAME      the address TIMS is served at, e.g. tims.example.com
#   --dir PATH         where TIMS lives (default /opt/tims)
#   --ref NAME         git branch or tag to install (default main)
#   --repo URL         git repository (default https://github.com/MightyB2B/tims.git)
#   --tag-prefix TEXT  asset tag prefix for new installs (default TIMS)
#   --yes              don't ask; take the defaults (needs --domain on a new install)
#   --skip-firewall    leave the firewall alone
#   --skip-dns-check   don't check that the domain points here
#   --skip-updates     don't set up automatic security updates
#   --skip-swap        don't add swap on small servers
#   --skip-backups     don't set up nightly database backups
#   -h, --help         show this help

set -Eeuo pipefail
umask 027

# Bash reads a script as it runs it. An upgrade updates this very file (scripts/install.sh in the
# install folder) with git, so run from a private copy instead of the file being replaced.
# When it's piped in (curl … | sudo bash) there's no file to replace, so this is skipped.
if [[ -z ${TIMS_INSTALLER_COPY:-} && -f $0 ]]; then
  copy=$(mktemp /tmp/tims-install.XXXXXX)
  cat -- "$0" >"$copy"
  TIMS_INSTALLER_COPY="$copy" exec bash "$copy" "$@"
fi
trap 'if [[ -n ${TIMS_INSTALLER_COPY:-} ]]; then rm -f -- "$TIMS_INSTALLER_COPY"; fi' EXIT

# ───────────────────────────── settings ─────────────────────────────
REPO="https://github.com/MightyB2B/tims.git"
REF="main"
DIR="/opt/tims"
DOMAIN=""
TAG_PREFIX="TIMS"
ASSUME_YES=0
SKIP_FIREWALL=0
SKIP_DNS=0
SKIP_UPDATES=0
SKIP_SWAP=0
SKIP_BACKUPS=0
LOG="/var/log/tims-install.log"
BACKUP_DIR="/var/backups/tims"
APP_UID=1000 # the "node" user inside the TIMS image

# ───────────────────────────── output ─────────────────────────────
if [[ -t 1 ]]; then
  B=$'\e[1m' D=$'\e[2m' G=$'\e[32m' Y=$'\e[33m' R=$'\e[31m' N=$'\e[0m'
else
  B="" D="" G="" Y="" R="" N=""
fi
STEP=0
step() { STEP=$((STEP + 1)); printf '\n%s[%d] %s%s\n' "$B" "$STEP" "$*" "$N"; }
info() { printf '    %s\n' "$*"; }
ok() { printf '    %s✓%s %s\n' "$G" "$N" "$*"; }
warn() { printf '    %s!%s %s\n' "$Y" "$N" "$*"; }
die() {
  printf '\n%s✗ %s%s\n' "$R" "$*" "$N" >&2
  printf '  The full log is in %s\n' "$LOG" >&2
  exit 1
}
trap 'die "Stopped at line $LINENO: $BASH_COMMAND"' ERR

usage() {
  if [[ -f $0 ]]; then sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'; else
    printf 'TIMS installer. Download it and run: sudo bash install.sh --help\n'
  fi
}

# Asks a yes/no question. $2 is the default (y or n). With --yes, takes the default.
confirm() {
  local q="$1" def="${2:-y}" ans hint="[Y/n]"
  [[ $def == n ]] && hint="[y/N]"
  if ((ASSUME_YES)) || [[ ! -t 0 ]]; then [[ $def == y ]]; return; fi
  read -r -p "    $q $hint " ans
  ans="${ans:-$def}"
  [[ ${ans,,} == y* ]]
}

# Asks for a value. $2 is the default.
ask() {
  local q="$1" def="${2:-}" ans
  if ((ASSUME_YES)) || [[ ! -t 0 ]]; then printf '%s' "$def"; return; fi
  read -r -p "    $q${def:+ [$def]}: " ans
  printf '%s' "${ans:-$def}"
}

valid_domain() {
  [[ ${#1} -le 253 && $1 =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$ ]] || [[ $1 == localhost ]]
}

# Sets KEY=value in an env file, adding the line if it isn't there. Values here are plain
# (domain, prefix, hex secret), so no escaping is needed; they're validated before this.
set_env() {
  local file="$1" key="$2" value="$3"
  if grep -q "^${key}=" "$file"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >>"$file"
  fi
}
get_env() { grep -m1 "^$2=" "$1" 2>/dev/null | cut -d= -f2- || true; }

# ───────────────────────────── arguments ─────────────────────────────
while (($#)); do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --dir) DIR="${2:-}"; shift 2 ;;
    --ref) REF="${2:-}"; shift 2 ;;
    --repo) REPO="${2:-}"; shift 2 ;;
    --tag-prefix) TAG_PREFIX="${2:-}"; shift 2 ;;
    --yes | -y) ASSUME_YES=1; shift ;;
    --skip-firewall) SKIP_FIREWALL=1; shift ;;
    --skip-dns-check) SKIP_DNS=1; shift ;;
    --skip-updates) SKIP_UPDATES=1; shift ;;
    --skip-swap) SKIP_SWAP=1; shift ;;
    --skip-backups) SKIP_BACKUPS=1; shift ;;
    -h | --help) usage; exit 0 ;;
    *) printf 'Unknown option: %s (see --help)\n' "$1" >&2; exit 2 ;;
  esac
done

[[ $EUID -eq 0 ]] || { printf 'Run it as root: sudo bash %s\n' "$0" >&2; exit 1; }
[[ $DIR == /* && $DIR != / ]] || { printf -- '--dir must be an absolute path\n' >&2; exit 2; }
[[ $REF =~ ^[A-Za-z0-9._/-]{1,100}$ ]] || { printf -- '--ref has unexpected characters\n' >&2; exit 2; }
[[ $TAG_PREFIX =~ ^[A-Z0-9]{1,12}$ ]] || { printf -- '--tag-prefix must be 1 to 12 capital letters or digits\n' >&2; exit 2; }

# Everything goes to the log as well as the screen. The setup link is printed on fd 3 only,
# so it never lands in the log.
touch "$LOG" && chmod 600 "$LOG"
exec 3>&1
exec > >(tee -a "$LOG") 2>&1
printf '\n===== %s · TIMS installer =====\n' "$(date -Is)" >>"$LOG"

printf '%sTIMS installer%s\n' "$B" "$N"
printf '%sDocker, a firewall, HTTPS through Caddy, backups and updates. Safe to run again to upgrade.%s\n' "$D" "$N"

# ───────────────────────────── 1. checks ─────────────────────────────
step "Checking this server"
# shellcheck disable=SC1091
. /etc/os-release
if [[ ${ID:-} != ubuntu ]]; then
  die "This installer is for Ubuntu. This server runs ${PRETTY_NAME:-an unknown system}."
fi
case "${VERSION_ID:-}" in
  22.04 | 24.04) ok "$PRETTY_NAME" ;;
  *) warn "$PRETTY_NAME hasn't been tested; 22.04 and 24.04 LTS have."
     confirm "Carry on anyway?" n || exit 1 ;;
esac
case "$(uname -m)" in
  x86_64 | aarch64) ok "$(uname -m) processor" ;;
  *) die "TIMS needs a 64-bit Intel/AMD or ARM processor; this one is $(uname -m)." ;;
esac
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
SWAP_MB=$(awk '/SwapTotal/ {print int($2/1024)}' /proc/meminfo)
ok "${MEM_MB} MB memory, ${SWAP_MB} MB swap"
FREE_GB=$(df -Pk / | awk 'NR==2 {print int($4/1024/1024)}')
if ((FREE_GB < 5)); then
  die "Only ${FREE_GB} GB of disk is free; TIMS needs at least 5 GB to build, plus room for photos."
fi
ok "${FREE_GB} GB free disk"

UPGRADE=0
if [[ -d $DIR/.git && -f $DIR/.env ]]; then
  UPGRADE=1
  ok "TIMS is already installed in $DIR: this run upgrades it and keeps your settings and data"
fi

# Ports 80 and 443 must be free, unless our own Caddy holds them.
if ((!UPGRADE)) && command -v ss >/dev/null; then
  busy=$(ss -Hltnp '( sport = :80 or sport = :443 )' 2>/dev/null | grep -v docker-proxy || true)
  if [[ -n $busy ]]; then
    warn "Something else is using port 80 or 443:"
    printf '%s\n' "$busy" | sed 's/^/      /'
    die "Stop that web server (for example: systemctl disable --now nginx apache2), then run this again."
  fi
fi

# ───────────────────────────── 2. domain ─────────────────────────────
step "Choosing the address"
if ((UPGRADE)); then
  current=$(get_env "$DIR/.env" TIMS_DOMAIN)
  DOMAIN="${DOMAIN:-$current}"
fi
while ! valid_domain "$DOMAIN"; do
  if ((ASSUME_YES)) || [[ ! -t 0 ]]; then
    die "Give the address with --domain, for example --domain tims.example.com"
  fi
  [[ -n $DOMAIN ]] && warn "\"$DOMAIN\" isn't a domain name like tims.example.com."
  info "TIMS needs a domain name pointing at this server, so Caddy can get an HTTPS certificate."
  info "Create an A record (and AAAA, if you use IPv6) for it at your DNS provider first."
  DOMAIN=$(ask "Domain for TIMS")
done
DOMAIN="${DOMAIN,,}"
ok "https://$DOMAIN"

if ((SKIP_DNS)) || [[ $DOMAIN == localhost ]]; then
  info "Skipping the DNS check."
else
  # Compare what the domain resolves to with this server's own addresses. No outside service is
  # asked for our public IP: on servers behind NAT the addresses won't match, and we say so.
  mapfile -t want < <(getent ahosts "$DOMAIN" | awk '{print $1}' | sort -u)
  mapfile -t have < <(ip -o addr show scope global | awk '{split($4, a, "/"); print a[1]}' | sort -u)
  if ((${#want[@]} == 0)); then
    warn "$DOMAIN doesn't resolve yet. Caddy can't get a certificate until it points here."
    confirm "Carry on anyway? (TIMS will start and get its certificate once DNS is ready)" y || exit 1
  else
    match=0
    for w in "${want[@]}"; do for h in "${have[@]}"; do [[ $w == "$h" ]] && match=1; done; done
    if ((match)); then
      ok "$DOMAIN points here (${want[*]})"
    else
      warn "$DOMAIN points to ${want[*]}, but this server's addresses are ${have[*]:-unknown}."
      info "That's normal behind a cloud provider's NAT (AWS, Oracle, GCP). Otherwise, fix the DNS record."
      confirm "Carry on?" y || exit 1
    fi
    v6=$(printf '%s\n' "${want[@]}" | grep -c : || true)
    if ((v6 > 0)) && ! printf '%s\n' "${have[@]}" | grep -q :; then
      warn "$DOMAIN has an IPv6 (AAAA) record but this server has no public IPv6 address."
      info "Let's Encrypt may try IPv6 and fail. Remove the AAAA record unless you've set up IPv6."
    fi
  fi
fi

# ───────────────────────────── 3. packages ─────────────────────────────
step "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl git gnupg openssl sqlite3 ufw cron >/dev/null
ok "git, openssl, sqlite3, ufw, cron"

if docker compose version >/dev/null 2>&1; then
  ok "Docker $(docker version --format '{{.Server.Version}}' 2>/dev/null || echo installed), $(docker compose version --short)"
else
  info "Installing Docker from Docker's own package repository…"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu %s stable\n' \
    "$(dpkg --print-architecture)" "${UBUNTU_CODENAME:-$VERSION_CODENAME}" >/etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
  systemctl enable --now docker >/dev/null 2>&1 || true
  ok "Docker $(docker version --format '{{.Server.Version}}'), $(docker compose version --short)"
fi

# ───────────────────────────── 4. swap ─────────────────────────────
step "Memory for the build"
# Building TIMS needs about 2 GB. Small VPSes get a swap file so the build doesn't run out.
if ((SKIP_SWAP)); then
  info "Skipped (--skip-swap)."
elif ((MEM_MB + SWAP_MB >= 2500)); then
  ok "Enough memory; no swap needed"
elif [[ -f /swapfile ]]; then
  ok "/swapfile already exists"
else
  size=$((MEM_MB < 1500 ? 2 : 1))
  if confirm "This server has ${MEM_MB} MB memory. Add a ${size} GB swap file so the build doesn't run out?" y; then
    fallocate -l "${size}G" /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=$((size * 1024)) status=none
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
    swapon /swapfile
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
    ok "${size} GB swap file added"
  else
    warn "No swap: the build may fail on a server this small."
  fi
fi

# ───────────────────────────── 5. firewall ─────────────────────────────
step "Firewall"
if ((SKIP_FIREWALL)); then
  info "Skipped (--skip-firewall)."
else
  # Keep SSH open on whatever port(s) it really listens on, so this can't lock you out.
  mapfile -t ssh_ports < <(sshd -T 2>/dev/null | awk '$1 == "port" {print $2}' | sort -u)
  ((${#ssh_ports[@]})) || ssh_ports=(22)
  for p in "${ssh_ports[@]}"; do ufw allow "$p/tcp" comment 'SSH' >/dev/null; done
  ufw allow 80/tcp comment 'TIMS http (redirects to https)' >/dev/null
  ufw allow 443/tcp comment 'TIMS https' >/dev/null
  ufw allow 443/udp comment 'TIMS https (HTTP/3)' >/dev/null
  if ufw status | grep -q 'Status: active'; then
    ok "Rules added; ufw was already on"
  elif confirm "Turn on the firewall (allowing SSH on port ${ssh_ports[*]}, 80 and 443)?" y; then
    ufw --force enable >/dev/null
    ok "ufw on: SSH (${ssh_ports[*]}), 80 and 443 allowed"
  else
    warn "Firewall left off."
  fi
fi
if sshd -T 2>/dev/null | grep -qi '^passwordauthentication yes'; then
  warn "SSH still accepts passwords. Once you've added an SSH key, set PasswordAuthentication no"
  info "in /etc/ssh/sshd_config and run: systemctl reload ssh"
fi

# ───────────────────────────── 6. security updates ─────────────────────────────
step "Automatic security updates"
if ((SKIP_UPDATES)); then
  info "Skipped (--skip-updates)."
elif confirm "Install Ubuntu security updates automatically?" y; then
  apt-get install -y -qq unattended-upgrades >/dev/null
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' >/etc/apt/apt.conf.d/20auto-upgrades
  ok "unattended-upgrades on (security updates daily)"
else
  warn "Not set up. Remember to run apt upgrade regularly."
fi

# ───────────────────────────── 7. code ─────────────────────────────
step "Getting TIMS ($REF)"
if ((UPGRADE)); then
  git -C "$DIR" fetch --quiet --tags origin
  before=$(git -C "$DIR" rev-parse --short HEAD)
  if git -C "$DIR" show-ref --verify --quiet "refs/remotes/origin/$REF"; then
    git -C "$DIR" checkout --quiet -B "$REF" "origin/$REF"
  else
    git -C "$DIR" checkout --quiet "$REF"
  fi
  after=$(git -C "$DIR" rev-parse --short HEAD)
  if [[ $before == "$after" ]]; then ok "Already up to date ($after)"; else ok "Updated $before → $after"; fi
else
  if [[ -e $DIR ]] && [[ -n $(ls -A "$DIR" 2>/dev/null) ]]; then
    die "$DIR already exists and isn't a TIMS install. Move it away or pick another --dir."
  fi
  git clone --quiet --branch "$REF" "$REPO" "$DIR"
  ok "Cloned into $DIR ($(git -C "$DIR" rev-parse --short HEAD))"
fi

# ───────────────────────────── 8. settings ─────────────────────────────
step "Settings"
ENV="$DIR/.env"
if [[ ! -f $ENV ]]; then
  cp "$DIR/.env.example" "$ENV"
  set_env "$ENV" TIMS_TAG_PREFIX "$TAG_PREFIX"
  ok "Created $ENV"
fi
chmod 600 "$ENV"
set_env "$ENV" TIMS_DOMAIN "$DOMAIN"
if [[ $(get_env "$ENV" TIMS_SESSION_SECRET | tr -d '[:space:]' | wc -c) -lt 32 ]]; then
  set_env "$ENV" TIMS_SESSION_SECRET "$(openssl rand -hex 32)"
  ok "Generated a new session secret"
else
  ok "Kept the existing session secret"
fi
ok "Domain $DOMAIN, tag prefix $(get_env "$ENV" TIMS_TAG_PREFIX)"
info "Carrier tracking keys are optional; see docs/DEPLOY.md to add them to $ENV."

mkdir -p "$DIR/data"
chown "$APP_UID:$APP_UID" "$DIR/data"
chmod 700 "$DIR/data"
ok "Data folder $DIR/data (owned by the app's user)"

# ───────────────────────────── 9. backups ─────────────────────────────
step "Nightly backups"
if ((SKIP_BACKUPS)); then
  info "Skipped (--skip-backups)."
else
  install -d -m 700 "$BACKUP_DIR"
  cat >/usr/local/sbin/tims-backup <<EOF
#!/usr/bin/env bash
# Nightly consistent snapshot of the TIMS database (photos are in $DIR/data/photos). Keeps 14 days.
# sqlite3 runs as the app's user (uid $APP_UID): run as root, it could leave root-owned -wal/-shm
# files that TIMS then can't open.
set -euo pipefail
umask 077
db="$DIR/data/tims.db"
[[ -f \$db ]] || exit 0
tmp="$DIR/data/.backup.db"
rm -f "\$tmp"
setpriv --reuid=$APP_UID --regid=$APP_UID --clear-groups sqlite3 "\$db" ".backup '\$tmp'"
out="$BACKUP_DIR/tims-\$(date +%F).db"
mv -f "\$tmp" "\$out"
chown root:root "\$out"
gzip -f "\$out"
find "$BACKUP_DIR" -name 'tims-*.db.gz' -mtime +14 -delete
EOF
  chmod 750 /usr/local/sbin/tims-backup
  printf '# TIMS: nightly database snapshot (written by scripts/install.sh)\n17 3 * * * root /usr/local/sbin/tims-backup\n' >/etc/cron.d/tims-backup
  chmod 644 /etc/cron.d/tims-backup
  ok "Every night at 03:17 to $BACKUP_DIR (14 days kept)"
  info "Copy $BACKUP_DIR and $DIR/data/photos off the server too (restic or rclone)."
fi

# ───────────────────────────── 10. start ─────────────────────────────
step "Building and starting TIMS"
info "The first build takes a few minutes${D} (output in $LOG)${N}"
cd "$DIR"
docker compose build --pull >>"$LOG" 2>&1 || die "The build failed. The end of $LOG says why."
docker compose up -d --remove-orphans >>"$LOG" 2>&1 || die "TIMS didn't start. Try: cd $DIR && docker compose logs"
ok "Containers started"

printf '    Waiting for TIMS to report healthy'
tims_id=$(docker compose ps -q tims)
for _ in $(seq 1 60); do
  state=$(docker inspect -f '{{.State.Health.Status}}' "$tims_id" 2>/dev/null || echo starting)
  [[ $state == healthy ]] && break
  printf '.'
  sleep 3
done
printf '\n'
[[ ${state:-} == healthy ]] || die "TIMS didn't become healthy. See: cd $DIR && docker compose logs tims"
ok "TIMS is healthy"

printf '    Checking https://%s' "$DOMAIN"
code=000
for _ in $(seq 1 30); do
  # --resolve sends the request to this server even if DNS points elsewhere or hasn't spread yet.
  code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 10 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/login" || true)
  [[ $code == 200 ]] && break
  printf '.'
  sleep 4
done
printf '\n'
if [[ $code == 200 ]]; then
  ok "Caddy is serving TIMS over HTTPS"
else
  warn "No answer over HTTPS yet (HTTP $code). Caddy keeps trying to get the certificate;"
  info "check with: cd $DIR && docker compose logs caddy"
fi
docker image prune -f >/dev/null 2>&1 || true

# ───────────────────────────── setup link ─────────────────────────────
# Read as the app's user, for the same reason as the backup job.
users=$(setpriv --reuid=$APP_UID --regid=$APP_UID --clear-groups sqlite3 -readonly "$DIR/data/tims.db" 'SELECT count(*) FROM "user";' 2>/dev/null || true)
[[ $users =~ ^[0-9]+$ ]] || users="?"
link=""
if [[ $users == 0 || $users == "?" ]]; then
  # With no accounts, TIMS prints a setup link each time it starts, and only the newest works.
  # Restart it and take the link it prints now: one already in the logs may have expired (24 h)
  # or been lost when the container was recreated.
  step "Owner setup link"
  since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  docker compose restart tims >>"$LOG" 2>&1 || true
  printf '    Waiting for a fresh link'
  for _ in $(seq 1 40); do
    link=$(docker compose logs --no-log-prefix --since "$since" tims 2>/dev/null | grep -oE 'https?://[^[:space:]]+/welcome#[A-Za-z0-9_-]+' | tail -n1 || true)
    [[ -n $link ]] && break
    printf '.'
    sleep 3
  done
  printf '\n'
  if [[ -n $link ]]; then
    ok "Got a new one-time link (shown at the end)"
  elif [[ $users == "?" ]]; then
    ok "No new link: an Owner account probably exists already"
  else
    warn "TIMS didn't print a setup link. See: cd $DIR && docker compose logs tims"
  fi
fi

# ───────────────────────────── done ─────────────────────────────

if ((UPGRADE)); then done_word=upgraded; else done_word=installed; fi
{
  printf '\n%s%sTIMS is %s.%s\n\n' "$B" "$G" "$done_word" "$N"
  printf '  Address     https://%s\n' "$DOMAIN"
  printf '  Installed   %s  (settings in .env, data in data/)\n' "$DIR"
  if [[ -n $link ]]; then
    printf '\n  %sCreate the Owner account with this one-time link (valid 24 hours):%s\n\n' "$B" "$N"
    printf '    %s\n\n' "$link"
    printf '  It is kept out of the install log. Anyone who opens it first becomes the Owner, so use it now.\n'
    printf '  Lost it, or it expired? Run this installer again for a new one.\n'
  elif [[ $users == 0 ]]; then
    printf '\n  %sNo accounts yet, and TIMS printed no setup link.%s See: cd %s && docker compose logs tims\n' "$Y" "$N" "$DIR"
  else
    printf '\n  Sign in with your existing account. Locked out? See "Locked out" below.\n'
  fi
  printf '\n  Useful commands (run in %s):\n' "$DIR"
  printf '    Upgrade        sudo bash scripts/install.sh\n'
  printf '    Logs           docker compose logs -f tims\n'
  printf '    Restart        docker compose restart\n'
  printf '    Locked out     docker compose exec tims node scripts/reset-link.mjs <username>\n'
  printf '    Backup now     sudo /usr/local/sbin/tims-backup\n\n'
} >&3
printf '%s · finished (%s)\n' "$(date -Is)" "$done_word" >>"$LOG"

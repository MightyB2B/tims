#!/usr/bin/env bash
# TIMS installer for Ubuntu 22.04 / 24.04 servers.
#
# Sets up the firewall, swap, automatic security updates and nightly backups, then installs (or
# upgrades) TIMS behind Caddy with automatic HTTPS and prints the one-time Owner setup link.
# Running it again on an installed server upgrades TIMS and keeps your settings and data.
#
# Two ways to run TIMS:
#   docker  (default) TIMS and Caddy in containers.
#   native  No Docker: Node.js 24 and Caddy from their apt repositories, and TIMS runs under
#           systemd as its own "tims" system user. Suits bare-metal servers.
#
# Read it before you run it:
#   curl -fsSLo install.sh https://raw.githubusercontent.com/MightyB2B/tims/main/scripts/install.sh
#   less install.sh
#   sudo bash install.sh
#
# Options (all optional; you're asked for anything missing):
#   --mode docker|native  how TIMS runs (default docker; an existing install keeps its mode)
#   --domain NAME         the address TIMS is served at, e.g. tims.example.com
#   --dir PATH            where the TIMS code lives (default /opt/tims)
#   --ref NAME            git branch or tag to install (default main)
#   --repo URL            git repository (default https://github.com/MightyB2B/tims.git)
#   --tag-prefix TEXT     asset tag prefix for new installs (default TIMS)
#   --yes                 don't ask; take the defaults (needs --domain on a new install)
#   --skip-firewall       leave the firewall alone
#   --skip-dns-check      don't check that the domain points here
#   --skip-updates        don't set up automatic security updates
#   --skip-swap           don't add swap on small servers
#   --skip-backups        don't set up nightly database backups
#   -h, --help            show this help

set -Eeuo pipefail
umask 027

# Bash reads a script as it runs it. An upgrade updates this very file (scripts/install.sh in the
# install folder) with git, so run from a private copy instead of the file being replaced.
# When it's piped in (curl … | sudo bash) there's no file to replace, so this is skipped.
if [[ -z ${TIMS_INSTALLER_COPY:-} && -f $0 ]]; then
  copy=$(mktemp /tmp/tims-install.XXXXXX)
  cat -- "$0" >"$copy"
  TIMS_INSTALLER_COPY="$copy" TIMS_INSTALLER_NAME="$0" exec bash "$copy" "$@"
fi
trap 'if [[ -n ${TIMS_INSTALLER_COPY:-} ]]; then rm -f -- "$TIMS_INSTALLER_COPY"; fi' EXIT

# ───────────────────────────── settings ─────────────────────────────
REPO="https://github.com/MightyB2B/tims.git"
REF="main"
DIR="/opt/tims"
MODE=""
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

# Native mode: who TIMS runs as, and where its settings and data live.
SVC_USER="tims"
NATIVE_HOME="/var/lib/tims"
NATIVE_ENV="/etc/tims/tims.env"
UNIT="/etc/systemd/system/tims.service"
NODE_MAJOR=24
APP_PORT=3000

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

# Adds an apt repository with its signing key, readable by apt.
add_apt_repo() {
  local name="$1" key_url="$2" line="$3" key="/etc/apt/keyrings/$1.gpg"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "$key_url" | gpg --dearmor --yes -o "$key"
  chmod 644 "$key"
  printf '%s\n' "${line//@KEY@/$key}" >"/etc/apt/sources.list.d/$name.list"
  chmod 644 "/etc/apt/sources.list.d/$name.list"
}

# Runs a build command with only the system Node on the PATH, so a Node from elsewhere
# (nvm, /usr/local) can't be picked up by npm's "#!/usr/bin/env node".
clean_env() { env -i HOME=/root PATH=/usr/bin:/bin:/usr/sbin:/sbin NEXT_TELEMETRY_DISABLED=1 "$@"; }

# ───────────────────────────── arguments ─────────────────────────────
while (($#)); do
  case "$1" in
    --mode) MODE="${2:-}"; shift 2 ;;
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

[[ $EUID -eq 0 ]] || { printf 'Run it as root: sudo bash %s\n' "${TIMS_INSTALLER_NAME:-$0}" >&2; exit 1; }
[[ -z $MODE || $MODE == docker || $MODE == native ]] || { printf -- '--mode must be docker or native\n' >&2; exit 2; }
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
printf '%sA firewall, HTTPS through Caddy, backups and updates. Safe to run again to upgrade.%s\n' "$D" "$N"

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

# What's here already decides the mode of an upgrade.
FOUND=""
if [[ -f $NATIVE_ENV && -f $UNIT ]]; then FOUND=native
elif [[ -d $DIR/.git && -f $DIR/.env ]]; then FOUND=docker
fi
UPGRADE=0
if [[ -n $FOUND ]]; then
  UPGRADE=1
  if [[ -n $MODE && $MODE != "$FOUND" ]]; then
    die "TIMS is already installed here in $FOUND mode. Switching to $MODE isn't automatic: back up, remove the old install, then run this again."
  fi
  MODE=$FOUND
  ok "TIMS is already installed ($MODE mode): this run upgrades it and keeps your settings and data"
fi

# ───────────────────────────── 2. how TIMS runs ─────────────────────────────
step "How TIMS runs"
if [[ -z $MODE ]]; then
  if ((ASSUME_YES)) || [[ ! -t 0 ]]; then
    MODE=docker
  else
    info "1) Docker (recommended): TIMS and Caddy run in containers, set up for you."
    info "2) Native: no Docker. Node.js and Caddy are installed from their apt repositories, and"
    info "   TIMS runs under systemd as its own \"$SVC_USER\" system user. Suits bare-metal servers."
    while true; do
      choice=$(ask "Choose 1 or 2" 1)
      case "$choice" in
        1) MODE=docker; break ;;
        2) MODE=native; break ;;
        *) warn "Type 1 or 2." ;;
      esac
    done
  fi
fi
if [[ $MODE == native ]]; then
  ENV="$NATIVE_ENV"
  DATA_DIR="$NATIVE_HOME/data"
  APP_DIR="$DIR/app"
  ok "Native: TIMS runs under systemd as the \"$SVC_USER\" user; data in $DATA_DIR"
else
  ENV="$DIR/.env"
  DATA_DIR="$DIR/data"
  APP_UID=1000 # the "node" user inside the TIMS image
  ok "Docker: TIMS and Caddy run in containers; data in $DATA_DIR"
fi

# Ports must be free on a new install (an upgrade's own Caddy and TIMS hold them already).
if ((!UPGRADE)) && command -v ss >/dev/null; then
  ports='( sport = :80 or sport = :443 )'
  [[ $MODE == native ]] && ports="( sport = :80 or sport = :443 or sport = :$APP_PORT )"
  busy=$(ss -Hltnp "$ports" 2>/dev/null | grep -v docker-proxy || true)
  # A native install that stopped part-way has already installed and started Caddy.
  if [[ $MODE == native ]]; then busy=$(printf '%s\n' "$busy" | grep -v '"caddy"' || true); fi
  if [[ -n $busy ]]; then
    warn "Something else is using a port TIMS needs (80, 443$([[ $MODE == native ]] && echo ", $APP_PORT")):"
    printf '%s\n' "$busy" | sed 's/^/      /'
    die "Stop that service (for example: systemctl disable --now nginx apache2), then run this again."
  fi
fi

# ───────────────────────────── 3. domain ─────────────────────────────
step "Choosing the address"
if ((UPGRADE)); then
  current=$(get_env "$ENV" TIMS_DOMAIN)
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

# ───────────────────────────── 4. packages ─────────────────────────────
step "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl git gnupg openssl sqlite3 ufw cron >/dev/null
ok "git, openssl, sqlite3, ufw, cron"

if [[ $MODE == docker ]]; then
  if docker compose version >/dev/null 2>&1; then
    ok "Docker $(docker version --format '{{.Server.Version}}' 2>/dev/null || echo installed), $(docker compose version --short)"
  else
    info "Installing Docker from Docker's own package repository…"
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu %s stable\n' \
      "$(dpkg --print-architecture)" "${UBUNTU_CODENAME:-$VERSION_CODENAME}" >/etc/apt/sources.list.d/docker.list
    chmod 644 /etc/apt/sources.list.d/docker.list
    apt-get update -qq
    apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
    systemctl enable --now docker >/dev/null 2>&1 || true
    ok "Docker $(docker version --format '{{.Server.Version}}'), $(docker compose version --short)"
  fi
else
  node_major=$(/usr/bin/node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
  if [[ $node_major != "$NODE_MAJOR" ]]; then
    info "Installing Node.js $NODE_MAJOR from NodeSource's package repository…"
    add_apt_repo nodesource https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
      "deb [signed-by=@KEY@] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main"
    apt-get update -qq
    apt-get install -y -qq nodejs >/dev/null
  fi
  ok "Node.js $(/usr/bin/node --version)"
  if ! command -v caddy >/dev/null; then
    info "Installing Caddy from Caddy's own package repository…"
    add_apt_repo caddy https://dl.cloudsmith.io/public/caddy/stable/gpg.key \
      "deb [signed-by=@KEY@] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main"
    apt-get update -qq
    apt-get install -y -qq caddy >/dev/null
  fi
  ok "Caddy $(caddy version | awk '{print $1}')"
fi

# ───────────────────────────── 5. swap ─────────────────────────────
step "Memory for the build"
# Building TIMS needs about 2 GB. Small servers get a swap file so the build doesn't run out.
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

# ───────────────────────────── 6. firewall ─────────────────────────────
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

# ───────────────────────────── 7. security updates ─────────────────────────────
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

# ───────────────────────────── 8. code ─────────────────────────────
step "Getting TIMS ($REF)"
if [[ -d $DIR/.git ]]; then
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

# ───────────────────────────── 9. user and settings ─────────────────────────────
step "Settings"
if [[ $MODE == native ]]; then
  # A system account with no password, no login shell and no home of its own to log in to.
  if ! id "$SVC_USER" >/dev/null 2>&1; then
    useradd --system --user-group --home-dir "$NATIVE_HOME" --no-create-home \
      --shell /usr/sbin/nologin --comment "TIMS app" "$SVC_USER"
    ok "Created the \"$SVC_USER\" system user (no password, no login shell)"
  else
    ok "Using the existing \"$SVC_USER\" system user"
  fi
  APP_UID=$(id -u "$SVC_USER")
  install -d -o "$SVC_USER" -g "$SVC_USER" -m 700 "$NATIVE_HOME" "$DATA_DIR" "$NATIVE_HOME/cache"
  install -d -o root -g "$SVC_USER" -m 750 "$(dirname "$NATIVE_ENV")"
  # The code is root's; the tims group may only pass through to the built app.
  # Nothing in the source may be writable by anyone but root (the running app/ is set up below).
  find "$DIR" -path "$APP_DIR" -prune -o \( ! -user root -o ! -group root \) -exec chown -h root:root {} +
  find "$DIR" -path "$APP_DIR" -prune -o ! -type l -perm /022 -exec chmod go-w {} +
  chgrp "$SVC_USER" "$DIR"
  chmod 750 "$DIR"
fi

if [[ ! -f $ENV ]]; then
  cp "$DIR/.env.example" "$ENV"
  set_env "$ENV" TIMS_TAG_PREFIX "$TAG_PREFIX"
  ok "Created $ENV"
fi
if [[ $MODE == native ]]; then
  chown "root:$SVC_USER" "$ENV" && chmod 640 "$ENV" # TIMS reads it; only root changes it
else
  chmod 600 "$ENV"
fi
set_env "$ENV" TIMS_DOMAIN "$DOMAIN"
if [[ $(get_env "$ENV" TIMS_SESSION_SECRET | tr -d '[:space:]' | wc -c) -lt 32 ]]; then
  set_env "$ENV" TIMS_SESSION_SECRET "$(openssl rand -hex 32)"
  ok "Generated a new session secret"
else
  ok "Kept the existing session secret"
fi
ok "Domain $DOMAIN, tag prefix $(get_env "$ENV" TIMS_TAG_PREFIX)"
info "Carrier tracking keys are optional; see docs/DEPLOY.md to add them to $ENV."

if [[ $MODE == docker ]]; then
  mkdir -p "$DATA_DIR"
  chown "$APP_UID:$APP_UID" "$DATA_DIR"
  chmod 700 "$DATA_DIR"
fi
ok "Data folder $DATA_DIR (only the app's user can open it)"

# ───────────────────────────── 10. backups ─────────────────────────────
step "Nightly backups"
if ((SKIP_BACKUPS)); then
  info "Skipped (--skip-backups)."
else
  install -d -m 700 "$BACKUP_DIR"
  cat >/usr/local/sbin/tims-backup <<EOF
#!/usr/bin/env bash
# Nightly consistent snapshot of the TIMS database (photos are in $DATA_DIR/photos). Keeps 14 days.
# sqlite3 runs as the app's user (uid $APP_UID): run as root, it could leave root-owned -wal/-shm
# files that TIMS then can't open.
set -euo pipefail
umask 077
db="$DATA_DIR/tims.db"
[[ -f \$db ]] || exit 0
tmp="$DATA_DIR/.backup.db"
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
  info "Copy $BACKUP_DIR and $DATA_DIR/photos off the server too (restic or rclone)."
fi

# ───────────────────────────── 11. build and start ─────────────────────────────
step "Building and starting TIMS"
info "The first build takes a few minutes${D} (output in $LOG)${N}"
cd "$DIR"

if [[ $MODE == docker ]]; then
  docker compose build --pull >>"$LOG" 2>&1 || die "The build failed. The end of $LOG says why."
  docker compose up -d --remove-orphans >>"$LOG" 2>&1 || die "TIMS didn't start. Try: cd $DIR && docker compose logs"
  ok "Containers started"
else
  # The same steps as the Dockerfile: install exactly what the lockfile says (no install scripts),
  # build, then assemble what the server needs to run.
  clean_env npm ci --ignore-scripts --no-audit --no-fund >>"$LOG" 2>&1 || die "npm ci failed. The end of $LOG says why."
  clean_env npm run build >>"$LOG" 2>&1 || die "The build failed. The end of $LOG says why."
  new="$DIR/app.new"
  rm -rf "$new"
  cp -a .next/standalone "$new"
  mkdir -p "$new/.next" "$new/scripts"
  cp -a .next/static "$new/.next/static"
  cp -a drizzle "$new/drizzle"
  cp scripts/reset-link.mjs "$new/scripts/"
  # Next's runtime cache goes to TIMS's own writable folder; the app itself stays read-only.
  rm -rf "$new/.next/cache"
  ln -s "$NATIVE_HOME/cache" "$new/.next/cache"
  chown -R "root:$SVC_USER" "$new"
  chmod -R u=rwX,g=rX,o= "$new"
  rm -rf "$DIR/app.old"
  [[ -d $APP_DIR ]] && mv "$APP_DIR" "$DIR/app.old"
  mv "$new" "$APP_DIR"
  rm -rf "$DIR/app.old"
  ok "Built into $APP_DIR (owned by root, readable by $SVC_USER)"

  cat >"$UNIT" <<EOF
# Written by the TIMS installer (scripts/install.sh). Re-running the installer rewrites it.
[Unit]
Description=TIMS (Tech Inventory Management System)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$SVC_USER
Group=$SVC_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$NATIVE_ENV
Environment=NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 TIMS_DATA_DIR=$DATA_DIR HOSTNAME=127.0.0.1 PORT=$APP_PORT
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=5
UMask=0077

# The same limits as the container: read-only system, writable data only, no privileges.
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=$NATIVE_HOME
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
ProtectProc=invisible
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
CapabilityBoundingSet=
AmbientCapabilities=
SystemCallArchitectures=native
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK

[Install]
WantedBy=multi-user.target
EOF
  chmod 644 "$UNIT"

  # Caddy: the repository's Caddyfile, pointed at the local TIMS instead of the container.
  caddyfile=/etc/caddy/Caddyfile
  if [[ -f $caddyfile ]] && ! grep -q 'Written by the TIMS installer' "$caddyfile"; then
    cp "$caddyfile" "$caddyfile.before-tims"
    info "Saved the previous Caddyfile as $caddyfile.before-tims"
  fi
  {
    printf '# Written by the TIMS installer (scripts/install.sh) from the repository Caddyfile.\n'
    sed -e "s|{\$TIMS_DOMAIN}|$DOMAIN|" -e "s|reverse_proxy tims:3000|reverse_proxy 127.0.0.1:$APP_PORT|" "$DIR/Caddyfile"
  } >"$caddyfile"
  chmod 644 "$caddyfile"
  caddy validate --config "$caddyfile" --adapter caddyfile >>"$LOG" 2>&1 || die "The Caddyfile didn't validate. The end of $LOG says why."

  # Account recovery helper: runs reset-link.mjs as the tims user with TIMS's settings.
  cat >/usr/local/sbin/tims-reset-link <<EOF
#!/usr/bin/env bash
# Prints a one-time password reset link for a TIMS user. Usage: tims-reset-link <username> [--reset-two-step]
exec systemd-run --quiet --pipe --wait --collect --uid=$SVC_USER --gid=$SVC_USER \\
  -p EnvironmentFile=$NATIVE_ENV -p WorkingDirectory=$APP_DIR \\
  -E NODE_ENV=production -E TIMS_DATA_DIR=$DATA_DIR \\
  /usr/bin/node scripts/reset-link.mjs "\$@"
EOF
  chmod 750 /usr/local/sbin/tims-reset-link

  systemctl daemon-reload
  systemctl enable --quiet tims caddy
  systemctl restart tims
  systemctl reload caddy 2>/dev/null || systemctl restart caddy
  ok "tims.service and Caddy started"
fi

printf '    Waiting for TIMS to answer'
up=0
for _ in $(seq 1 60); do
  if [[ $MODE == docker ]]; then
    state=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q tims)" 2>/dev/null || echo starting)
    [[ $state == healthy ]] && up=1
  else
    [[ $(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$APP_PORT/login" || true) == 200 ]] && up=1
  fi
  ((up)) && break
  printf '.'
  sleep 3
done
printf '\n'
if ((!up)); then
  if [[ $MODE == docker ]]; then die "TIMS didn't become healthy. See: cd $DIR && docker compose logs tims"; fi
  die "TIMS didn't start. See: journalctl -u tims -n 50"
fi
ok "TIMS is up"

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
  if [[ $MODE == docker ]]; then info "check with: cd $DIR && docker compose logs caddy"; else info "check with: journalctl -u caddy -n 50"; fi
fi
if [[ $MODE == docker ]]; then docker image prune -f >/dev/null 2>&1 || true; fi

# ───────────────────────────── setup link ─────────────────────────────
# Read as the app's user, for the same reason as the backup job.
users=$(setpriv --reuid="$APP_UID" --regid="$APP_UID" --clear-groups sqlite3 -readonly "$DATA_DIR/tims.db" 'SELECT count(*) FROM "user";' 2>/dev/null || true)
[[ $users =~ ^[0-9]+$ ]] || users="?"
link=""
if [[ $users == 0 || $users == "?" ]]; then
  # With no accounts, TIMS prints a setup link each time it starts, and only the newest works.
  # Restart it and take the link it prints now: one already in the logs may have expired (24 h)
  # or been lost when the container was recreated.
  step "Owner setup link"
  if [[ $MODE == docker ]]; then
    since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    docker compose restart tims >>"$LOG" 2>&1 || true
  else
    since=$(date '+%Y-%m-%d %H:%M:%S')
    systemctl restart tims
  fi
  printf '    Waiting for a fresh link'
  for _ in $(seq 1 40); do
    if [[ $MODE == docker ]]; then
      logs=$(docker compose logs --no-log-prefix --since "$since" tims 2>/dev/null || true)
    else
      logs=$(journalctl -u tims --since "$since" -o cat --no-pager 2>/dev/null || true)
    fi
    link=$(printf '%s\n' "$logs" | grep -oE 'https?://[^[:space:]]+/welcome#[A-Za-z0-9_-]+' | tail -n1 || true)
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
    warn "TIMS didn't print a setup link. See the logs (commands below)."
  fi
fi

# ───────────────────────────── done ─────────────────────────────
if ((UPGRADE)); then done_word=upgraded; else done_word=installed; fi
{
  printf '\n%s%sTIMS is %s.%s\n\n' "$B" "$G" "$done_word" "$N"
  printf '  Address     https://%s\n' "$DOMAIN"
  if [[ $MODE == docker ]]; then
    printf '  Installed   %s in Docker  (settings in .env, data in data/)\n' "$DIR"
  else
    printf '  Installed   %s, running as the "%s" user under systemd\n' "$APP_DIR" "$SVC_USER"
    printf '  Settings    %s\n' "$NATIVE_ENV"
    printf '  Data        %s\n' "$DATA_DIR"
  fi
  if [[ -n $link ]]; then
    printf '\n  %sCreate the Owner account with this one-time link (valid 24 hours):%s\n\n' "$B" "$N"
    printf '    %s\n\n' "$link"
    printf '  It is kept out of the install log. Anyone who opens it first becomes the Owner, so use it now.\n'
    printf '  Lost it, or it expired? Run this installer again for a new one.\n'
  elif [[ $users == 0 ]]; then
    printf '\n  %sNo accounts yet, and TIMS printed no setup link.%s Check the logs below.\n' "$Y" "$N"
  else
    printf '\n  Sign in with your existing account. Locked out? See "Locked out" below.\n'
  fi
  if [[ $MODE == docker ]]; then
    printf '\n  Useful commands (run in %s):\n' "$DIR"
    printf '    Upgrade        sudo bash scripts/install.sh\n'
    printf '    Logs           docker compose logs -f tims\n'
    printf '    Restart        docker compose restart\n'
    printf '    Locked out     docker compose exec tims node scripts/reset-link.mjs <username>\n'
  else
    printf '\n  Useful commands:\n'
    printf '    Upgrade        sudo bash %s/scripts/install.sh\n' "$DIR"
    printf '    Logs           journalctl -u tims -f\n'
    printf '    Restart        sudo systemctl restart tims\n'
    printf '    Locked out     sudo tims-reset-link <username>\n'
  fi
  printf '    Backup now     sudo /usr/local/sbin/tims-backup\n\n'
} >&3
printf '%s · finished (%s, %s)\n' "$(date -Is)" "$done_word" "$MODE" >>"$LOG"

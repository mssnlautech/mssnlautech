#!/usr/bin/env bash
# Sets up (or brings up to date) the server that runs the whole site: Caddy for HTTPS in front,
# then two copies of the site side by side:
#   production  frontend 127.0.0.1:3000, backend 127.0.0.1:10000, user mssn, /srv/mssn
#   staging     frontend 127.0.0.1:3100, backend 127.0.0.1:10100, user mssn-staging,
#               /srv/mssn-staging; demo data only, capped so production always wins
# Any Ubuntu 24.04 x86_64 server. See deploy/server/README.md.
#
# Run as root from a copy of this folder:  sudo bash setup.sh "<host> [<host> ...]" [production|staging]
# The Server Deploy workflow runs it before every deploy, so it is safe to run again: packages and
# Node are only installed when missing, and nothing that is already right is touched.
#
# Hosts: the host names of that copy of the site (production when not said), remembered in
# /etc/mssn/sites/<copy>.hosts; Caddy serves both copies' hosts. www.<name> redirects to <name>.
# HTTPS certificates are requested automatically, so only list hosts whose DNS already points here.
set -euo pipefail
umask 022

die() { echo "setup: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run as root (sudo bash setup.sh ...)"
[ "$(uname -m)" = x86_64 ] || die "expected an x86_64 server, found $(uname -m)"

here="$(cd "$(dirname "$0")" && pwd)"
read -r -a hosts <<< "${1:-}"
target="${2:-production}"
[ "${#hosts[@]}" -gt 0 ] || die 'usage: setup.sh "<host> [<host> ...]" [production|staging]'
[[ $target == production || $target == staging ]] || die "the copy of the site must be production or staging, not: $target"
host_re='^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
for h in "${hosts[@]}"; do
  [[ $h =~ $host_re ]] || die "not a host name: $h"
done

NODE_MAJOR=22
export DEBIAN_FRONTEND=noninteractive
apt_get() { apt-get -o DPkg::Lock::Timeout=300 -y "$@"; }

# ── Packages ────────────────────────────────────────────────────────────────────────────────
if [ ! -f /etc/apt/sources.list.d/caddy-stable.list ]; then
  echo "Adding Caddy's package repository"
  apt_get update
  apt_get install debian-keyring debian-archive-keyring apt-transport-https curl gnupg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key |
    gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
fi

packages=(caddy curl xz-utils libjemalloc2 unattended-upgrades)
missing=()
for p in "${packages[@]}"; do
  dpkg-query -W -f='${Status}' "$p" 2>/dev/null | grep -q "install ok installed" || missing+=("$p")
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "Installing: ${missing[*]}"
  apt_get update
  apt_get install "${missing[@]}"
fi

# Security updates install themselves every day. If one needs a reboot, the server reboots at
# 03:00 UTC (04:00 in Nigeria); the site is back about a minute later.
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
cat > /etc/apt/apt.conf.d/52mssn-unattended-upgrades <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "03:00";
EOF

# ── Swap ────────────────────────────────────────────────────────────────────────────────────
# Headroom for memory spikes (image resizing, busy minutes) instead of the kernel killing a service.
if ! swapon --show=NAME --noheadings | grep -q .; then
  echo "Adding a 2 GB swap file"
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# ── Unused system services ──────────────────────────────────────────────────────────────────
# Stock Ubuntu runs a few services a one-disk cloud server never uses; on a 1 GB server their
# ~60 MB is better left to the site. They are masked, not just disabled, because D-Bus or a timer
# would otherwise start them again on demand. Sockets and timers come before their services so
# nothing restarts a service that was just stopped. To bring one back: systemctl unmask --now <unit>
#   ModemManager  mobile-broadband modems          multipathd  disks reached by several paths (SAN)
#   fwupd         firmware for physical hardware   udisks2     desktop disk mounting
for unit in ModemManager.service multipathd.socket multipathd.service fwupd-refresh.timer fwupd.service udisks2.service; do
  case "$(systemctl is-enabled "$unit" 2>/dev/null || true)" in
    "" | not-found | masked*) continue ;;
  esac
  echo "Turning off an unused service: $unit"
  systemctl mask --now "$unit" >/dev/null 2>&1 || echo "setup: could not turn off $unit; left as it was" >&2
done

# ── Node.js ─────────────────────────────────────────────────────────────────────────────────
# The latest Node 22 release from nodejs.org, checked against its published SHA-256.
# To update Node later: sudo MSSN_UPDATE_NODE=1 bash setup.sh "<hosts>", then redeploy.
if ! /usr/local/bin/node --version 2>/dev/null | grep -q "^v${NODE_MAJOR}\." || [ "${MSSN_UPDATE_NODE:-0}" = 1 ]; then
  base="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  tmp="$(mktemp -d)"
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  file="$(grep -m 1 -oE "node-v${NODE_MAJOR}\.[0-9]+\.[0-9]+-linux-x64\.tar\.xz" "$tmp/SHASUMS256.txt" || true)"
  [ -n "$file" ] || die "could not find the Node ${NODE_MAJOR} download"
  echo "Installing ${file%.tar.xz}"
  curl -fsSL "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && grep " ${file}\$" SHASUMS256.txt | sha256sum --check --status) || die "Node download failed its checksum"
  rm -rf /opt/node.new
  mkdir -p /opt/node.new
  tar -xJf "$tmp/$file" -C /opt/node.new --strip-components=1 --no-same-owner
  rm -rf /opt/node.old
  [ -d /opt/node ] && mv /opt/node /opt/node.old
  mv /opt/node.new /opt/node
  rm -rf /opt/node.old "$tmp"
  ln -sfn /opt/node/bin/node /usr/local/bin/node
fi

# ── Service users, folders, secrets ─────────────────────────────────────────────────────────
# Staging has its own user: a process can read the environment of every process of its own user,
# so sharing one would let staging code read production's database URL and secrets.
for user in mssn mssn-staging; do
  id "$user" >/dev/null 2>&1 || useradd --system --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin "$user"
done
install -d -m 755 -o root -g root /srv/mssn /srv/mssn/releases /srv/mssn-staging /srv/mssn-staging/releases
install -d -m 755 -o root -g root /var/cache/mssn
install -d -m 750 -o mssn -g mssn /var/cache/mssn/next
install -d -m 750 -o mssn-staging -g mssn-staging /var/cache/mssn/next-staging
install -d -m 700 -o root -g root /etc/mssn /etc/mssn/staging /etc/mssn/sites

# The frontend and backend share one proxy secret. Both run here, so it is generated here and
# nobody has to copy it anywhere. Loaded after backend.env, so it wins over a copied value.
if [ ! -s /etc/mssn/proxy-secret.env ]; then
  echo "Generating the proxy secret"
  (umask 077 && echo "BACKEND_PROXY_SECRET=$(openssl rand -hex 32)" > /etc/mssn/proxy-secret.env)
fi

# The backend's settings (database, auth, email...). Filled in by hand once: see the README.
if [ ! -f /etc/mssn/backend.env ]; then
  install -m 600 -o root -g root "$here/backend.env.example" /etc/mssn/backend.env
  echo "Created /etc/mssn/backend.env from the template. Fill it in before the backend can start."
fi

# Staging's own secrets, never production's. Everything is generated here; the two database URLs
# come from: sudo mssn-deploy --staging --set-database ... (README: "Staging").
if [ ! -s /etc/mssn/staging/proxy-secret.env ]; then
  (umask 077 && echo "BACKEND_PROXY_SECRET=$(openssl rand -hex 32)" > /etc/mssn/staging/proxy-secret.env)
fi
if [ "$target" = staging ] && [ ! -f /etc/mssn/staging/backend.env ]; then
  site=""
  for h in "${hosts[@]}"; do [[ $h == www.* ]] || { site="$h"; break; }; done
  [ -n "$site" ] || die "staging needs a host that is not www.*"
  echo "Creating staging's settings in /etc/mssn/staging (then: mssn-deploy --staging --set-database)"
  (
    umask 077
    cat > /etc/mssn/staging/backend.env <<EOF
# Staging backend settings (demo data only). Generated by setup.sh. Root-only.
# Written by: sudo mssn-deploy --staging --set-database <pooled host> <direct host>
DATABASE_URL=
APP_URL=https://$site
TRUSTED_ORIGINS=https://$site
NEWSLETTER_CONFIRM_REDIRECT_URL=https://$site/newsletter/confirmed
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
AUDIT_HMAC_SECRET=$(openssl rand -hex 32)
# Cloudflare's always-passes test key (allowed only with SITE_ENV=staging).
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
# Never used: on staging, emails go to the log (journalctl -u mssn-staging-backend).
BREVO_API_KEY=staging-sends-no-email
MAIL_FROM_ADDRESS=noreply@mssnlautech.org
MAIL_FROM_NAME=MSSN LAUTECH (staging)
BREVO_LIST_ID=1
BREVO_DOI_TEMPLATE_ID=1
LOG_LEVEL=info
EOF
    cat > /etc/mssn/staging/migrate.env <<EOF
# Used only by mssn-deploy --staging, to apply migrations. Written by --set-database.
DATABASE_URL_UNPOOLED=
EOF
    cat > /etc/mssn/staging/seed.env <<EOF
# Password of the demo accounts the first staging deploy creates (see the README).
STAGING_DEMO_PASSWORD=$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-20)
EOF
  )
fi

# ── Deploy script and services ──────────────────────────────────────────────────────────────
install -m 755 -o root -g root "$here/mssn-deploy.sh" /usr/local/sbin/mssn-deploy
units=(mssn-backend.service mssn-frontend.service mssn-staging-backend.service mssn-staging-frontend.service)
units_changed=0
for unit in "${units[@]}"; do
  if ! cmp -s "$here/$unit" "/etc/systemd/system/$unit"; then
    install -m 644 -o root -g root "$here/$unit" "/etc/systemd/system/$unit"
    units_changed=1
  fi
done
if [ "$units_changed" = 1 ]; then
  systemctl daemon-reload
  systemctl enable "${units[@]}" >/dev/null
fi

# ── Caddy ───────────────────────────────────────────────────────────────────────────────────
# This copy's hosts are remembered, so a deploy of one copy keeps serving the other's.
printf '%s\n' "${hosts[*]}" > "/etc/mssn/sites/$target.hosts"
[ -s /etc/mssn/sites/production.hosts ] ||
  die "production's hosts are not known yet: deploy production first (or write them to /etc/mssn/sites/production.hosts)"
read -r -a production_hosts < /etc/mssn/sites/production.hosts
staging_hosts=()
[ -s /etc/mssn/sites/staging.hosts ] && read -r -a staging_hosts < /etc/mssn/sites/staging.hosts
for h in "${staging_hosts[@]}"; do
  for p in "${production_hosts[@]}"; do
    [ "$h" != "$p" ] || die "$h is listed for both production and staging"
  done
done

# site_block <host> <frontend port> <backend port> [extra line]
site_block() {
  echo
  if [[ $1 == www.* ]]; then
    printf '%s {\n\tredir https://%s{uri} permanent\n}\n' "$1" "${1#www.}"
  else
    printf '%s {\n\timport mssn_site %s %s\n%s}\n' "$1" "$2" "$3" "${4:+$'\t'$4$'\n'}"
  fi
}
caddyfile="$(mktemp)"
{
  cat "$here/Caddyfile.base"
  for h in "${production_hosts[@]}"; do site_block "$h" 3000 10000; done
  # Staging is never indexed: robots.txt and the pages say so too.
  for h in "${staging_hosts[@]}"; do site_block "$h" 3100 10100 'header X-Robots-Tag "noindex, nofollow"'; done
} > "$caddyfile"
if ! cmp -s "$caddyfile" /etc/caddy/Caddyfile; then
  caddy validate --adapter caddyfile --config "$caddyfile" >/dev/null || die "the new Caddyfile is not valid; the old one is still in place"
  install -m 644 -o root -g root "$caddyfile" /etc/caddy/Caddyfile
  systemctl enable caddy.service >/dev/null
  if systemctl is-active --quiet caddy.service; then systemctl reload caddy.service; else systemctl start caddy.service; fi
  echo "Caddy now serves: ${production_hosts[*]} ${staging_hosts[*]}"
fi
rm -f "$caddyfile"

echo "Server setup is up to date."

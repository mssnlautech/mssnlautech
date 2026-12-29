#!/usr/bin/env bash
# Sets up (or brings up to date) the server that runs the whole site: Caddy for
# HTTPS in front, the Next.js frontend on 127.0.0.1:3000 and the Fastify backend on
# 127.0.0.1:10000. Any Ubuntu 24.04 x86_64 server (DigitalOcean, Lightsail, ...). See
# deploy/server/README.md.
#
# Run as root from a copy of this folder:  sudo bash setup.sh "<host> [<host> ...]"
# The Server Deploy workflow runs it before every deploy, so it is safe to run again: packages and
# Node are only installed when missing, and nothing that is already right is touched.
#
# Hosts: every host listed is served, except www.<name>, which redirects to <name>. HTTPS
# certificates are requested automatically, so only list hosts whose DNS already points here.
set -euo pipefail
umask 022

die() { echo "setup: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run as root (sudo bash setup.sh ...)"
[ "$(uname -m)" = x86_64 ] || die "expected an x86_64 server, found $(uname -m)"

here="$(cd "$(dirname "$0")" && pwd)"
read -r -a hosts <<< "${1:-}"
[ "${#hosts[@]}" -gt 0 ] || die 'usage: setup.sh "<host> [<host> ...]"'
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

# ── Service user, folders, secrets ──────────────────────────────────────────────────────────
id mssn >/dev/null 2>&1 || useradd --system --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin mssn
install -d -m 755 -o root -g root /srv/mssn /srv/mssn/releases
install -d -m 755 -o root -g root /var/cache/mssn
install -d -m 750 -o mssn -g mssn /var/cache/mssn/next
install -d -m 700 -o root -g root /etc/mssn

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

# ── Deploy script and services ──────────────────────────────────────────────────────────────
install -m 755 -o root -g root "$here/mssn-deploy.sh" /usr/local/sbin/mssn-deploy
units_changed=0
for unit in mssn-backend.service mssn-frontend.service; do
  if ! cmp -s "$here/$unit" "/etc/systemd/system/$unit"; then
    install -m 644 -o root -g root "$here/$unit" "/etc/systemd/system/$unit"
    units_changed=1
  fi
done
if [ "$units_changed" = 1 ]; then
  systemctl daemon-reload
  systemctl enable mssn-backend.service mssn-frontend.service >/dev/null
fi

# ── Caddy ───────────────────────────────────────────────────────────────────────────────────
caddyfile="$(mktemp)"
{
  cat "$here/Caddyfile.base"
  for h in "${hosts[@]}"; do
    echo
    if [[ $h == www.* ]]; then
      printf '%s {\n\tredir https://%s{uri} permanent\n}\n' "$h" "${h#www.}"
    else
      printf '%s {\n\timport mssn_site\n}\n' "$h"
    fi
  done
} > "$caddyfile"
if ! cmp -s "$caddyfile" /etc/caddy/Caddyfile; then
  caddy validate --adapter caddyfile --config "$caddyfile" >/dev/null || die "the new Caddyfile is not valid; the old one is still in place"
  install -m 644 -o root -g root "$caddyfile" /etc/caddy/Caddyfile
  systemctl enable caddy.service >/dev/null
  if systemctl is-active --quiet caddy.service; then systemctl reload caddy.service; else systemctl start caddy.service; fi
  echo "Caddy now serves: ${hosts[*]}"
fi
rm -f "$caddyfile"

echo "Server setup is up to date."

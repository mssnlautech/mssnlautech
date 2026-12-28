#!/usr/bin/env bash
# Installed by setup.sh as /usr/local/sbin/mssn-deploy. Run as root (sudo).
#
#   mssn-deploy <release.tgz> <git sha>   unpack a release built by the Server Deploy workflow,
#                                          switch to it, restart both services and check them;
#                                          on failure, switch back to the release before it
#   mssn-deploy --rollback                 go back to the release before the current one
#   mssn-deploy --status                   which release is live, and whether the services are up
#
# Releases live in /srv/mssn/releases/<UTC time>-<short sha>; /srv/mssn/current points at the
# live one. The last few are kept for --rollback.
set -euo pipefail
umask 022

RELEASES=/srv/mssn/releases
CURRENT=/srv/mssn/current
NEXT_CACHE=/var/cache/mssn/next
KEEP=5

die() { echo "mssn-deploy: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run as root (sudo mssn-deploy ...)"

releases_newest_first() { find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*-*' | sort -r; }
current_release() { [ -L "$CURRENT" ] && readlink -f "$CURRENT" || true; }

switch_to() {
  ln -sfn "$1" "$CURRENT.new"
  mv -Tf "$CURRENT.new" "$CURRENT"
}

restart_services() {
  systemctl restart mssn-backend.service
  systemctl restart mssn-frontend.service
}

# The backend's /ready also reaches the database, so like every path but /health it only answers
# requests that carry the proxy secret (setup.sh's /etc/mssn/proxy-secret.env). The header goes to
# curl on stdin, so the secret never shows up in the process list.
backend_ready() {
  local secret
  secret="$(sed -n 's/^BACKEND_PROXY_SECRET=//p' /etc/mssn/proxy-secret.env)"
  [ -n "$secret" ] || return 1
  printf 'X-Mssn-Proxy-Secret: %s\n' "$secret" |
    curl -fsS -o /dev/null --max-time 5 -H @- http://127.0.0.1:10000/ready
}

# Both must answer: the backend's /ready and the home page.
healthy() {
  local i
  for i in $(seq 1 45); do
    if backend_ready &&
      curl -fsS -o /dev/null --max-time 15 http://127.0.0.1:3000/; then
      return 0
    fi
    sleep 2
  done
  return 1
}

show_logs() {
  echo "── backend log (last 30 lines) ──" >&2
  journalctl -u mssn-backend.service -n 30 --no-pager >&2 || true
  echo "── frontend log (last 30 lines) ──" >&2
  journalctl -u mssn-frontend.service -n 30 --no-pager >&2 || true
}

cleanup() {
  local live
  live="$(current_release)"
  releases_newest_first | tail -n +$((KEEP + 1)) | while read -r dir; do
    [ "$dir" = "$live" ] || rm -rf "$dir"
  done
  find "$RELEASES" -mindepth 1 -maxdepth 1 -name '.incoming-*' -mmin +60 -exec rm -rf {} +
}

deploy() {
  local archive=$1 revision=$2
  [[ $revision =~ ^[0-9a-f]{7,40}$ ]] || die "not a git sha: $revision"
  [ -f "$archive" ] || die "no such file: $archive"

  local name dir incoming previous
  name="$(date -u +%Y%m%d%H%M%S)-${revision:0:7}"
  dir="$RELEASES/$name"
  incoming="$RELEASES/.incoming-$name"

  rm -rf "$incoming"
  mkdir -p "$incoming"
  tar -xzf "$archive" -C "$incoming" --no-same-owner --no-same-permissions
  [ -f "$incoming/backend/dist/server.js" ] && [ -f "$incoming/frontend/server.js" ] ||
    { rm -rf "$incoming"; die "the archive is missing backend/dist/server.js or frontend/server.js"; }

  # Code belongs to root and is read-only for the services. Next.js may write under its own
  # .next folder, so that one belongs to the service user. Its cache (resized images) is shared
  # between releases.
  chown -R root:root "$incoming"
  chmod -R a+rX,go-w "$incoming"
  rm -rf "$incoming/frontend/.next/cache"
  ln -s "$NEXT_CACHE" "$incoming/frontend/.next/cache"
  chown -R mssn:mssn "$incoming/frontend/.next"
  mv "$incoming" "$dir"

  previous="$(current_release)"
  switch_to "$dir"
  restart_services

  if healthy; then
    echo "Live: $name ($revision)"
    cleanup
    return 0
  fi

  echo "mssn-deploy: the new release did not come up." >&2
  show_logs
  if [ -n "$previous" ] && [ -d "$previous" ]; then
    switch_to "$previous"
    restart_services
    rm -rf "$dir"
    if healthy; then
      echo "mssn-deploy: switched back to $(basename "$previous"), which is up." >&2
    else
      echo "mssn-deploy: switched back to $(basename "$previous"), but it is not up either." >&2
    fi
  else
    echo "mssn-deploy: there is no earlier release to switch back to." >&2
    echo "mssn-deploy: if this is the first deploy, fill in /etc/mssn/backend.env, then: sudo systemctl restart mssn-backend mssn-frontend" >&2
  fi
  exit 1
}

rollback() {
  local live previous
  live="$(current_release)"
  [ -n "$live" ] || die "nothing is deployed yet"
  previous="$(releases_newest_first | awk -v live="$live" 'seen { print; exit } $0 == live { seen = 1 }')"
  [ -n "$previous" ] || die "there is no release older than $(basename "$live")"
  switch_to "$previous"
  restart_services
  if healthy; then
    echo "Live: $(basename "$previous") (rolled back from $(basename "$live"))"
  else
    show_logs
    die "rolled back to $(basename "$previous"), but it is not up"
  fi
}

status() {
  local live
  live="$(current_release)"
  if [ -n "$live" ]; then echo "Live release: $(basename "$live")"; else echo "Live release: none"; fi
  echo "Releases kept:"
  releases_newest_first | sed 's|.*/|  |'
  for unit in caddy mssn-backend mssn-frontend; do
    printf '%-14s %s\n' "$unit" "$(systemctl is-active "$unit.service" || true)"
  done
}

case "${1:-}" in
  --rollback) rollback ;;
  --status) status ;;
  -h | --help | "") sed -n '2,13p' "$0" ;;
  *) [ $# -eq 2 ] || die "usage: mssn-deploy <release.tgz> <git sha>"; deploy "$1" "$2" ;;
esac

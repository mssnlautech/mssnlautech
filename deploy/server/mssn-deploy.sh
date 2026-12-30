#!/usr/bin/env bash
# Installed by setup.sh as /usr/local/sbin/mssn-deploy. Run as root (sudo).
#
#   mssn-deploy [--staging] <release.tgz> <git sha>   unpack a release built by the Server Deploy
#                                          workflow, switch to it, restart both services and check
#                                          them; on failure, switch back to the release before it
#   mssn-deploy [--staging] --rollback     go back to the release before the current one
#   mssn-deploy [--staging] --status       which release is live, and whether the services are up
#   mssn-deploy --staging --set-database <pooled host> <direct host>
#                                          point staging at its Neon branch (README: Staging)
#   mssn-deploy --staging --bootstrap-sql <newest migration on production>
#                                          print the one-time SQL for a new schema-only branch
#
# Production by default; --staging works on the staging copy instead (staging.mssnlautech.org).
# Releases live in /srv/mssn/releases/<UTC time>-<short sha> (staging: /srv/mssn-staging/...);
# current points at the live one. The last few are kept for --rollback.
#
# Staging deploys also apply the release's database migrations before switching, and fill an
# empty staging database with the demo data afterwards. Production migrations stay manual.
set -euo pipefail
umask 022

die() { echo "mssn-deploy: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run as root (sudo mssn-deploy ...)"

STAGING=0
if [ "${1:-}" = --staging ]; then STAGING=1; shift; fi
if [ "$STAGING" = 1 ]; then
  ROOT=/srv/mssn-staging
  NEXT_CACHE=/var/cache/mssn/next-staging
  SECRETS=/etc/mssn/staging
  SERVICE_USER=mssn-staging
  BACKEND=mssn-staging-backend
  FRONTEND=mssn-staging-frontend
  BACKEND_PORT=10100
  FRONTEND_PORT=3100
  KEEP=3
else
  ROOT=/srv/mssn
  NEXT_CACHE=/var/cache/mssn/next
  SECRETS=/etc/mssn
  SERVICE_USER=mssn
  BACKEND=mssn-backend
  FRONTEND=mssn-frontend
  BACKEND_PORT=10000
  FRONTEND_PORT=3000
  KEEP=5
fi
RELEASES=$ROOT/releases
CURRENT=$ROOT/current

releases_newest_first() { find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*-*' | sort -r; }
current_release() { [ -L "$CURRENT" ] && readlink -f "$CURRENT" || true; }

switch_to() {
  ln -sfn "$1" "$CURRENT.new"
  mv -Tf "$CURRENT.new" "$CURRENT"
}

restart_services() {
  systemctl restart "$BACKEND.service"
  systemctl restart "$FRONTEND.service"
}

# The backend's /ready also reaches the database, so like every path but /health it only answers
# requests that carry the proxy secret (setup.sh's proxy-secret.env). The header goes to curl on
# stdin, so the secret never shows up in the process list.
backend_ready() {
  local secret
  secret="$(sed -n 's/^BACKEND_PROXY_SECRET=//p' "$SECRETS/proxy-secret.env")"
  [ -n "$secret" ] || return 1
  printf 'X-Mssn-Proxy-Secret: %s\n' "$secret" |
    curl -fsS -o /dev/null --max-time 5 -H @- "http://127.0.0.1:$BACKEND_PORT/ready"
}

# Both must answer: the backend's /ready and the home page.
healthy() {
  local i
  for i in $(seq 1 45); do
    if backend_ready &&
      curl -fsS -o /dev/null --max-time 15 "http://127.0.0.1:$FRONTEND_PORT/"; then
      return 0
    fi
    sleep 2
  done
  return 1
}

show_logs() {
  echo "── backend log (last 30 lines) ──" >&2
  journalctl -u "$BACKEND.service" -n 30 --no-pager >&2 || true
  echo "── frontend log (last 30 lines) ──" >&2
  journalctl -u "$FRONTEND.service" -n 30 --no-pager >&2 || true
}

# A value from one of the env files, read by root without printing it.
env_value() { sed -n "s/^$2=//p" "$1" 2>/dev/null | tail -n 1; }
# The database host, without Neon's -pooler suffix (the pooled and direct URLs of one database
# differ only by it).
db_host() { sed -E 's#^[a-z]+://([^@/]*@)?([^:/?]+).*#\2#; s#-pooler\.#.#' <<< "$1"; }

# Staging only: refuse staging database URLs that lead to production's database, before anything
# writes to it.
check_staging_database() {
  local app migrator production
  app="$(env_value "$SECRETS/backend.env" DATABASE_URL)"
  migrator="$(env_value "$SECRETS/migrate.env" DATABASE_URL_UNPOOLED)"
  [ -n "$app" ] && [ -n "$migrator" ] ||
    die "staging has no database yet: sudo mssn-deploy --staging --set-database <pooled host> <direct host> (README: Staging)"
  production="$(env_value /etc/mssn/backend.env DATABASE_URL)"
  [ -n "$production" ] || return 0
  if [ "$(db_host "$app")" = "$(db_host "$production")" ] || [ "$(db_host "$migrator")" = "$(db_host "$production")" ]; then
    die "a staging database URL leads to production's database; refusing to deploy"
  fi
}

# Runs one of the release's backend scripts (dist/<name>.js) as the staging service user, with
# staging's settings plus the given env file, sandboxed like the service. Output goes to this log.
run_staging_task() {
  local dir=$1 script=$2 extra_env=$3
  shift 3
  systemd-run --quiet --wait --pipe --collect \
    --unit="mssn-staging-${script}-$$" \
    --uid="$SERVICE_USER" --gid="$SERVICE_USER" \
    --working-directory="$dir/backend" \
    -p EnvironmentFile="$SECRETS/backend.env" \
    -p EnvironmentFile="$SECRETS/proxy-secret.env" \
    -p EnvironmentFile="$extra_env" \
    -p NoNewPrivileges=yes -p PrivateTmp=yes -p ProtectSystem=strict -p ProtectHome=yes \
    -p ProtectProc=invisible -p MemoryMax=300M -p RuntimeMaxSec=600 \
    --setenv=NODE_ENV=production --setenv=SITE_ENV=staging --setenv=TRUST_PROXY=1 \
    --setenv=MIGRATIONS_DIR="$dir/backend/migrations" \
    /usr/local/bin/node "dist/$script.js" "$@"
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
  chown -R "$SERVICE_USER:$SERVICE_USER" "$incoming/frontend/.next"
  mv "$incoming" "$dir"

  # Staging: the new schema first. If a migration fails, the old release stays live.
  if [ "$STAGING" = 1 ]; then
    [ -f "$dir/backend/dist/migrate.js" ] && [ -d "$dir/backend/migrations" ] ||
      { rm -rf "$dir"; die "the archive has no backend/dist/migrate.js or backend/migrations"; }
    check_staging_database
    if ! run_staging_task "$dir" migrate "$SECRETS/migrate.env"; then
      rm -rf "$dir"
      die "the staging migrations failed; the live release was not changed"
    fi
  fi

  previous="$(current_release)"
  switch_to "$dir"
  restart_services

  if healthy; then
    echo "Live: $name ($revision)"
    cleanup
    # Staging: demo data, the first time (it does nothing once the database has members).
    if [ "$STAGING" = 1 ] && ! run_staging_task "$dir" seed-staging "$SECRETS/seed.env"; then
      die "the release is live, but the demo data could not be added (see above)"
    fi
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
    echo "mssn-deploy: if this is the first deploy, fill in $SECRETS/backend.env, then: sudo systemctl restart $BACKEND $FRONTEND" >&2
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
  for unit in caddy "$BACKEND" "$FRONTEND"; do
    printf '%-22s %s\n' "$unit" "$(systemctl is-active "$unit.service" || true)"
  done
}

# Staging only: writes staging's two database URLs, as mssn_app (pooled, for the app) and
# mssn_migrator (direct, for migrations). Passwords are generated the first time and kept after
# that, so pointing staging at a new branch only changes the hosts. They are never printed.
set_database() {
  local pooled=$1 direct=$2 app_pw migrator_pw
  local host_re='^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
  [[ $pooled =~ $host_re && $pooled == *-pooler.* ]] || die "the first host must be the branch's pooled host (it contains -pooler)"
  [[ $direct =~ $host_re && $direct != *-pooler.* ]] || die "the second host must be the branch's direct host (without -pooler)"
  [ -f "$SECRETS/backend.env" ] && [ -f "$SECRETS/migrate.env" ] ||
    die "run a staging deploy (or setup.sh with staging) first, so $SECRETS has its settings files"
  password_of() { env_value "$1" "$2" | sed -nE 's#^[a-z]+://[^:/@]+:([0-9a-f]{64})@.*#\1#p'; }
  app_pw="$(password_of "$SECRETS/backend.env" DATABASE_URL)"
  migrator_pw="$(password_of "$SECRETS/migrate.env" DATABASE_URL_UNPOOLED)"
  [ -n "$app_pw" ] || app_pw="$(openssl rand -hex 32)"
  [ -n "$migrator_pw" ] || migrator_pw="$(openssl rand -hex 32)"
  set_line() { # file key value: replace the key's line, or add it
    local tmp
    tmp="$(mktemp "$1.XXXXXX")"
    grep -v "^$2=" "$1" > "$tmp" || true
    printf '%s=%s\n' "$2" "$3" >> "$tmp"
    chmod 600 "$tmp"
    mv -f "$tmp" "$1"
  }
  set_line "$SECRETS/backend.env" DATABASE_URL "postgresql://mssn_app:$app_pw@$pooled/neondb?sslmode=verify-full"
  set_line "$SECRETS/migrate.env" DATABASE_URL_UNPOOLED "postgresql://mssn_migrator:$migrator_pw@$direct/neondb?sslmode=verify-full"
  unset app_pw migrator_pw
  echo "Staging's database: the app uses $pooled, migrations use $direct."
  echo "Next, for a new branch: sudo mssn-deploy --staging --bootstrap-sql <newest migration on production>"
}

# Staging only: prints the bootstrap SQL (src/staging/bootstrap.ts), from the live staging release
# or, before there is one, production's (the same code from main).
bootstrap_sql() {
  local release
  release="$(current_release)"
  [ -n "$release" ] || release="$(readlink -f /srv/mssn/current 2>/dev/null || true)"
  [ -n "$release" ] && [ -f "$release/backend/dist/staging-bootstrap.js" ] ||
    die "no release with backend/dist/staging-bootstrap.js on this server yet"
  run_staging_task "$release" staging-bootstrap "$SECRETS/migrate.env" "$1"
}

case "${1:-}" in
  --rollback) rollback ;;
  --status) status ;;
  --set-database)
    [ "$STAGING" = 1 ] && [ $# -eq 3 ] || die "usage: mssn-deploy --staging --set-database <pooled host> <direct host>"
    set_database "$2" "$3" ;;
  --bootstrap-sql)
    [ "$STAGING" = 1 ] && [ $# -eq 2 ] || die "usage: mssn-deploy --staging --bootstrap-sql <newest migration on production, e.g. 0023_...>"
    [[ $2 =~ ^[0-9]{4}_[a-z0-9_]+$ ]] || die "not a migration name: $2"
    bootstrap_sql "$2" ;;
  -h | --help | "") sed -n '2,20p' "$0" ;;
  *) [ $# -eq 2 ] || die "usage: mssn-deploy [--staging] <release.tgz> <git sha>"; deploy "$1" "$2" ;;
esac

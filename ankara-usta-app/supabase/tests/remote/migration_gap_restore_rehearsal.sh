#!/usr/bin/env bash
set -euo pipefail

# Fixed loopback destination. This script is only for the disposable Actions database.
[[ "${GITHUB_ACTIONS:-}" == true && -n "${RUNNER_TEMP:-}" && -n "${REHEARSAL_DIR:-}" ]]
[[ "$REHEARSAL_DIR" == "$RUNNER_TEMP/orkestra-migration-rehearsal" ]]
db='postgresql://postgres:postgres@127.0.0.1:54322/postgres'
psql_local=(psql -X "$db" -v ON_ERROR_STOP=1)
cd "$REHEARSAL_DIR"

scalar() { "${psql_local[@]}" -Atqc "$1"; }

integrity_check() {
  local count
  count=$(scalar 'SELECT count(*) FROM public.quotes q WHERE NOT EXISTS (SELECT 1 FROM public.service_requests r WHERE r.id=q.request_id)') || return 1
  if [[ "$count" != 0 ]]; then
    printf 'Backup blocked: %s quotes without a matching request\n' "$count" >&2
    return 42
  fi
}

backup_fixture() {
  local target=$1 table
  integrity_check || return $?
  local -a containers
  mapfile -t containers < <(docker ps --filter publish=54322 --format '{{.ID}}')
  [[ "${#containers[@]}" -eq 1 ]] || return 1
  mkdir "$target" || return 1
  for table in auth.users public.tradesperson_profiles public.service_requests public.quotes; do
    docker exec "${containers[0]}" pg_dump -U postgres -d postgres --data-only --no-owner --no-privileges --table="$table" > "$target/$table.sql" || return 1
    # Recent pg_dump versions may emit a psql restrict wrapper unsupported by the runner client.
    sed -i '/^\\restrict /d; /^\\unrestrict /d' "$target/$table.sql" || return 1
  done
  "${psql_local[@]}" -c '\copy public.user_roles (user_id, role) TO STDOUT WITH (FORMAT csv)' > "$target/roles.csv"
}

backup_fixture "$REHEARSAL_DIR/healthy-backup"
echo 'Healthy v20 fixture exported after integrity check'

# Seed legacy damage only in the disposable source. Keep its validated FK.
"${psql_local[@]}" <<'SQL'
BEGIN;
SET LOCAL session_replication_role = replica;
UPDATE public.quotes
SET request_id = '77777777-7777-4777-8777-777777777777'
WHERE id IN ('66666666-6666-4666-8666-666666666661','66666666-6666-4666-8666-666666666662');
COMMIT;
SQL
test "$(scalar 'SELECT count(*) FROM public.quotes q WHERE NOT EXISTS (SELECT 1 FROM public.service_requests r WHERE r.id=q.request_id)')" -eq 2
blocked=0
backup_fixture "$REHEARSAL_DIR/rejected-backup" || blocked=$?
test "$blocked" -eq 42
test ! -e "$REHEARSAL_DIR/rejected-backup"
echo 'Negative scenario passed: both orphan quotes detected and export prevented'

supabase stop --no-backup
supabase db start
test "$(scalar 'SELECT count(*) FROM supabase_migrations.schema_migrations')" -eq 20
test "$(scalar 'SELECT count(*) FROM public.quotes')" -eq 0
test "$(scalar 'SELECT count(*) FROM public.service_requests')" -eq 0
test "$(scalar 'SELECT count(*) FROM auth.users')" -eq 0

# Auth INSERT triggers can regenerate customer roles. Load the saved role rows
# through a temporary table and merge them explicitly to avoid duplicates.
backup="$REHEARSAL_DIR/healthy-backup"
"${psql_local[@]}" --single-transaction \
  -f "$backup/auth.users.sql" \
  -c 'CREATE TEMP TABLE restored_roles AS SELECT user_id, role FROM public.user_roles WITH NO DATA' \
  -c "\\copy restored_roles (user_id, role) FROM '$backup/roles.csv' WITH (FORMAT csv)" \
  -c 'INSERT INTO public.user_roles (user_id, role) SELECT user_id, role FROM restored_roles ON CONFLICT DO NOTHING' \
  -f "$backup/public.tradesperson_profiles.sql" \
  -f "$backup/public.service_requests.sql" \
  -f "$backup/public.quotes.sql"
integrity_check
test "$(scalar 'SELECT count(*) FROM auth.users')" -eq 3
test "$(scalar 'SELECT count(*) FROM public.user_roles' )" -eq "$(wc -l < "$backup/roles.csv")"
test "$(scalar 'SELECT count(*) FROM public.service_requests')" -eq 6
test "$(scalar 'SELECT count(*) FROM public.quotes')" -eq 2
echo 'Healthy fixture restored into an empty v20 instance; v32 migration and assertions follow'

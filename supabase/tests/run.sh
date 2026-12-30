#!/bin/sh
# Runs the database checks in a throwaway Postgres. Needs Docker.
set -e
cd "$(dirname "$0")/.."
box=$(docker run -d --rm -e POSTGRES_PASSWORD=test postgis/postgis:17-3.5)
trap 'docker kill "$box" >/dev/null' EXIT
until docker exec "$box" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do sleep 1; done
for check in "${@:-places accounts}"; do for name in $check; do
  docker exec "$box" createdb -U postgres -T template0 "$name"
  # What Supabase sets up before the first migration.
  { cat <<'SQL'
do $$ begin create role anon; create role authenticated; create role service_role bypassrls; exception when duplicate_object then null; end $$;
create schema auth; create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
grant usage on schema auth to anon, authenticated;
create schema extensions; grant usage on schema extensions to anon, authenticated, service_role;
create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
SQL
    cat migrations/*.sql; } | docker exec -i "$box" psql -q -v ON_ERROR_STOP=1 -U postgres -d "$name" >/dev/null
  docker exec -i "$box" psql -q -v ON_ERROR_STOP=1 -U postgres -d "$name" < "tests/$name.sql" >/dev/null
  echo "$name: passed"
done; done

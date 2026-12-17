-- Schéma KAR-PARK pour PostgreSQL (Supabase). Mêmes tables et ordre de colonnes que la base SQLite locale.
create table if not exists fleet (id integer primary key check (id=1), payload text not null, revision integer not null default 0);
create table if not exists users (id text primary key, name text not null, email text not null unique, password text not null, role text not null, active integer not null default 1, company_id text not null default '');
create table if not exists sessions (token text primary key, user_id text not null references users(id), expires bigint not null);
create table if not exists audit (id bigserial primary key, date text not null, user_name text not null, action text not null, revision integer);
create table if not exists documents (id text primary key, filename text not null, mime text not null, sha text not null unique, bytes bytea not null, metadata text not null, seq bigserial);
create table if not exists tax_runs (id text primary key, date text not null, user_name text not null, revision integer not null, result text not null);
create table if not exists pool_reservations (id text primary key, payload text not null, seq bigserial);
create table if not exists pool_photos (id text primary key, reservation_id text not null references pool_reservations(id), phase text not null, view text not null, filename text not null, mime text not null, bytes bytea not null, sha text not null, created_at text not null, unique(reservation_id,phase,view));
create table if not exists pool_notifications (id text primary key, user_id text not null references users(id), reservation_id text not null references pool_reservations(id), label text not null, created_at text not null, read_at text);
create table if not exists antai_config (id integer primary key check (id=1), payload text not null);
create table if not exists antai_transmissions (id text primary key, date text not null, user_name text not null, mode text not null, notices text not null, status text not null, detail text not null);
-- Espace salarié (17/12/2026) : rattachement compte ↔ fiche conducteur, factures de charge déposées, paramètres (K-assure).
alter table users add column if not exists driver_id text not null default '';
create table if not exists employee_claims (id text primary key, payload text not null);
create table if not exists employee_config (id integer primary key check (id=1), payload text not null);
-- Révision de la flotte : tenue à jour et contrôlée côté base pour éviter qu'une instance écrase le travail d'une autre.
create or replace function fleet_revision_guard() returns trigger language plpgsql set search_path = public as $$
declare next_rev integer := coalesce((new.payload::json->>'revision')::integer, 0);
begin
 if tg_op = 'UPDATE' and next_rev <> old.revision + 1 and current_setting('kar_park.bulk', true) is distinct from 'on' then
  raise exception 'Les données ont changé dans une autre fenêtre. Actualisez avant de réessayer.' using errcode = 'P0001';
 end if;
 new.revision := next_rev;
 return new;
end $$;
drop trigger if exists fleet_revision on fleet;
create trigger fleet_revision before insert or update on fleet for each row execute function fleet_revision_guard();
-- Accès : uniquement via le serveur (rôle postgres). Les API publiques Supabase n'ont aucun droit.
alter table fleet enable row level security; alter table users enable row level security; alter table sessions enable row level security;
alter table audit enable row level security; alter table documents enable row level security; alter table tax_runs enable row level security;
alter table pool_reservations enable row level security; alter table pool_photos enable row level security; alter table pool_notifications enable row level security;
alter table antai_config enable row level security; alter table antai_transmissions enable row level security;
alter table employee_claims enable row level security; alter table employee_config enable row level security;

-- Aucun droit pour les API publiques Supabase (anon / authenticated) : seul le serveur KAR-PARK accède aux données.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

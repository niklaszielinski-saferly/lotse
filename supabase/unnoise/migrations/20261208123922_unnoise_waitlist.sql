-- Unnoise B2C: Warteliste mit Double-Opt-in. Gehoert ins Supabase-Projekt "unnoise" (eu-central-1), nicht zu Saferly.
create schema if not exists unnoise_private;
revoke all on schema unnoise_private from public, anon, authenticated;
grant usage on schema unnoise_private to service_role;

create table unnoise_private.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  email_norm text generated always as (lower(trim(email))) stored unique,
  source text not null default 'warteliste' check (source in ('warteliste','checklisten')),
  ref_code text not null unique default substr(replace(gen_random_uuid()::text,'-',''),1,8),
  referred_by text,
  confirm_token_hash text not null,
  status text not null default 'pending' check (status in ('pending','confirmed','unsubscribed')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  last_mail_at timestamptz
);
alter table unnoise_private.waitlist enable row level security;
revoke all on unnoise_private.waitlist from public, anon, authenticated;
grant select, insert, update, delete on unnoise_private.waitlist to service_role;
comment on table unnoise_private.waitlist is 'Unnoise B2C Warteliste mit Double-Opt-in. Unbestätigte Einträge nach 30 Tagen löschen.';

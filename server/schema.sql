-- shortcut: one idempotent file; once released, change the schema only with new numbered migrations (amh's rule)
create table if not exists pages (
  id uuid primary key,
  scope text not null default 'personal' check (scope in ('global', 'personal')),
  owner_sub text not null,
  owner_name text not null,
  doc jsonb not null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists pages_owner on pages (owner_sub);
create table if not exists page_shares (
  page_id uuid not null references pages (id) on delete cascade,
  sub text not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  primary key (page_id, sub)
);
create index if not exists page_shares_sub on page_shares (sub);
create table if not exists sessions (
  id_hash text primary key,
  sub text not null,
  name text not null,
  expires_at timestamptz not null
);
create table if not exists audit (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_sub text not null,
  action text not null,
  page_id uuid,
  detail jsonb
);

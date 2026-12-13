-- Chạy đoạn SQL này 1 lần duy nhất trong Supabase -> SQL Editor -> New query -> Run

create table if not exists public.locket_users (
  id uuid primary key,
  username text unique not null,
  display_name text not null,
  avatar_emoji text not null default '👑',
  password_hash text not null,
  invite_code text unique not null,
  widget_token text unique not null,
  friends jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.locket_sessions (
  token text primary key,
  user_id uuid not null references public.locket_users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.locket_moments (
  id uuid primary key,
  author_id uuid not null references public.locket_users(id) on delete cascade,
  media_type text not null default 'image',
  media_url text not null,
  storage_id text not null default '',
  caption text not null default '',
  caption_style text not null default 'gold',
  badge_type text not null default 'none',
  badge_text text not null default '',
  filter text not null default 'none',
  recipients jsonb not null default '["all"]'::jsonb,
  reactions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_locket_moments_created_at on public.locket_moments (created_at desc);
create index if not exists idx_locket_moments_author on public.locket_moments (author_id);
create index if not exists idx_locket_users_widget_token on public.locket_users (widget_token);

grant usage on schema public to service_role;
grant all on table public.locket_users, public.locket_sessions, public.locket_moments to service_role;


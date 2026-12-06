create table if not exists public.uts_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 64),
  is_admin boolean not null default false,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.uts_profiles
  add column if not exists is_admin boolean not null default false,
  add column if not exists last_seen_at timestamptz;

create table if not exists public.uts_messages (
  id bigint generated always as identity primary key,
  channel text not null check (channel in ('general-study', 'strategy-games', 'homework-help')),
  sender_id uuid not null,
  content text not null check (char_length(btrim(content)) between 1 and 2000),
  created_at timestamptz not null default now(),
  constraint uts_messages_sender_profile_fkey
    foreign key (sender_id) references public.uts_profiles (user_id) on delete cascade
);

create index if not exists uts_messages_channel_created_at_idx
  on public.uts_messages (channel, created_at desc);

alter table public.uts_profiles enable row level security;
alter table public.uts_messages enable row level security;

drop policy if exists "Authenticated students can view profiles" on public.uts_profiles;
create policy "Authenticated students can view profiles"
  on public.uts_profiles for select to authenticated using (true);

drop policy if exists "Students can create their own profile" on public.uts_profiles;
create policy "Students can create their own profile"
  on public.uts_profiles for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Students can update their own profile" on public.uts_profiles;
create policy "Students can update their own profile"
  on public.uts_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Authenticated students can read messages" on public.uts_messages;
create policy "Authenticated students can read messages"
  on public.uts_messages for select to authenticated using (true);

drop policy if exists "Students can send messages as themselves" on public.uts_messages;
create policy "Students can send messages as themselves"
  on public.uts_messages for insert to authenticated
  with check (sender_id = auth.uid());

revoke all on public.uts_profiles from anon, authenticated;
grant select on public.uts_profiles to authenticated;
grant insert (user_id, display_name) on public.uts_profiles to authenticated;
grant update (display_name) on public.uts_profiles to authenticated;
grant select, insert on public.uts_messages to authenticated;
grant usage, select on sequence public.uts_messages_id_seq to authenticated;
grant usage on schema public to authenticated;

create or replace function public.uts_touch_last_seen()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  update public.uts_profiles
  set last_seen_at = now()
  where user_id = auth.uid();

  if not found then
    raise exception using errcode = 'P0002', message = 'Profile not found';
  end if;
end;
$$;

create or replace function public.uts_admin_list_users()
returns table (
  user_id uuid,
  display_name text,
  last_seen_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.uts_profiles as admin_profile
    where admin_profile.user_id = auth.uid()
      and admin_profile.is_admin
  ) then
    raise exception using errcode = '42501', message = 'Cloud administrator access required';
  end if;

  return query
    select profile.user_id, profile.display_name, profile.last_seen_at, profile.created_at
    from public.uts_profiles as profile
    order by profile.last_seen_at desc nulls last, profile.created_at desc;
end;
$$;

revoke all on function public.uts_touch_last_seen() from public, anon;
revoke all on function public.uts_admin_list_users() from public, anon;
grant execute on function public.uts_touch_last_seen() to authenticated;
grant execute on function public.uts_admin_list_users() to authenticated;

create or replace function public.handle_uts_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  preferred_name text;
begin
  preferred_name := nullif(btrim(new.raw_user_meta_data ->> 'display_name'), '');
  if preferred_name is null then
    preferred_name := nullif(split_part(coalesce(new.email, 'Student'), '@', 1), '');
  end if;

  insert into public.uts_profiles (user_id, display_name)
  values (new.id, left(coalesce(preferred_name, 'Student'), 64))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_uts_auth_user_created on auth.users;
create trigger on_uts_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_uts_new_user();

-- Grant cloud administrator status manually from the Supabase SQL Editor.
-- Ordinary authenticated users cannot set or update the is_admin column.

drop policy if exists "Authenticated users can join UTS realtime channels" on realtime.messages;
create policy "Authenticated users can join UTS realtime channels"
  on realtime.messages for select to authenticated using (true);

drop policy if exists "Authenticated users can send UTS realtime events" on realtime.messages;
create policy "Authenticated users can send UTS realtime events"
  on realtime.messages for insert to authenticated with check (true);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'uts_messages'
  ) then
    execute 'alter publication supabase_realtime add table public.uts_messages';
  end if;
end;
$$;

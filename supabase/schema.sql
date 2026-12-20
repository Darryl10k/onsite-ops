-- On-site ops: database setup for Supabase.
-- Paste all of this into Supabase > SQL Editor > New query, then press Run. Running it again is safe.

-- 1. Staff profiles. Everyone you invite gets a row here. Managers get role 'admin'.
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  full_name text,
  role text not null default 'staff' check (role in ('admin','staff')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_staff() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid());
$$;

create or replace function public.is_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- 2. All app records (work orders, leads, residents, invoices and so on).
create table if not exists public.records (
  path text primary key,
  kind text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index if not exists records_kind_idx on public.records (kind);

-- 3. Private details (dates of birth, ID info, private files list). Managers only.
create table if not exists public.private_records (
  path text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

-- 4. A simple change history, so you can see who changed what.
create table if not exists public.record_history (
  id bigserial primary key,
  path text not null,
  action text not null,
  data jsonb,
  changed_by uuid default auth.uid(),
  changed_at timestamptz not null default now()
);
create or replace function public.log_record_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.record_history (path, action, data)
  values (coalesce(new.path, old.path), tg_op, case when tg_op = 'DELETE' then old.data else new.data end);
  return coalesce(new, old);
end $$;
drop trigger if exists records_history on public.records;
create trigger records_history after insert or update or delete on public.records
  for each row execute function public.log_record_change();

-- 5. Row-level security: nobody gets in without signing in.
alter table public.profiles enable row level security;
alter table public.records enable row level security;
alter table public.private_records enable row level security;
alter table public.record_history enable row level security;

drop policy if exists "profiles: read own or manager" on public.profiles;
create policy "profiles: read own or manager" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles: manager edits" on public.profiles;
create policy "profiles: manager edits" on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "records: staff read" on public.records;
create policy "records: staff read" on public.records for select to authenticated using (public.is_staff());
drop policy if exists "records: staff add" on public.records;
create policy "records: staff add" on public.records for insert to authenticated with check (public.is_staff());
drop policy if exists "records: staff change" on public.records;
create policy "records: staff change" on public.records for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "records: staff delete" on public.records;
create policy "records: staff delete" on public.records for delete to authenticated using (public.is_staff());

drop policy if exists "private: managers only" on public.private_records;
create policy "private: managers only" on public.private_records for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "history: managers read" on public.record_history;
create policy "history: managers read" on public.record_history for select to authenticated using (public.is_admin());

-- 6. Live updates, so everyone sees changes without refreshing.
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null; end $$;

-- 7. File storage. Files are private; the app opens them with short-lived links.
insert into storage.buckets (id, name, public) values ('files', 'files', false)
  on conflict (id) do nothing;

drop policy if exists "files: staff read" on storage.objects;
create policy "files: staff read" on storage.objects for select to authenticated
  using (bucket_id = 'files' and public.is_staff() and (name not like 'private/%' or public.is_admin()));
drop policy if exists "files: staff upload" on storage.objects;
create policy "files: staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and public.is_staff() and (name not like 'private/%' or public.is_admin()));
drop policy if exists "files: manager delete" on storage.objects;
create policy "files: manager delete" on storage.objects for delete to authenticated
  using (bucket_id = 'files' and public.is_admin());

-- 8. Keep the helper functions out of the public API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.log_record_change() from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_staff() to authenticated;

-- After you invite yourself and set your password, make yourself a manager.
-- Replace the email below with yours, then run just this line:
-- update public.profiles set role = 'admin' where email = 'you@example.com';

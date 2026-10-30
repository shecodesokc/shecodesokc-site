-- Run this once in the Supabase SQL editor (Project > SQL Editor > New query > paste > Run).
-- It creates the "looking for work" profiles table and the security rules that let
-- anyone read visible profiles, but only the signed-in owner create, edit, or delete their own.

create table if not exists public.work_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  headline text not null check (char_length(headline) between 1 and 120),
  looking_for text check (char_length(looking_for) <= 400),
  skills text check (char_length(skills) <= 300),
  location text check (char_length(location) <= 80),
  work_style text check (work_style in ('in-person', 'hybrid', 'remote', 'any')) default 'any',
  contact_email text check (char_length(contact_email) <= 120),
  linkedin text check (char_length(linkedin) <= 200),
  github text check (char_length(github) <= 200),
  website text check (char_length(website) <= 200),
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists work_profiles_visible_idx on public.work_profiles (visible, updated_at desc);

-- keep updated_at fresh
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists work_profiles_touch on public.work_profiles;
create trigger work_profiles_touch before update on public.work_profiles
  for each row execute function public.touch_updated_at();

-- Row Level Security
alter table public.work_profiles enable row level security;

drop policy if exists "Anyone can read visible profiles" on public.work_profiles;
create policy "Anyone can read visible profiles"
  on public.work_profiles for select
  using (visible = true or auth.uid() = user_id);

drop policy if exists "Owners insert their own profile" on public.work_profiles;
create policy "Owners insert their own profile"
  on public.work_profiles for insert
  with check (auth.uid() = user_id);

drop policy if exists "Owners update their own profile" on public.work_profiles;
create policy "Owners update their own profile"
  on public.work_profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Owners delete their own profile" on public.work_profiles;
create policy "Owners delete their own profile"
  on public.work_profiles for delete
  using (auth.uid() = user_id);

-- Optional: organizers can hide a profile by setting visible = false from the Supabase table editor.

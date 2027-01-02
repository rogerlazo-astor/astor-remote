-- Deliberately minimal test baseline for recovered migrations.
-- Real local Supabase supplies auth.users, auth.uid/jwt, storage and API roles.
-- No production schema dump, account, patient, key or data.
begin;
create table public.astor_profiles(user_id uuid primary key references auth.users(id),role text not null check(role in('patient','staff','admin')));
alter table public.astor_profiles enable row level security;
revoke all on public.astor_profiles from public,anon,authenticated;
grant select on public.astor_profiles to authenticated;
create policy ci_own_profile on public.astor_profiles for select to authenticated using(user_id=(select auth.uid()));
create table public.astor_cases(id uuid);
create table public.astor_case_files(id uuid);
alter table public.astor_cases enable row level security;
alter table public.astor_case_files enable row level security;
revoke all on public.astor_cases,public.astor_case_files from public,anon,authenticated;
create function public.astor_is_staff() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.astor_profiles p where p.user_id=auth.uid() and role in ('staff','admin'))$$;
revoke all on function public.astor_is_staff() from public,anon,authenticated;
grant execute on function public.astor_is_staff() to authenticated;
commit;

begin;
create table public.astor_ocr_pilot_attempts (
 fixture_id text not null check(fixture_id in ('par','realce','generica','ilegible')),
 slot smallint not null check(slot between 1 and 2),
 requested_by uuid not null default auth.uid(),
 requested_at timestamptz not null default now(),
 primary key(fixture_id,slot)
);
alter table public.astor_ocr_pilot_attempts enable row level security;
revoke all on public.astor_ocr_pilot_attempts from public,anon,authenticated;
grant insert(fixture_id,slot) on public.astor_ocr_pilot_attempts to authenticated;
create policy ocr_pilot_attempt_insert on public.astor_ocr_pilot_attempts for insert to authenticated
with check (requested_by=(select auth.uid()) and (select auth.uid()) is not null
 and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true' and (select public.astor_is_staff()));
commit;

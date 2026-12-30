-- Early prescription intake, separate from technical/clinical evaluation.
-- Invitation-only; zero members at launch. No payment, final quote, or clinical release.
begin;
create table public.astor_rx_requests (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references public.astor_intake_members(user_id),
 reviewer_id uuid not null references public.astor_intake_members(user_id),
 site text not null check(site in ('arica','iquique','national')),
 extension text not null check(extension in ('jpg','png','pdf')),
 consent_version text not null check(consent_version='synthetic-pilot-v1'),
 status text not null default 'draft' check(status in ('draft','submitted','clarify','read')),
 version bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(owner_id<>reviewer_id)
);
create index astor_rx_owner_idx on public.astor_rx_requests(owner_id,created_at);
create index astor_rx_reviewer_idx on public.astor_rx_requests(reviewer_id,status);
alter table public.astor_rx_requests enable row level security;
revoke all on public.astor_rx_requests from public,anon,authenticated;
grant select,insert,update on public.astor_rx_requests to authenticated;
create policy rx_read on public.astor_rx_requests for select to authenticated using (
 exists(select 1 from public.astor_intake_members m where m.user_id=(select auth.uid()) and m.active and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true' and
  ((m.role='patient' and astor_rx_requests.owner_id=m.user_id) or (m.role='reviewer' and astor_rx_requests.reviewer_id=m.user_id and astor_rx_requests.status<>'draft')))
);
create policy rx_create on public.astor_rx_requests for insert to authenticated with check (
 owner_id=(select auth.uid()) and exists(select 1 from public.astor_intake_members m where m.user_id=astor_rx_requests.owner_id and m.active and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true' and m.role='patient' and m.reviewer_id=astor_rx_requests.reviewer_id)
);
create policy rx_edit on public.astor_rx_requests for update to authenticated using (
 exists(select 1 from public.astor_intake_members m where m.user_id=(select auth.uid()) and m.active and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true' and
 ((m.role='patient' and astor_rx_requests.owner_id=m.user_id) or (m.role='reviewer' and astor_rx_requests.reviewer_id=m.user_id and astor_rx_requests.status<>'draft')))
) with check (
 exists(select 1 from public.astor_intake_members m where m.user_id=(select auth.uid()) and m.active and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true' and
 ((m.role='patient' and astor_rx_requests.owner_id=m.user_id) or (m.role='reviewer' and astor_rx_requests.reviewer_id=m.user_id and astor_rx_requests.status<>'draft')))
);
-- Fixed path and immutable object. Retake = distinct request; never alter submitted evidence.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('astor-rx-pilot','astor-rx-pilot',false,10485760,array['image/jpeg','image/png','application/pdf']);
-- Explicitly require ownership/assigned reviewer in addition to row-level security.
-- No broad access even for other authenticated staff or another reviewer.
create policy rx_file_read on storage.objects for select to authenticated using (
 bucket_id='astor-rx-pilot' and (select auth.uid()) is not null
 and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true'
 and exists(select 1 from public.astor_rx_requests r
 join public.astor_intake_members m on m.user_id=(select auth.uid()) and m.active
 where storage.objects.name=r.owner_id::text||'/'||r.id::text||'/orden.'||r.extension
 and ((m.role='patient' and r.owner_id=(select auth.uid()))
 or (m.role='reviewer' and r.reviewer_id=(select auth.uid()) and r.status in ('submitted','clarify','read'))))
);
create policy rx_file_insert on storage.objects for insert to authenticated with check (
 bucket_id='astor-rx-pilot' and (select auth.uid()) is not null
 and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true'
 and exists(select 1 from public.astor_rx_requests r
 join public.astor_intake_members m on m.user_id=(select auth.uid()) and m.active and m.role='patient'
 where r.owner_id=(select auth.uid()) and r.status='draft'
 and storage.objects.name=r.owner_id::text||'/'||r.id::text||'/orden.'||r.extension)
);
-- Defense against future broad permissive storage policies.
create policy rx_file_no_update on storage.objects as restrictive for update to authenticated,anon
 using(bucket_id<>'astor-rx-pilot') with check(bucket_id<>'astor-rx-pilot');
create policy rx_file_no_delete on storage.objects as restrictive for delete to authenticated,anon using(bucket_id<>'astor-rx-pilot');
create function public.astor_rx_request_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare m public.astor_intake_members%rowtype;
begin
 select * into m from public.astor_intake_members where user_id=auth.uid();
 if m.user_id is null then raise exception 'Acceso de piloto no autorizado' using errcode='42501'; end if;
 if tg_op='INSERT' then
  if m.role<>'patient' or new.owner_id<>m.user_id or new.reviewer_id<>m.reviewer_id or new.status<>'draft' then
   raise exception 'Solo solicitudes propias en borrador' using errcode='42501';
  end if;
  new.version:=1;new.created_at:=now();new.updated_at:=now();return new;
 end if;
 if (new.id,new.owner_id,new.reviewer_id,new.site,new.extension,new.consent_version,new.created_at,new.version)
    is distinct from (old.id,old.owner_id,old.reviewer_id,old.site,old.extension,old.consent_version,old.created_at,old.version) then
  raise exception 'Identidad, documento o versión inmutable';
 end if;
 if m.role='patient' and old.owner_id=m.user_id then
  if old.status<>'draft' or new.status<>'submitted' then raise exception 'Solo puedes enviar el borrador'; end if;
  if not exists(select 1 from storage.objects o where o.bucket_id='astor-rx-pilot' and o.name=old.owner_id::text||'/'||old.id::text||'/orden.'||old.extension) then raise exception 'Adjunta la orden antes de enviar'; end if;
 elsif m.role='reviewer' and old.reviewer_id=m.user_id then
  if old.status<>'submitted' or new.status not in ('clarify','read') then raise exception 'Solo puedes registrar la revisión de una orden enviada';end if;
 else raise exception 'Operación no autorizada' using errcode='42501';end if;
 new.version:=old.version+1;new.updated_at:=now();return new;
end $$;
revoke all on function public.astor_rx_request_guard() from public,anon,authenticated;
create trigger astor_rx_request_guard_write before insert or update on public.astor_rx_requests for each row execute function public.astor_rx_request_guard();
create table astor_intake_private.rx_events(
 id bigint generated always as identity primary key,
 request_id uuid not null references public.astor_rx_requests(id),
 actor_id uuid not null,from_status text,to_status text not null,occurred_at timestamptz not null default now()
);
alter table astor_intake_private.rx_events enable row level security;
revoke all on astor_intake_private.rx_events from public,anon,authenticated;
create function astor_intake_private.audit_rx() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Actor autenticado requerido';end if;
 if tg_op='INSERT' then insert into astor_intake_private.rx_events(request_id,actor_id,to_status) values(new.id,auth.uid(),new.status);
 elsif old.status is distinct from new.status then insert into astor_intake_private.rx_events(request_id,actor_id,from_status,to_status) values(new.id,auth.uid(),old.status,new.status);end if;
 return new;
end $$;
revoke all on function astor_intake_private.audit_rx() from public,anon,authenticated;
create trigger astor_rx_audit after insert or update on public.astor_rx_requests for each row execute function astor_intake_private.audit_rx();
commit;

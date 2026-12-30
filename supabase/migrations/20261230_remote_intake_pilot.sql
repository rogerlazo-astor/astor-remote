-- Isolated, invitation-only intake pilot; do not enroll real patients until validation.
-- Existing clinical and commercial tables are not altered.
begin;
create schema if not exists astor_intake_private;
revoke all on schema astor_intake_private from public, anon, authenticated;
create table public.astor_intake_members (
 user_id uuid primary key references auth.users(id),
 role text not null check(role in ('patient','reviewer')),
 active boolean not null default false,
 reviewer_id uuid references public.astor_intake_members(user_id),
 check ((role='patient' and reviewer_id is not null and reviewer_id<>user_id) or (role='reviewer' and reviewer_id is null))
);
alter table public.astor_intake_members enable row level security;
revoke all on public.astor_intake_members from public,anon,authenticated;
grant select on public.astor_intake_members to authenticated;
create policy intake_member_self on public.astor_intake_members for select to authenticated using (
 user_id=(select auth.uid()) and active and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true'
);

create table public.astor_intake_cases (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references public.astor_intake_members(user_id),
 reviewer_id uuid not null references public.astor_intake_members(user_id),
 modality text not null check(modality in ('prescription','remote-eval')),
 status text not null default 'draft' check(status in ('draft','submitted','needs_correction','eligible','in_person')),
 version bigint not null default 1,
 details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object' and octet_length(details::text)<=32000),
 review_explanation text check(review_explanation is null or length(btrim(review_explanation)) between 10 and 2000),
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(owner_id<>reviewer_id)
);
create index astor_intake_cases_owner on public.astor_intake_cases(owner_id);
create index astor_intake_cases_reviewer on public.astor_intake_cases(reviewer_id,status);
alter table public.astor_intake_cases enable row level security;
revoke all on public.astor_intake_cases from public, anon, authenticated;
grant select,insert,update on public.astor_intake_cases to authenticated;
create policy intake_case_read on public.astor_intake_cases for select to authenticated using (
 exists(select 1 from public.astor_intake_members m where m.user_id=(select auth.uid()) and
  ((m.role='patient' and owner_id=m.user_id) or (m.role='reviewer' and astor_intake_cases.reviewer_id=m.user_id and astor_intake_cases.status<>'draft')))
);
create policy intake_case_create on public.astor_intake_cases for insert to authenticated with check (
 owner_id=(select auth.uid()) and exists(select 1 from public.astor_intake_members m where m.user_id=owner_id and m.role='patient' and m.reviewer_id=astor_intake_cases.reviewer_id)
);
create policy intake_case_edit on public.astor_intake_cases for update to authenticated using (
 exists(select 1 from public.astor_intake_members m where m.user_id=(select auth.uid()) and
  ((m.role='patient' and owner_id=m.user_id) or (m.role='reviewer' and astor_intake_cases.reviewer_id=m.user_id and astor_intake_cases.status<>'draft')))
) with check (
 exists(select 1 from public.astor_intake_members m where m.user_id=(select auth.uid()) and
  ((m.role='patient' and owner_id=m.user_id) or (m.role='reviewer' and astor_intake_cases.reviewer_id=m.user_id and astor_intake_cases.status<>'draft')))
);

-- Private files, immutable outside draft/correction. No public read, no arbitrary file names.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('astor-intake-pilot','astor-intake-pilot',false,52428800,array['image/jpeg','image/png','image/webp','application/pdf','video/mp4','video/webm','video/quicktime']);
create policy intake_files_read on storage.objects for select to authenticated using (
 bucket_id='astor-intake-pilot' and exists(
 select 1 from public.astor_intake_cases c
 where (storage.foldername(name))[1]=c.owner_id::text and (storage.foldername(name))[2]=c.id::text
 )
);
create policy intake_files_insert on storage.objects for insert to authenticated with check (
 bucket_id='astor-intake-pilot' and array_length(storage.foldername(name),1)=2
 and name ~ '/((left|right)(Dorsal|Plantar|Medial|Lateral|Posterior)\.(jpg|jpeg|png|webp)|(postureFront|postureBack|postureRight|postureLeft)\.(jpg|jpeg|png|webp)|(prescription|studyReport)\.(jpg|jpeg|png|webp|pdf)|gaitVideo\.(mp4|webm|mov))$'
 and exists(select 1 from public.astor_intake_cases c where c.owner_id=(select auth.uid()) and c.status in ('draft','needs_correction')
 and (storage.foldername(name))[1]=c.owner_id::text and (storage.foldername(name))[2]=c.id::text)
);
-- Retakes use upsert on the same key; allow only owner's existing file in editable case.
create policy intake_files_update on storage.objects for update to authenticated using (
 bucket_id='astor-intake-pilot' and exists(select 1 from public.astor_intake_cases c where c.owner_id=(select auth.uid()) and c.status in ('draft','needs_correction')
 and (storage.foldername(name))[1]=c.owner_id::text and (storage.foldername(name))[2]=c.id::text)
) with check (
 bucket_id='astor-intake-pilot' and array_length(storage.foldername(name),1)=2
 and name ~ '/((left|right)(Dorsal|Plantar|Medial|Lateral|Posterior)\.(jpg|jpeg|png|webp)|(postureFront|postureBack|postureRight|postureLeft)\.(jpg|jpeg|png|webp)|(prescription|studyReport)\.(jpg|jpeg|png|webp|pdf)|gaitVideo\.(mp4|webm|mov))$'
 and exists(select 1 from public.astor_intake_cases c where c.owner_id=(select auth.uid()) and c.status in ('draft','needs_correction')
 and (storage.foldername(name))[1]=c.owner_id::text and (storage.foldername(name))[2]=c.id::text)
);
-- Restrict file removal in editable cases; never allow deletion of submitted clinical evidence.
create policy intake_files_delete on storage.objects for delete to authenticated using (
 bucket_id='astor-intake-pilot' and exists(select 1 from public.astor_intake_cases c where c.owner_id=(select auth.uid()) and c.status in ('draft','needs_correction')
 and (storage.foldername(name))[1]=c.owner_id::text and (storage.foldername(name))[2]=c.id::text)
);

create function public.astor_intake_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare m public.astor_intake_members%rowtype; key text; file_keys text[]; d jsonb; n numeric; left_len numeric; right_len numeric;
begin
 select * into m from public.astor_intake_members where user_id=auth.uid();
 if m.user_id is null then raise exception 'Acceso de piloto no autorizado'; end if;
 if tg_op='INSERT' then
  if m.role<>'patient' or new.owner_id<>m.user_id or new.status<>'draft' or new.review_explanation is not null or new.reviewed_at is not null then raise exception 'Crear solo borradores propios'; end if;
  new.reviewer_id:=m.reviewer_id; new.version:=1; new.created_at:=now(); new.updated_at:=now();
  return new;
 end if;
 if (new.id,new.owner_id,new.reviewer_id,new.created_at,new.modality) is distinct from (old.id,old.owner_id,old.reviewer_id,old.created_at,old.modality)
 or new.version<>old.version then raise exception 'Identidad o versión no válida'; end if;
 if m.role='patient' and old.owner_id=m.user_id then
  if old.status not in ('draft','needs_correction') or new.status not in (old.status,'submitted')
  or (new.review_explanation,new.reviewed_at) is distinct from (old.review_explanation,old.reviewed_at) then raise exception 'El paciente solo edita antecedentes pendientes'; end if;
  if new.status='submitted' then
   d:=new.details;
   if coalesce(length(btrim(d->>'fullName')),0)<2 or coalesce(length(btrim(d->>'city')),0)<2 or coalesce(length(btrim(d->>'phone')),0)<7 or coalesce(length(btrim(d->>'diagnosis')),0)<3 then raise exception 'Completa contacto y motivo'; end if;
   if d->'consent' is distinct from 'true'::jsonb or d->>'consentVersion' is distinct from 'pilot-v1-pending-validation' or d->'adult' is distinct from 'true'::jsonb or d->'finalConfirmation' is distinct from 'true'::jsonb then raise exception 'Piloto adulto: revisa consentimiento y confirmación'; end if;
   -- Only numeric JSON, with positive and internally consistent measurements. Not clinically validated.
   foreach key in array array['leftLengthCm','rightLengthCm','leftMttWidthCm','rightMttWidthCm'] loop
    if jsonb_typeof(d->key) is distinct from 'number' then raise exception 'Completa las medidas'; end if;
    n:=(d->>key)::numeric; if n<=0 or n>100 then raise exception 'Medidas inválidas'; end if;
   end loop;
   left_len:=(d->>'leftLengthCm')::numeric; right_len:=(d->>'rightLengthCm')::numeric;
   if (d->>'leftMttWidthCm')::numeric>=left_len or (d->>'rightMttWidthCm')::numeric>=right_len then raise exception 'Revisa largo y ancho'; end if;
   if jsonb_typeof(d->'painScale') is distinct from 'number' then raise exception 'Completa antecedentes'; end if;
   n:=(d->>'painScale')::numeric;
   if n<0 or n>10 then raise exception 'Completa antecedentes'; end if;
   foreach key in array array['hasWound','redFlagNeuropathy','redFlagRecentInjury'] loop
    if jsonb_typeof(d->key) is distinct from 'boolean' then raise exception 'Completa antecedentes'; end if;
   end loop;
   select array_agg(distinct split_part(storage.filename(o.name),'.',1)) into file_keys
   from storage.objects o where o.bucket_id='astor-intake-pilot' and (storage.foldername(o.name))[1]=new.owner_id::text and (storage.foldername(o.name))[2]=new.id::text;
   if not coalesce(file_keys @> array['leftDorsal','leftPlantar','leftMedial','leftLateral','leftPosterior','rightDorsal','rightPlantar','rightMedial','rightLateral','rightPosterior','gaitVideo'],false) then
    raise exception 'Faltan archivos requeridos del piloto'; end if;
   if new.modality='prescription' and not coalesce('prescription'=any(file_keys),false) then raise exception 'Falta orden médica'; end if;
  end if;
 elsif m.role='reviewer' and old.reviewer_id=m.user_id then
  if old.status<>'submitted' or new.status not in ('needs_correction','eligible','in_person') or new.details is distinct from old.details
   or coalesce(length(btrim(new.review_explanation)),0)<10 then raise exception 'Revisión profesional requiere decisión y fundamento'; end if;
  if new.status='eligible' and (new.details->'hasWound'='true'::jsonb or new.details->'redFlagNeuropathy'='true'::jsonb or new.details->'redFlagRecentInjury'='true'::jsonb or (new.details->>'painScale')::numeric>=8) then raise exception 'Requiere revisión presencial según regla conservadora del piloto'; end if;
  new.reviewed_at:=now();
 else raise exception 'Operación no autorizada'; end if;
 new.version:=old.version+1;new.updated_at:=now();return new;
end; $$;
revoke execute on function public.astor_intake_guard() from public,anon,authenticated;
create trigger astor_intake_guard_write before insert or update on public.astor_intake_cases for each row execute function public.astor_intake_guard();

-- Audit contains stage metadata only, not health details; private, not exposed to API.
create table astor_intake_private.events(
 id bigint generated always as identity primary key, case_id uuid not null references public.astor_intake_cases(id),
 actor_id uuid not null, from_status text, to_status text not null, occurred_at timestamptz not null default now()
);
revoke all on astor_intake_private.events from public,anon,authenticated;
alter table astor_intake_private.events enable row level security;
create function astor_intake_private.audit_case() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Auditoría requiere un actor autenticado'; end if;
 if tg_op='INSERT' then insert into astor_intake_private.events(case_id,actor_id,to_status) values(new.id,auth.uid(),new.status);
 elsif old.status is distinct from new.status then insert into astor_intake_private.events(case_id,actor_id,from_status,to_status) values(new.id,auth.uid(),old.status,new.status);
 end if;
 return new;
end; $$;
revoke all on function astor_intake_private.audit_case() from public,anon,authenticated;
create trigger astor_intake_audit after insert or update on public.astor_intake_cases for each row execute function astor_intake_private.audit_case();
commit;

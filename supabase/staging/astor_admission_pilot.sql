-- Synthetic pilot only: migration candidate, not automatic. Default CLOSED.
-- Admission is additional to existing active membership AND assignment; it never grants data access.
-- Pausing new work does not cancel existing requests or orders, revoke clinical access or erase money.
begin;
create table astor_order_private.pilot_admission_control(
 singleton boolean primary key default true check(singleton), accepting boolean not null default false,
 version bigint not null default 1 check(version>=1), updated_at timestamptz not null default now()
);
insert into astor_order_private.pilot_admission_control default values;
create table astor_order_private.pilot_admissions(
 user_id uuid primary key references auth.users(id), enabled boolean not null,
 changed_at timestamptz not null default now(), changed_by uuid not null references auth.users(id)
);
create table astor_order_private.pilot_admission_events(
 version bigint primary key, actor_id uuid not null references auth.users(id),
 action text not null check(action in ('open','pause','admit','withdraw')),
 target_id uuid references auth.users(id), reason text not null check(reason~'^TEST-[A-Z0-9-]{3,64}$'),
 created_at timestamptz not null default now(),
 check((action in ('admit','withdraw'))=(target_id is not null))
);
alter table astor_order_private.pilot_admission_control enable row level security;
alter table astor_order_private.pilot_admissions enable row level security;
alter table astor_order_private.pilot_admission_events enable row level security;
revoke all on astor_order_private.pilot_admission_control,astor_order_private.pilot_admissions,astor_order_private.pilot_admission_events from public,anon,authenticated,service_role;

create function astor_order_private.pilot_admission_status() returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();g astor_order_private.pilot_admission_control%rowtype;is_admin boolean;is_staff boolean;is_patient boolean;admitted boolean;result jsonb;
begin
 is_admin:=astor_order_private.operator_ok(a,'admin');
 is_staff:=exists(select 1 from astor_order_private.operators o where o.user_id=a and astor_order_private.operator_ok(a,o.role))
  or exists(select 1 from public.astor_intake_members m where m.user_id=a and m.role='reviewer' and m.active);
 is_patient:=exists(select 1 from public.astor_intake_members m join public.astor_intake_members v on v.user_id=m.reviewer_id and v.active and v.role='reviewer' where m.user_id=a and m.role='patient' and m.active);
 if not (is_staff or is_patient) then raise exception 'Piloto no disponible' using errcode='42501';end if;
 select * into g from astor_order_private.pilot_admission_control where singleton;
 if not found then raise exception 'Piloto no disponible';end if;
 admitted:=is_patient and exists(select 1 from astor_order_private.pilot_admissions x where x.user_id=a and x.enabled);
 result:=jsonb_build_object('accepting',g.accepting,'version',g.version,'canCreate',g.accepting and admitted,'admin',is_admin);
 if is_admin then
  result:=result||jsonb_build_object('admissions',coalesce((select jsonb_agg(to_jsonb(t)) from (select user_id,enabled from astor_order_private.pilot_admissions order by changed_at desc limit 100)t),'[]'::jsonb));
 end if;
 return result;
end $$;

create function astor_order_private.pilot_admission_change(p_version bigint,p_action text,p_target uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();g astor_order_private.pilot_admission_control%rowtype;was_enabled boolean;
begin
 if not astor_order_private.operator_ok(a,'admin') then raise exception 'Administrador requerido' using errcode='42501';end if;
 if p_action is null or p_action not in('open','pause','admit','withdraw') or p_reason is null or p_reason!~'^TEST-[A-Z0-9-]{3,64}$'
 or ((p_action in('admit','withdraw')) is distinct from (p_target is not null)) then raise exception 'Cambio de prueba inválido';end if;
 -- The same lock serializes admissions, pause/open, and INSERT guards. No split-brain admissions.
 select * into g from astor_order_private.pilot_admission_control where singleton for update;
 if not found or g.version is distinct from p_version then raise exception 'Versión obsoleta' using errcode='40001';end if;
 if p_action in('open','pause') then
  if g.accepting=(p_action='open') then raise exception 'Estado ya registrado';end if;
  update astor_order_private.pilot_admission_control set accepting=(p_action='open') where singleton;
 else
  if p_action='admit' and not exists(select 1 from public.astor_intake_members m join public.astor_intake_members r on r.user_id=m.reviewer_id and r.role='reviewer' and r.active join public.astor_profiles p on p.user_id=m.user_id and p.role='patient' where m.user_id=p_target and m.active and m.role='patient')
  then raise exception 'Paciente de prueba con revisor activo requerido';end if;
  select enabled into was_enabled from astor_order_private.pilot_admissions where user_id=p_target;
  if p_action='withdraw' and was_enabled is distinct from true then raise exception 'Admisión no vigente';end if;
  if p_action='admit' and was_enabled is true then raise exception 'Admisión ya vigente';end if;
  insert into astor_order_private.pilot_admissions(user_id,enabled,changed_by) values(p_target,p_action='admit',a)
   on conflict(user_id) do update set enabled=excluded.enabled,changed_by=excluded.changed_by,changed_at=clock_timestamp();
 end if;
 update astor_order_private.pilot_admission_control set version=version+1,updated_at=clock_timestamp() where singleton returning * into g;
 insert into astor_order_private.pilot_admission_events(version,actor_id,action,target_id,reason) values(g.version,a,p_action,p_target,p_reason);
 return astor_order_private.pilot_admission_status();
end $$;

create function astor_order_private.pilot_admission_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare g astor_order_private.pilot_admission_control%rowtype;a uuid:=astor_order_private.actor();patient uuid;
begin
 if tg_table_schema='public' and tg_table_name='astor_rx_requests' then
  patient:=new.owner_id;
  if a is distinct from patient then raise exception 'Piloto no disponible' using errcode='42501';end if;
 elsif tg_table_schema='astor_order_private' and tg_table_name='orders' then
  patient:=new.patient_id;
  if a is distinct from new.reviewer_id or not astor_order_private.operator_ok(a,'reviewer') then raise exception 'Piloto no disponible' using errcode='42501';end if;
 else raise exception 'Operación no prevista';end if;
 -- Shared row lock lasts through commit. If pause has committed, new INSERT cannot pass.
 select * into g from astor_order_private.pilot_admission_control where singleton for share;
 if not found or not g.accepting then raise exception 'Recepción de nuevos pedidos pausada' using errcode='42501';end if;
 if not exists(select 1 from astor_order_private.pilot_admissions p where p.user_id=patient and p.enabled)
 then raise exception 'Admisión de piloto requerida' using errcode='42501';end if;
 return new;
end $$;
create trigger astor_private_rx_admission before insert on public.astor_rx_requests for each row execute function astor_order_private.pilot_admission_guard();
create trigger astor_private_order_admission before insert on astor_order_private.orders for each row execute function astor_order_private.pilot_admission_guard();
revoke all on function astor_order_private.pilot_admission_status(),astor_order_private.pilot_admission_change(bigint,text,uuid,text),astor_order_private.pilot_admission_guard() from public,anon,authenticated,service_role;
grant execute on function astor_order_private.pilot_admission_status(),astor_order_private.pilot_admission_change(bigint,text,uuid,text) to authenticated;
create function public.astor_pilot_admission_status() returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.pilot_admission_status()$$;
create function public.astor_pilot_admission_change(p_version bigint,p_action text,p_target uuid,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.pilot_admission_change(p_version,p_action,p_target,p_reason)$$;
revoke all on function public.astor_pilot_admission_status(),public.astor_pilot_admission_change(bigint,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.astor_pilot_admission_status(),public.astor_pilot_admission_change(bigint,text,uuid,text) to authenticated;
-- Recipe-only pilot: older clinical routes are historical/read-only, not alternate
-- admission doors. Do not delete rows, revoke SELECT, alter assignment or repair real
-- guest identities here. Never apply this synthetic candidate to a real project without
-- inventory, authorized migration and a continuity plan for historical access.
revoke insert,update,delete,truncate on public.astor_intake_cases,public.astor_cases,public.astor_case_files from public,anon,authenticated;
alter table public.astor_intake_cases enable row level security;
alter table public.astor_cases enable row level security;
alter table public.astor_case_files enable row level security;
-- Restrictive policies still deny if a future grant or permissive policy is added.
create policy astor_pilot_legacy_no_insert on public.astor_intake_cases as restrictive for insert to anon,authenticated with check(false);
create policy astor_pilot_legacy_no_update on public.astor_intake_cases as restrictive for update to anon,authenticated using(false) with check(false);
create policy astor_pilot_legacy_no_delete on public.astor_intake_cases as restrictive for delete to anon,authenticated using(false);
create policy astor_pilot_legacy_no_insert on public.astor_cases as restrictive for insert to anon,authenticated with check(false);
create policy astor_pilot_legacy_no_update on public.astor_cases as restrictive for update to anon,authenticated using(false) with check(false);
create policy astor_pilot_legacy_no_delete on public.astor_cases as restrictive for delete to anon,authenticated using(false);
create policy astor_pilot_legacy_no_insert on public.astor_case_files as restrictive for insert to anon,authenticated with check(false);
create policy astor_pilot_legacy_no_update on public.astor_case_files as restrictive for update to anon,authenticated using(false) with check(false);
create policy astor_pilot_legacy_no_delete on public.astor_case_files as restrictive for delete to anon,authenticated using(false);
-- Existing objects are not removed and their authorized read policies stay unchanged.
create policy astor_pilot_legacy_storage_no_insert on storage.objects as restrictive for insert to anon,authenticated with check(bucket_id not in ('astor-intake-pilot','astor-case-files'));
create policy astor_pilot_legacy_storage_no_update on storage.objects as restrictive for update to anon,authenticated using(bucket_id not in ('astor-intake-pilot','astor-case-files')) with check(bucket_id not in ('astor-intake-pilot','astor-case-files'));
create policy astor_pilot_legacy_storage_no_delete on storage.objects as restrictive for delete to anon,authenticated using(bucket_id not in ('astor-intake-pilot','astor-case-files'));
commit;

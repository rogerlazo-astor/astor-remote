-- ASTOR commercial queue. Does not alter or copy historical clinical rows.
-- Roles remain managed by the existing guarded profile table.
begin;
revoke all privileges on public.astor_cases, public.astor_case_files, public.astor_profiles from anon;
revoke truncate,references,trigger on public.astor_cases, public.astor_case_files, public.astor_profiles from authenticated;
create table public.astor_remote_leads (
 id uuid primary key default gen_random_uuid(),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 version bigint not null default 1,
 contact_name text not null check (length(btrim(contact_name)) between 1 and 120),
 phone text not null check (phone ~ '^\+?[0-9() .-]{7,25}$'),
 city text not null check(length(btrim(city)) between 1 and 100),
 source text not null default 'WhatsApp ASTOR' check (source in ('Web ASTOR Remote','WhatsApp ASTOR','Instagram','Facebook','Paciente anterior','Derivación profesional','Otro')),
 stage text not null default 'Nueva consulta' check(stage in ('Nueva consulta','Contactado','Evaluación coordinada','Cotizado','Pago confirmado','Cerrado','No concretado')),
 next_contact date,
 quote_amount integer check(quote_amount is null or quote_amount between 1 and 10000000),
 paid_amount integer check(paid_amount is null or paid_amount between 1 and 10000000),
 paid_at date,
 payment_ref text check(payment_ref is null or length(btrim(payment_ref)) between 1 and 80),
 payment_verified_by uuid references auth.users(id),
 constraint lead_payment_check check (
   (stage not in ('Pago confirmado','Cerrado') and paid_amount is null and paid_at is null and payment_ref is null and payment_verified_by is null)
   or (stage in ('Pago confirmado','Cerrado') and quote_amount is not null and paid_amount is not null and paid_amount=quote_amount and paid_at is not null and payment_ref is not null and payment_verified_by is not null)
 ),
 constraint lead_quote_check check(stage not in ('Cotizado','Pago confirmado','Cerrado') or quote_amount is not null)
);
alter table public.astor_remote_leads enable row level security;
revoke all on public.astor_remote_leads from anon,authenticated,public;
grant select,insert,update on public.astor_remote_leads to authenticated;
create policy astor_leads_read on public.astor_remote_leads for select to authenticated
 using ((select public.astor_is_staff()) and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
create policy astor_leads_insert on public.astor_remote_leads for insert to authenticated
 with check (created_by=(select auth.uid()) and (select public.astor_is_staff()) and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
create policy astor_leads_update on public.astor_remote_leads for update to authenticated
 using ((select public.astor_is_staff()) and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true')
 with check ((select public.astor_is_staff()) and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
create index astor_remote_leads_follow_up on public.astor_remote_leads(next_contact) where stage not in ('Cerrado','No concretado');
create index astor_remote_leads_created_at on public.astor_remote_leads(created_at desc);
create or replace function public.astor_remote_lead_guard()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   if new.stage<>'Nueva consulta' or new.paid_amount is not null or new.quote_amount is not null or new.payment_verified_by is not null then
     raise exception 'Registrar primero la consulta';
   end if;
   new.created_by:=auth.uid(); new.created_at:=now(); new.updated_at:=now(); new.version:=1;
   return new;
 end if;
 if new.id<>old.id or new.created_by<>old.created_by or new.created_at<>old.created_at then
   raise exception 'No se puede modificar la identidad del registro';
 end if;
 if new.version<>old.version then raise exception 'Registro modificado; actualizar antes de guardar'; end if;
 if old.stage in ('Cerrado','No concretado') and new.stage<>old.stage then raise exception 'Registro cerrado'; end if;
 if old.stage='Pago confirmado' and new.stage not in ('Pago confirmado','Cerrado') then raise exception 'Pago confirmado requiere revisión de administración'; end if;
 if new.stage<>old.stage then
   if new.stage='No concretado' and old.stage in ('Nueva consulta','Contactado','Evaluación coordinada','Cotizado') then null;
   elsif (old.stage,new.stage) in (('Nueva consulta','Contactado'),('Contactado','Evaluación coordinada'),('Evaluación coordinada','Cotizado'),('Cotizado','Pago confirmado'),('Pago confirmado','Cerrado')) then null;
   else raise exception 'Avanza una etapa a la vez'; end if;
 end if;
 if new.stage in ('Pago confirmado','Cerrado') then
   if old.stage in ('Pago confirmado','Cerrado') then
     if (new.quote_amount,new.paid_amount,new.paid_at,new.payment_ref,new.payment_verified_by) is distinct from (old.quote_amount,old.paid_amount,old.paid_at,old.payment_ref,old.payment_verified_by) then raise exception 'Pago conciliado no editable'; end if;
   else
     if new.paid_at>(now() at time zone 'America/Santiago')::date then raise exception 'Fecha de pago futura'; end if;
     new.payment_verified_by:=auth.uid();
   end if;
 else new.payment_verified_by:=null; end if;
 new.version:=old.version+1; new.updated_at:=now();
 return new;
end; $$;
revoke execute on function public.astor_remote_lead_guard() from public,anon,authenticated;
create trigger astor_remote_lead_guard_write before insert or update on public.astor_remote_leads for each row execute function public.astor_remote_lead_guard();
commit;

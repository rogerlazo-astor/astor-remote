-- ASTOR clinical pricing: internal, unapproved references, no Bsale dependency.
-- No patient information or prices are embedded in the repository.
begin;
create table public.astor_catalog_reference (
 catalog_version text not null,
 sku text not null,
 name text not null,
 item_group text not null check (item_group in ('plantar_lab','remote_candidate','clinical_service','clinical_service_review')),
 site text check(site in ('arica','iquique','national')),
 variant text,
 price_clp integer not null check(price_clp between 0 and 100000000),
 reference_date date not null,
 source_list text not null,
 origin text not null,
 currency text not null default 'CLP' check(currency='CLP'),
 tax_treatment text not null default 'unverified' check(tax_treatment='unverified'),
 price_status text not null default 'reference' check(price_status='reference'),
 published boolean not null default false check(not published),
 primary key(catalog_version,sku),
 unique(catalog_version,site,variant),
 check(item_group <> 'plantar_lab' or (site in ('arica','iquique') and variant is not null))
);
alter table public.astor_catalog_reference enable row level security;
revoke all on public.astor_catalog_reference from public,anon,authenticated;
grant select on public.astor_catalog_reference to authenticated;
create policy astor_catalog_staff_select on public.astor_catalog_reference for select to authenticated using (
 (select public.astor_is_staff()) and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true'
);
-- Care path is a commercial routing flag, not clinical content.
alter table public.astor_remote_leads add column care_path text not null default 'unknown'
 check(care_path in ('unknown','prescription','remote-eval'));
-- Preserve the original guard except a direct quote route for a lead with an order.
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
 if old.stage in ('Cotizado','Pago confirmado','Cerrado','No concretado') and new.care_path<>old.care_path then
   raise exception 'No se puede cambiar modalidad después de cotizar o cerrar';
 end if;
 if old.stage in ('Cerrado','No concretado') and new.stage<>old.stage then raise exception 'Registro cerrado'; end if;
 if old.stage='Pago confirmado' and new.stage not in ('Pago confirmado','Cerrado') then raise exception 'Pago confirmado requiere revisión de administración'; end if;
 if new.stage<>old.stage then
   if new.stage='No concretado' and old.stage in ('Nueva consulta','Contactado','Evaluación coordinada','Cotizado') then null;
   elsif (old.stage,new.stage) in (('Nueva consulta','Contactado'),('Contactado','Evaluación coordinada'),('Evaluación coordinada','Cotizado'),('Cotizado','Pago confirmado'),('Pago confirmado','Cerrado')) then null;
   elsif old.stage='Contactado' and new.stage='Cotizado' and new.care_path='prescription' then null;
   else raise exception 'Avanza una etapa a la vez; cotización directa solo con orden';
   end if;
 end if;
 if new.stage in ('Pago confirmado','Cerrado') then
   if old.stage in ('Pago confirmado','Cerrado') then
     if (new.quote_amount,new.paid_amount,new.paid_at,new.payment_ref,new.payment_verified_by) is distinct from (old.quote_amount,old.paid_amount,old.paid_at,old.payment_ref,old.payment_verified_by) then raise exception 'Pago conciliado no editable'; end if;
   else
     if new.paid_at>(now() at time zone 'America/Santiago')::date then raise exception 'Fecha de pago futura'; end if;
     new.payment_verified_by:=auth.uid();
   end if;
 else new.payment_verified_by:=null; end if;
 new.version:=old.version+1; new.updated_at:=now(); return new;
end; $$;
revoke execute on function public.astor_remote_lead_guard() from public,anon,authenticated;
commit;

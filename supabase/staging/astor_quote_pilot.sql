-- CANDIDATE FOR ISOLATED STAGING ONLY. No actual price approvals, patients, or payments.
-- Preserve the private, reference-only catalog and the existing prescription mapping.
begin;
create table public.astor_quote_price_approvals (
 catalog_version text not null, sku text not null, price_clp integer not null check(price_clp between 1 and 10000000),
 unit text not null check(unit in ('pair','piece')), tax_treatment text not null check(tax_treatment in ('included','exempt')),
 approved_by uuid not null default auth.uid() references auth.users(id), approved_at timestamptz not null default now(), valid_until timestamptz not null,
 primary key(catalog_version,sku), foreign key(catalog_version,sku) references public.astor_catalog_reference(catalog_version,sku),
 check(valid_until>approved_at and valid_until<=approved_at+interval '30 days')
);
alter table public.astor_quote_price_approvals enable row level security;
revoke all on public.astor_quote_price_approvals from public,anon,authenticated;
grant select,insert on public.astor_quote_price_approvals to authenticated;
create policy quote_approval_read on public.astor_quote_price_approvals for select to authenticated using (
 (select public.astor_is_staff()) and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true');
create policy quote_approval_admin_insert on public.astor_quote_price_approvals for insert to authenticated with check (
 auth.uid() is not null and approved_by=auth.uid() and coalesce(auth.jwt()->>'is_anonymous','false')<>'true'
 and exists(select 1 from public.astor_profiles p where p.user_id=auth.uid() and p.role='admin'));
create function public.astor_quote_approval_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare item public.astor_catalog_reference%rowtype; expected text;
begin
 if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or not exists(select 1 from public.astor_profiles p where p.user_id=auth.uid() and p.role='admin') then raise exception 'Solo administración puede aprobar precios' using errcode='42501'; end if;
 select * into item from public.astor_catalog_reference where catalog_version=new.catalog_version and sku=new.sku;
 if not found or item.site not in ('arica','iquique') or item.item_group<>'plantar_lab' or item.variant not in ('traditional_pair','heel_lift_11_20') or item.price_status<>'reference' or item.published or item.currency<>'CLP' or item.reference_date<>(select max(reference_date) from public.astor_catalog_reference) or item.reference_date>(now() at time zone 'America/Santiago')::date then raise exception 'Referencia fuera del piloto o no vigente';end if;
 expected:=case when item.variant='traditional_pair' then 'pair' else 'piece' end;
 if new.unit<>expected or new.price_clp<>item.price_clp then raise exception 'Confirma unidad y precio exactos de la referencia; no se permiten ajustes implícitos';end if;
 new.approved_by:=auth.uid();new.approved_at:=now();
 if new.valid_until<=new.approved_at or new.valid_until>new.approved_at+interval '30 days' then raise exception 'Indica una vigencia futura de hasta 30 días';end if;
 return new;
end $$;
revoke execute on function public.astor_quote_approval_guard() from public,anon,authenticated;
create trigger astor_quote_approval_guard_write before insert on public.astor_quote_price_approvals for each row execute function public.astor_quote_approval_guard();
-- Quote preview for staff only; an approval is not a payment, order, or authorization to manufacture.
create function public.astor_prescription_quote_draft(p_rx jsonb,p_delivery jsonb) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare ref jsonb; approved public.astor_quote_price_approvals%rowtype; delivery_mode text; freight bigint; ship_until timestamptz; quoted_at timestamptz; val_until timestamptz;
begin
 if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or not public.astor_is_staff() then raise exception 'Acceso de equipo requerido' using errcode='42501';end if;
 ref:=public.astor_prescription_reference(p_rx);
 if ref->>'status'<>'reference' then return ref;end if;
 if ref->>'variant' not in ('traditional_pair','heel_lift_11_20') then return jsonb_build_object('status','review','reason','El piloto comercial comienza con par tradicional y realce de 11 a 20 mm');end if;
 select * into approved from public.astor_quote_price_approvals where catalog_version=ref->>'catalogVersion' and sku=ref->>'sku';
 if not found or approved.valid_until<=now() or approved.approved_at>now() or approved.price_clp<>(ref->>'amountCLP')::integer then
  return jsonb_build_object('status','reference_only','reason','Precio pendiente de aprobación comercial, unidad, impuestos o vigencia','reference',ref,'paymentAuthorized',false,'customerReady',false);
 end if;
 if p_delivery is null or jsonb_typeof(p_delivery)<>'object' or octet_length(p_delivery::text)>1000 then return jsonb_build_object('status','review','reason','Define retiro o despacho por separado','paymentAuthorized',false);end if;
 delivery_mode:=p_delivery->>'mode';val_until:=approved.valid_until;
 if delivery_mode='pickup' then
  if exists(select 1 from jsonb_object_keys(p_delivery) k(key) where key not in ('mode','originSite')) or p_delivery->>'originSite' is distinct from p_rx->>'site' then return jsonb_build_object('status','review','reason','Retiro requiere la sede de la referencia; no proporciona flete','paymentAuthorized',false);end if;
  freight:=0;
 elsif delivery_mode='shipping' then
  if exists(select 1 from jsonb_object_keys(p_delivery) k(key) where key not in ('mode','originSite','destinationCommune','carrier','carrierQuoteRef','amountCLP','confirmed','quotedAt','validUntil')) or p_delivery->>'originSite' is distinct from p_rx->>'site' or p_delivery->'confirmed' is distinct from 'true'::jsonb or jsonb_typeof(p_delivery->'amountCLP') is distinct from 'number' or length(btrim(coalesce(p_delivery->>'destinationCommune',''))) not between 2 and 60 or length(btrim(coalesce(p_delivery->>'carrier',''))) not between 2 and 80 or length(btrim(coalesce(p_delivery->>'carrierQuoteRef',''))) not between 2 and 120 then return jsonb_build_object('status','review','reason','Falta cotización de transporte confirmada, comuna, origen, referencia o transportista','paymentAuthorized',false);end if;
  if (p_delivery->>'amountCLP')::numeric<>trunc((p_delivery->>'amountCLP')::numeric) or (p_delivery->>'amountCLP')::numeric not between 0 and 1000000 then return jsonb_build_object('status','review','reason','Flete inválido','paymentAuthorized',false);end if;
  begin
   if p_delivery->>'quotedAt' is null or p_delivery->>'validUntil' is null or p_delivery->>'quotedAt' !~ 'T.*(Z|[+-][0-9]{2}:[0-9]{2})$' or p_delivery->>'validUntil' !~ 'T.*(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Fecha inválida';end if;
   quoted_at:=(p_delivery->>'quotedAt')::timestamptz;ship_until:=(p_delivery->>'validUntil')::timestamptz;
   if not isfinite(quoted_at) or not isfinite(ship_until) or quoted_at>now() or ship_until<=now() or ship_until<=quoted_at then raise exception 'Vigencia inválida';end if;
  exception when others then return jsonb_build_object('status','review','reason','Confirma fecha y vigencia del flete','paymentAuthorized',false);end;
  freight:=(p_delivery->>'amountCLP')::bigint;val_until:=least(approved.valid_until,ship_until);
 else return jsonb_build_object('status','review','reason','Selecciona retiro o despacho','paymentAuthorized',false);end if;
 return jsonb_build_object('status','quote_draft','customerReady',true,'paymentAuthorized',false,'technicalReviewRequired',true,'sku',approved.sku,'unit',approved.unit,'catalogVersion',approved.catalog_version,'sourceDate',ref->>'sourceDate','productName',ref->>'productName','priceCLP',approved.price_clp,'taxTreatment',approved.tax_treatment,'freightCLP',freight,'totalCLP',approved.price_clp+freight,'deliveryMode',delivery_mode,'originSite',p_rx->>'site','validUntil',val_until,'shippingStaffConfirmed',delivery_mode='shipping');
end $$;
revoke all on function public.astor_prescription_quote_draft(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.astor_prescription_quote_draft(jsonb,jsonb) to authenticated;
commit;

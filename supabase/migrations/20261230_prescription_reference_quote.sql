-- Server-side internal price reference. No diagnostic inference, patient data,
-- persistence, payment, or publication. Uses the authenticated caller's RLS.
begin;
create function public.astor_prescription_reference(p_rx jsonb)
returns jsonb
language plpgsql stable security invoker set search_path=''
as $$
declare
 v_variant text; v_height numeric; v_date date; v_version text; n_versions integer;
 n_matches integer; v_item public.astor_catalog_reference%rowtype;
begin
 if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')='true'
    or not public.astor_is_staff() then
   raise exception 'Acceso de equipo requerido' using errcode='42501';
 end if;
 if p_rx is null or jsonb_typeof(p_rx)<>'object' or octet_length(p_rx::text)>1500 then
   return jsonb_build_object('status','review','reason','Datos de cotización inválidos');
 end if;
 if exists(select 1 from jsonb_object_keys(p_rx) as k(key) where key not in ('documentType','readable','explicit','conflict','unmappedInstructions','site','kind','side','quantity','heightRole','heightMm')) then
   return jsonb_build_object('status','review','reason','Usa únicamente campos estructurados, sin datos personales');
 end if;
 if p_rx->>'documentType' is distinct from 'prescription' or
    p_rx->'readable' is distinct from 'true'::jsonb or
    p_rx->'explicit' is distinct from 'true'::jsonb or
    p_rx->'conflict' is distinct from 'false'::jsonb or
    p_rx->'unmappedInstructions' is distinct from 'false'::jsonb then
   return jsonb_build_object('status','review','reason','Se requiere una orden explícita, legible y sin instrucciones ambiguas o pendientes');
 end if;
 if coalesce(p_rx->>'site','') not in ('arica','iquique') then
   return jsonb_build_object('status','review','reason','Tarifa de sede no definida; la tarifa nacional requiere aprobación');
 end if;
 if p_rx->>'kind'='traditional' then
   if coalesce(p_rx->'heightRole','null'::jsonb)<>'null'::jsonb or coalesce(p_rx->'heightMm','null'::jsonb)<>'null'::jsonb then
    return jsonb_build_object('status','review','reason','Confirma la medida o componente adicional');
   end if;
   if p_rx->>'side'='both' and p_rx->'quantity'='2'::jsonb then v_variant:='traditional_pair';
   elsif p_rx->>'side' in ('left','right') and p_rx->'quantity'='1'::jsonb then v_variant:='traditional_single';
   else return jsonb_build_object('status','review','reason','Confirma lado y cantidad'); end if;
 elsif p_rx->>'kind'='heel_lift_only' then
   if coalesce(p_rx->>'side','') not in ('left','right') or p_rx->'quantity' is distinct from '1'::jsonb
      or p_rx->>'heightRole' is distinct from 'prescribed_heel_lift' or
      jsonb_typeof(p_rx->'heightMm') is distinct from 'number' then
     return jsonb_build_object('status','review','reason','Confirma lado y altura del realce de talón independiente expresamente indicado');
   end if;
   v_height:=(p_rx->>'heightMm')::numeric;
   if v_height<>trunc(v_height) or v_height<1 or v_height>100 then
     return jsonb_build_object('status','review','reason','Altura entera en mm fuera del catálogo o pendiente de confirmación');
   end if;
   v_variant:=case when v_height<=6 then 'heel_lift_0_6' when v_height<=10 then 'heel_lift_7_10'
   when v_height<=20 then 'heel_lift_11_20' when v_height<=30 then 'heel_lift_21_30'
   when v_height<=40 then 'heel_lift_31_40' when v_height<=60 then 'heel_lift_41_60'
   else 'heel_lift_61_100' end;
 else
   return jsonb_build_object('status','review','reason','Tecnología o combinación no mapeada; confirmar variante exacta con ASTOR');
 end if;
 select max(reference_date) into v_date from public.astor_catalog_reference;
 if v_date is null or v_date>(now() at time zone 'America/Santiago')::date then
   return jsonb_build_object('status','review','reason','Catálogo sin referencia válida');
 end if;
 select count(distinct catalog_version),min(catalog_version) into n_versions,v_version
 from public.astor_catalog_reference where reference_date=v_date;
 if n_versions<>1 then return jsonb_build_object('status','review','reason','Versión de catálogo ambigua'); end if;
 select count(*) into n_matches from public.astor_catalog_reference
 where catalog_version=v_version and site=p_rx->>'site' and variant=v_variant;
 if n_matches<>1 then return jsonb_build_object('status','review','reason','Variante no encontrada o ambigua en la versión actual'); end if;
 select * into v_item from public.astor_catalog_reference
 where catalog_version=v_version and site=p_rx->>'site' and variant=v_variant;
 if v_item.price_clp<=0 or v_item.currency<>'CLP' or v_item.price_status<>'reference'
    or v_item.published or v_item.item_group<>'plantar_lab' or length(btrim(v_item.sku))=0 then
   return jsonb_build_object('status','review','reason','Precio pendiente o no válido');
 end if;
 return jsonb_build_object('status','reference','sku',v_item.sku,'productName',v_item.name,
  'variant',v_variant,'catalogVersion',v_version,'sourceDate',v_date,'amountCLP',v_item.price_clp,
  'taxTreatment','unverified','taxIncluded',null,'shippingIncluded',false,'validUntil',null,
  'technicalReviewRequired',true,'commercialReviewRequired',true,'customerReady',false,'paymentAuthorized',false);
end $$;
revoke all on function public.astor_prescription_reference(jsonb) from public,anon,authenticated;
grant execute on function public.astor_prescription_reference(jsonb) to authenticated;
commit;

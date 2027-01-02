-- CANDIDATE ONLY: isolated synthetic staging, never auto-migrate to production.
-- Rows intentionally reject non-TEST catalogues, references and payment evidence.
begin;
create schema astor_order_private;
revoke all on schema astor_order_private from public,anon,authenticated;
grant usage on schema astor_order_private to authenticated;

create table astor_order_private.operators(
 user_id uuid not null references auth.users(id), role text not null check(role in ('reviewer','cashier','lab','qa','dispatch','admin')),
 active boolean not null default false, primary key(user_id,role)
);
create table astor_order_private.orders(
 id uuid primary key default gen_random_uuid(), rx_id uuid not null unique references public.astor_rx_requests(id),
 patient_id uuid not null references auth.users(id), reviewer_id uuid not null references auth.users(id),
 cashier_id uuid not null references auth.users(id), lab_id uuid not null references auth.users(id),
 qa_id uuid not null references auth.users(id), dispatch_id uuid not null references auth.users(id),
 quote jsonb not null, delivery_mode text not null check(delivery_mode in ('pickup','shipping')), carrier text,
 status text not null default 'quoted' check(status in ('quoted','reviewed','accepted','paid','released','manufacturing','qa_passed','docs_ready','dispatched','handed_over','delivered','held')),
 version bigint not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 technical jsonb, acceptance jsonb, payment jsonb, payment_key text unique, release_note jsonb, production jsonb,
 quality jsonb, documents jsonb, document_key text unique, certificate_key text unique, handover jsonb, received jsonb, hold_reason text,
 check(lab_id<>qa_id),check(patient_id not in (reviewer_id,cashier_id,lab_id,qa_id,dispatch_id)),
 check((delivery_mode='shipping' and carrier is not null) or (delivery_mode='pickup' and carrier is null))
);
create table astor_order_private.events(
 id bigint generated always as identity primary key,order_id uuid not null references astor_order_private.orders(id),
 version bigint not null, actor_id uuid not null references auth.users(id), action text not null,
 from_status text,to_status text not null,occurred_at timestamptz not null default now(),unique(order_id,version)
);
create index pilot_order_reviewer on astor_order_private.orders(reviewer_id,status);
create index pilot_order_cashier on astor_order_private.orders(cashier_id,status);
create index pilot_order_lab on astor_order_private.orders(lab_id,status);
create index pilot_order_qa on astor_order_private.orders(qa_id,status);
create index pilot_order_dispatch on astor_order_private.orders(dispatch_id,status);
alter table astor_order_private.operators enable row level security;
alter table astor_order_private.orders enable row level security;
alter table astor_order_private.events enable row level security;
revoke all on all tables in schema astor_order_private from public,anon,authenticated;
revoke all on all sequences in schema astor_order_private from public,anon,authenticated;

create function astor_order_private.operator_ok(p_user uuid,p_role text) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from astor_order_private.operators o join public.astor_profiles p on p.user_id=o.user_id
 where o.user_id=p_user and o.role=p_role and o.active and p.role in ('staff','admin') and (p_role<>'admin' or p.role='admin'));
$$;
create function astor_order_private.actor() returns uuid language plpgsql stable security invoker set search_path='' as $$
declare a uuid:=auth.uid();
begin
 if a is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then raise exception 'Acceso de piloto restringido' using errcode='42501';end if;
 return a;
end $$;
create function astor_order_private.keys_exact(p jsonb,k text[]) returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(p)='object' then p ?& k and not exists(select 1 from jsonb_object_keys(p) x(key) where not (key=any(k))) else false end;
$$;
create function astor_order_private.test_ref(p text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(p ~ '^TEST-[A-Z0-9][A-Z0-9_-]{1,79}$',false);
$$;
create function astor_order_private.date_ok(p text,p_min date) returns boolean language plpgsql stable set search_path='' as $$
begin
 if p is null or p !~ '^\d{4}-\d{2}-\d{2}$' then return false;end if;
 return p::date between p_min and (now() at time zone 'America/Santiago')::date;
exception when others then return false;
end $$;
create function astor_order_private.number_eq(p jsonb,n numeric) returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(p)='number' then (p #>> '{}')::numeric=n else false end;
$$;
create function astor_order_private.measure_ok(p jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare len numeric; wid numeric;
begin
 if not astor_order_private.keys_exact(p,array['lengthCm','widthCm','source']) or not astor_order_private.test_ref(p->>'source') or jsonb_typeof(p->'lengthCm') is distinct from 'number' or jsonb_typeof(p->'widthCm') is distinct from 'number' then return false;end if;
 len:=(p->>'lengthCm')::numeric;wid:=(p->>'widthCm')::numeric;
 -- Numerical sanity bounds for a fixture, not clinical tolerances.
 return len>0 and len<=100 and wid>0 and wid<len;
end $$;
create function astor_order_private.active_intake(p_rx uuid,p_patient uuid,p_reviewer uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.astor_rx_requests r
  join public.astor_intake_members p on p.user_id=r.owner_id and p.active and p.role='patient' and p.reviewer_id=r.reviewer_id
  join public.astor_intake_members v on v.user_id=r.reviewer_id and v.active and v.role='reviewer'
  where r.id=p_rx and r.owner_id=p_patient and r.reviewer_id=p_reviewer and r.status='read' and r.consent_version='synthetic-pilot-v1'
  and exists(select 1 from storage.objects f where f.bucket_id='astor-rx-pilot' and f.name=r.owner_id::text||'/'||r.id::text||'/orden.'||r.extension));
$$;

-- Minimize returned fields by per-order assignment; admins can inspect synthetic audit state.
create function astor_order_private.projection(o astor_order_private.orders,a uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare j jsonb:=to_jsonb(o); rev boolean;cash boolean;lab boolean;qa boolean;ship boolean;
begin
 if astor_order_private.operator_ok(a,'admin') then return j;end if;
 rev:=o.reviewer_id=a and astor_order_private.operator_ok(a,'reviewer');
 cash:=o.cashier_id=a and astor_order_private.operator_ok(a,'cashier');
 lab:=o.lab_id=a and astor_order_private.operator_ok(a,'lab');
 qa:=o.qa_id=a and astor_order_private.operator_ok(a,'qa');
 ship:=o.dispatch_id=a and astor_order_private.operator_ok(a,'dispatch');
 j:=j-array['payment_key','document_key','certificate_key'];
 if not (rev or ship) then j:=j-array['patient_id','rx_id'];end if;
 if not (rev or lab or qa) then j:=j-'technical';end if;
 if not (rev or cash) then j:=j-'acceptance';end if;
 if not cash then
  if ship and o.payment is not null then j:=jsonb_set(j,'{payment}',jsonb_build_object('transactionRef',o.payment->'transactionRef','amountCLP',o.payment->'amountCLP','verifiedAt',o.payment->'verifiedAt','receivedDate',o.payment->'receivedDate'));
  else j:=j-'payment';end if;
 end if;
 if not (rev or lab or qa) then j:=j-array['release_note','production'];end if;
 if not (rev or lab or qa or ship) then j:=j-'quality';end if;
 if not (rev or ship) then j:=j-array['documents','handover','received'];end if;
 return j;
end $$;

-- The public functions below are INVOKER wrappers. The privileged implementations
-- reside in the non-exposed private schema and validate caller/assignment every time.
create function astor_order_private.create_order(p_rx_id uuid,p_rx jsonb,p_delivery jsonb,p_cashier uuid,p_lab uuid,p_qa uuid,p_dispatch uuid)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();r public.astor_rx_requests%rowtype;q jsonb;o astor_order_private.orders%rowtype;
begin
 if not astor_order_private.operator_ok(a,'reviewer') then raise exception 'Solo revisor habilitado' using errcode='42501';end if;
 select * into r from public.astor_rx_requests where id=p_rx_id for update;
 if not found or r.reviewer_id<>a or not astor_order_private.active_intake(r.id,r.owner_id,a) then raise exception 'Solicitud no disponible o no revisada' using errcode='42501';end if;
 if not astor_order_private.operator_ok(p_cashier,'cashier') or not astor_order_private.operator_ok(p_lab,'lab') or not astor_order_private.operator_ok(p_qa,'qa') or not astor_order_private.operator_ok(p_dispatch,'dispatch') or p_lab=p_qa or r.owner_id in(p_cashier,p_lab,p_qa,p_dispatch) then raise exception 'Asignaciones activas de piloto y QA independiente requeridas';end if;
 if p_rx->>'site' is distinct from r.site then raise exception 'Sede no corresponde a solicitud';end if;
 if p_delivery->>'mode'='shipping' and (not astor_order_private.test_ref(p_delivery->>'carrier') or not astor_order_private.test_ref(p_delivery->>'carrierQuoteRef') or not astor_order_private.test_ref(p_delivery->>'destinationCommune')) then raise exception 'Datos de envío deben ser sintéticos';end if;
 q:=public.astor_prescription_quote_draft(p_rx,p_delivery);
 if q->>'status' is distinct from 'quote_draft' or not astor_order_private.test_ref(q->>'sku') or not astor_order_private.test_ref(q->>'catalogVersion') or (q->>'validUntil')::timestamptz<=now() then raise exception 'Solo se permite cotización sintética vigente aprobada por administración';end if;
 insert into astor_order_private.orders(rx_id,patient_id,reviewer_id,cashier_id,lab_id,qa_id,dispatch_id,quote,delivery_mode,carrier)
 values(r.id,r.owner_id,a,p_cashier,p_lab,p_qa,p_dispatch,q,q->>'deliveryMode',case when q->>'deliveryMode'='shipping' then p_delivery->>'carrier' end)
 returning * into o;
 insert into astor_order_private.events(order_id,version,actor_id,action,to_status) values(o.id,o.version,a,'create',o.status);
 return astor_order_private.projection(o,a);
end $$;
create function astor_order_private.read_order(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();o astor_order_private.orders%rowtype;allowed boolean;
begin
 select * into o from astor_order_private.orders where id=p_id;
 if not found then raise exception 'Orden no disponible' using errcode='42501';end if;
 allowed:= (o.reviewer_id=a and astor_order_private.operator_ok(a,'reviewer'))
 or (o.cashier_id=a and astor_order_private.operator_ok(a,'cashier'))
 or (o.lab_id=a and astor_order_private.operator_ok(a,'lab'))
 or (o.qa_id=a and astor_order_private.operator_ok(a,'qa'))
 or (o.dispatch_id=a and astor_order_private.operator_ok(a,'dispatch'))
 or astor_order_private.operator_ok(a,'admin');
 if not allowed or (not astor_order_private.operator_ok(a,'admin') and not astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id)) then raise exception 'Orden no disponible' using errcode='42501';end if;
 -- Synthetic-only internal view. Never expose to patient, anonymous, or unassigned staff.
 return astor_order_private.projection(o,a);
end $$;
create function astor_order_private.transition(p_id uuid,p_version bigint,p_action text,p jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();o astor_order_private.orders%rowtype;old_status text;next_status text;expected_role text;assigned uuid;today date:=(now() at time zone 'America/Santiago')::date;
begin
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>4000 then raise exception 'Antecedentes de piloto inválidos';end if;
 select * into o from astor_order_private.orders where id=p_id for update;
 if not found then raise exception 'Orden no disponible' using errcode='42501';end if;
 -- Deny invisible callers before interpreting action/version (no existence oracle).
 perform astor_order_private.read_order(p_id);
 case p_action
 when 'review' then expected_role:='reviewer';assigned:=o.reviewer_id;
 when 'accept' then expected_role:='reviewer';assigned:=o.reviewer_id;
 when 'pay' then expected_role:='cashier';assigned:=o.cashier_id;
 when 'release' then expected_role:='lab';assigned:=o.lab_id;
 when 'manufacture' then expected_role:='lab';assigned:=o.lab_id;
 when 'qa' then expected_role:='qa';assigned:=o.qa_id;
 when 'docs' then expected_role:='dispatch';assigned:=o.dispatch_id;
 when 'handover' then expected_role:='dispatch';assigned:=o.dispatch_id;
 when 'receive' then expected_role:='dispatch';assigned:=o.dispatch_id;
 when 'hold' then expected_role:='admin';assigned:=a;
 else raise exception 'Acción no disponible';
 end case;
 if a is distinct from assigned or not astor_order_private.operator_ok(a,expected_role) then raise exception 'Orden no disponible' using errcode='42501';end if;
 if o.version is distinct from p_version then raise exception 'Versión obsoleta; recarga la orden' using errcode='40001';end if;
 if o.status in ('held','delivered') then raise exception 'Orden cerrada o bloqueada';end if;
 if p_action<>'hold' and not astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id) then raise exception 'Acceso de recepción revocado; revisión administrativa';end if;
 old_status:=o.status;
 case p_action
 when 'review' then
  if o.status<>'quoted' or not astor_order_private.keys_exact(p,array['decision','revision','left','right']) or p->>'decision' is distinct from 'approved_synthetic' or jsonb_typeof(p->'revision') is distinct from 'number' or (p->>'revision')::numeric<1 or trunc((p->>'revision')::numeric)<>(p->>'revision')::numeric
    or not astor_order_private.measure_ok(p->'left') or not astor_order_private.measure_ok(p->'right') or p->'left'->>'source'=p->'right'->>'source' then raise exception 'Revisión de patrón sintético por ambos lados requerida';end if;
  o.technical:=p||jsonb_build_object('reviewedBy',a,'reviewedAt',now());next_status:='reviewed';
 when 'accept' then
  if o.status<>'reviewed' or (o.quote->>'validUntil')::timestamptz<=now() or not astor_order_private.keys_exact(p,array['acceptanceRef','totalCLP']) or not astor_order_private.test_ref(p->>'acceptanceRef') or not astor_order_private.number_eq(p->'totalCLP',(o.quote->>'totalCLP')::numeric) then raise exception 'Aceptación exacta de cotización vigente requerida';end if;
  o.acceptance:=p||jsonb_build_object('acceptedAt',now(),'recordedBy',a,'acceptedDate',today);next_status:='accepted';
 when 'pay' then
  if o.status<>'accepted' or (o.quote->>'validUntil')::timestamptz<=now() or not astor_order_private.keys_exact(p,array['method','verifiedAgainst','accountRef','transactionRef','amountCLP','receivedDate'])
    or p->>'method' is distinct from 'synthetic_transfer' or p->>'verifiedAgainst' is distinct from 'bank_fixture' or not astor_order_private.test_ref(p->>'accountRef') or not astor_order_private.test_ref(p->>'transactionRef')
    or not astor_order_private.number_eq(p->'amountCLP',(o.quote->>'totalCLP')::numeric) or not astor_order_private.date_ok(p->>'receivedDate',(o.acceptance->>'acceptedDate')::date) then raise exception 'Conciliación de abono exacto verificado (no solo comprobante) requerida';end if;
  o.payment_key:=(p->>'accountRef')||':'||(p->>'transactionRef');
  o.payment:=p||jsonb_build_object('verifiedBy',a,'verifiedAt',now());next_status:='paid';
 when 'release' then
  if o.status<>'paid' or o.technical is null or o.payment is null or not astor_order_private.operator_ok(o.reviewer_id,'reviewer') or not astor_order_private.operator_ok(o.cashier_id,'cashier') or not astor_order_private.keys_exact(p,array['receiptRef']) or not astor_order_private.test_ref(p->>'receiptRef') then raise exception 'Falta revisión o conciliación vigente, y recepción de laboratorio';end if;
  o.release_note:=p||jsonb_build_object('releasedBy',a,'releasedAt',now());next_status:='released';
 when 'manufacture' then
  if o.status<>'released' or not astor_order_private.keys_exact(p,array['batchRef']) or not astor_order_private.test_ref(p->>'batchRef') then raise exception 'Orden liberada y lote sintético requeridos';end if;
  o.production:=p||jsonb_build_object('technician',a,'recordedAt',now());next_status:='manufacturing';
 when 'qa' then
  if o.status<>'manufacturing' or a=o.lab_id or not astor_order_private.keys_exact(p,array['qaRef','identity','dimensions','finish','packaging','result']) or not astor_order_private.test_ref(p->>'qaRef') or p->>'result' not in ('pass','fail') or p->>'result' is null
    or exists(select 1 from unnest(array['identity','dimensions','finish','packaging']) k where jsonb_typeof(p->k) is distinct from 'boolean') then raise exception 'Control de calidad independiente requerido';end if;
  if p->>'result'='pass' and p->'identity'='true'::jsonb and p->'dimensions'='true'::jsonb and p->'finish'='true'::jsonb and p->'packaging'='true'::jsonb then next_status:='qa_passed';
  else next_status:='held';o.hold_reason:='TEST-QA-FAILED';end if;
  o.quality:=p||jsonb_build_object('inspector',a,'checkedAt',now());
 when 'docs' then
  if o.status<>'qa_passed' or not astor_order_private.keys_exact(p,array['patientRef','rxRef','orderRef','issuerRef','documentRef','documentType','provider','issuedDate','externalTotalCLP','certificateRef','transactionRef','sku','unit','quantity','priceCLP','freightCLP','totalCLP'])
    or p->>'patientRef' is distinct from o.patient_id::text or p->>'rxRef' is distinct from o.rx_id::text or p->>'orderRef' is distinct from o.id::text
    or p->>'issuerRef' is distinct from 'TEST-ISSUER' or not astor_order_private.test_ref(p->>'documentRef') or not astor_order_private.test_ref(p->>'certificateRef')
    or coalesce(p->>'provider','') not in ('TEST-BSALE','TEST-SII','TEST-OTHER')
    or coalesce(p->>'documentType','') not in ('TEST-BOLETA-AFECTA','TEST-FACTURA-AFECTA','TEST-BOLETA-EXENTA','TEST-FACTURA-EXENTA')
    or (o.quote->>'taxTreatment'='included' and right(p->>'documentType',6)<>'AFECTA')
    or (o.quote->>'taxTreatment'='exempt' and right(p->>'documentType',6)<>'EXENTA')
    or not astor_order_private.date_ok(p->>'issuedDate',((o.created_at at time zone 'America/Santiago')::date))
    or not astor_order_private.number_eq(p->'externalTotalCLP',(o.quote->>'totalCLP')::numeric)
    or p->>'transactionRef' is distinct from o.payment->>'transactionRef' or p->>'sku' is distinct from o.quote->>'sku' or p->>'unit' is distinct from o.quote->>'unit'
    or not astor_order_private.number_eq(p->'quantity',1) or not astor_order_private.number_eq(p->'priceCLP',(o.quote->>'priceCLP')::numeric) or not astor_order_private.number_eq(p->'freightCLP',(o.quote->>'freightCLP')::numeric) or not astor_order_private.number_eq(p->'totalCLP',(o.quote->>'totalCLP')::numeric) then raise exception 'Paquete documental: paciente, receta, pedido, transacción, producto, unidad y montos deben coincidir';end if;
  -- The issuer + document type + folio identifies the external DTE, not the platform or site. TEST only.
  o.document_key:=(p->>'issuerRef')||':'||(p->>'documentType')||':'||(p->>'documentRef');
  o.certificate_key:=(p->>'issuerRef')||':'||(p->>'certificateRef');
  o.documents:=p||jsonb_build_object('mode','synthetic_not_dte','capture','manual_external_fixture','reimbursementGuaranteed',false,'preparedBy',a,'preparedAt',now());next_status:='docs_ready';
 when 'handover' then
  if o.status<>'docs_ready' or o.documents is null then raise exception 'QA y documentos requeridos antes de despacho/retiro';end if;
  if o.delivery_mode='shipping' then
   if not astor_order_private.keys_exact(p,array['carrier','trackingRef','date']) or p->>'carrier' is distinct from o.carrier or not astor_order_private.test_ref(p->>'trackingRef') then raise exception 'Transportista cotizado y seguimiento sintético requeridos';end if;
   next_status:='dispatched';
  else
   if not astor_order_private.keys_exact(p,array['pickupRef','date']) or not astor_order_private.test_ref(p->>'pickupRef') then raise exception 'Retiro en sede; no inventar transportista';end if;
   next_status:='handed_over';
  end if;
  if not astor_order_private.date_ok(p->>'date',((o.documents->>'preparedAt')::timestamptz at time zone 'America/Santiago')::date) then raise exception 'Fecha de salida inválida';end if;
  o.handover:=p||jsonb_build_object('recordedBy',a,'recordedAt',now());
 when 'receive' then
  if o.status not in ('dispatched','handed_over') or not astor_order_private.keys_exact(p,array['receiptRef','date']) or not astor_order_private.test_ref(p->>'receiptRef') or not astor_order_private.date_ok(p->>'date',(o.handover->>'date')::date) then raise exception 'Confirmación de receptor y fecha válida requeridas';end if;
  o.received:=p||jsonb_build_object('recordedBy',a,'recordedAt',now());next_status:='delivered';
 when 'hold' then
  if not astor_order_private.keys_exact(p,array['reasonRef']) or not astor_order_private.test_ref(p->>'reasonRef') then raise exception 'Referencia de incidencia requerida; no implica devolución de dinero';end if;
  o.hold_reason:=p->>'reasonRef';next_status:='held';
 end case;
 update astor_order_private.orders set status=next_status,version=version+1,updated_at=now(),technical=o.technical,acceptance=o.acceptance,payment=o.payment,payment_key=o.payment_key,release_note=o.release_note,production=o.production,quality=o.quality,documents=o.documents,document_key=o.document_key,certificate_key=o.certificate_key,handover=o.handover,received=o.received,hold_reason=o.hold_reason
 where id=p_id returning * into o;
 insert into astor_order_private.events(order_id,version,actor_id,action,from_status,to_status) values(o.id,o.version,a,p_action,old_status,o.status);
 return astor_order_private.projection(o,a);
exception when unique_violation then raise exception 'Referencia de pago o documento ya registrada; concilia sin duplicar' using errcode='23505';
end $$;
-- Revoke automatically granted helper EXECUTE. Only guarded entry points get access.
revoke all on all functions in schema astor_order_private from public,anon,authenticated;
grant execute on function astor_order_private.create_order(uuid,jsonb,jsonb,uuid,uuid,uuid,uuid),astor_order_private.read_order(uuid),astor_order_private.transition(uuid,bigint,text,jsonb) to authenticated;
create function public.astor_order_pilot_create(p_rx_id uuid,p_rx jsonb,p_delivery jsonb,p_cashier uuid,p_lab uuid,p_qa uuid,p_dispatch uuid)
 returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.create_order(p_rx_id,p_rx,p_delivery,p_cashier,p_lab,p_qa,p_dispatch)$$;
create function public.astor_order_pilot_read(p_id uuid) returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.read_order(p_id)$$;
create function public.astor_order_pilot_transition(p_id uuid,p_version bigint,p_action text,p jsonb)
 returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.transition(p_id,p_version,p_action,p)$$;
revoke all on function public.astor_order_pilot_create(uuid,jsonb,jsonb,uuid,uuid,uuid,uuid),public.astor_order_pilot_read(uuid),public.astor_order_pilot_transition(uuid,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.astor_order_pilot_create(uuid,jsonb,jsonb,uuid,uuid,uuid,uuid),public.astor_order_pilot_read(uuid),public.astor_order_pilot_transition(uuid,bigint,text,jsonb) to authenticated;
commit;

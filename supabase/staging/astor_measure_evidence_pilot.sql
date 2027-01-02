-- Synthetic staging only. Bind geometric estimation to exact order + immutable file revision.
-- All clinical release remains test-only. Reviewer/lab browser hashes are NOT trusted server byte inspection.
begin;
create table astor_order_private.measure_evidence(
 id uuid primary key default gen_random_uuid(),order_id uuid not null references astor_order_private.orders(id),
 revision bigint not null check(revision>0),state text not null default 'draft' check(state in('draft','submitted','verified','superseded')),
 left_ext text not null check(left_ext in('jpg','png')),right_ext text not null check(right_ext in('jpg','png')),
 left_sha text,right_sha text,estimates jsonb,review_snapshot jsonb,superseded_acceptance jsonb,
 release_verified_by uuid references auth.users(id),release_verified_version bigint,created_at timestamptz not null default now(),submitted_at timestamptz,
 verified_by uuid references auth.users(id),verified_at timestamptz,unique(order_id,revision)
);
alter table astor_order_private.measure_evidence enable row level security;
revoke all on astor_order_private.measure_evidence from public,anon,authenticated;
alter table astor_order_private.orders add column measure_evidence_id uuid references astor_order_private.measure_evidence(id);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('astor-measure-pilot','astor-measure-pilot',false,10485760,array['image/jpeg','image/png']);

create function astor_order_private.evidence_path(e astor_order_private.measure_evidence,s text) returns text language sql immutable set search_path='' as $$
 select e.order_id::text||'/'||e.id::text||'/'||s||'.'||case when s='left' then e.left_ext when s='right' then e.right_ext end
$$;
create function astor_order_private.evidence_present(e astor_order_private.measure_evidence) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from storage.objects f where f.bucket_id='astor-measure-pilot' and f.name=astor_order_private.evidence_path(e,'left'))
 and exists(select 1 from storage.objects f where f.bucket_id='astor-measure-pilot' and f.name=astor_order_private.evidence_path(e,'right'))
$$;
create function astor_order_private.evidence_access(p_name text,p_action text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false')<>'true' and exists(
 select 1 from astor_order_private.measure_evidence e join astor_order_private.orders o on o.id=e.order_id
 where p_name in (astor_order_private.evidence_path(e,'left'),astor_order_private.evidence_path(e,'right'))
 and astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id)
 and ((p_action='upload' and o.patient_id=auth.uid() and o.measure_evidence_id=e.id and e.state='draft' and o.status='quoted')
 or (p_action='read' and ((o.patient_id=auth.uid() and o.measure_evidence_id=e.id)
 or (o.reviewer_id=auth.uid() and astor_order_private.operator_ok(auth.uid(),'reviewer') and e.state in ('submitted','verified'))
 or (o.lab_id=auth.uid() and astor_order_private.operator_ok(auth.uid(),'lab') and o.measure_evidence_id=e.id and e.state='verified' and o.status in ('paid','released','manufacturing'))))))
$$;
revoke all on function astor_order_private.evidence_access(text,text) from public,anon,authenticated;
grant execute on function astor_order_private.evidence_access(text,text) to authenticated;
create policy astor_measure_upload on storage.objects for insert to authenticated with check(bucket_id='astor-measure-pilot' and astor_order_private.evidence_access(name,'upload'));
create policy astor_measure_read on storage.objects for select to authenticated using(bucket_id='astor-measure-pilot' and astor_order_private.evidence_access(name,'read'));
-- Restrictive policies protect this bucket even if future broad permissive policies appear.
create policy astor_measure_read_restrict on storage.objects as restrictive for select to authenticated,anon using(bucket_id<>'astor-measure-pilot' or (auth.uid() is not null and case when auth.uid() is not null and current_user='authenticated' then astor_order_private.evidence_access(name,'read') else false end));
create policy astor_measure_insert_restrict on storage.objects as restrictive for insert to authenticated,anon with check(bucket_id<>'astor-measure-pilot' or (auth.uid() is not null and case when auth.uid() is not null and current_user='authenticated' then astor_order_private.evidence_access(name,'upload') else false end));
create policy astor_measure_no_update on storage.objects as restrictive for update to authenticated,anon using(bucket_id<>'astor-measure-pilot') with check(bucket_id<>'astor-measure-pilot');
create policy astor_measure_no_delete on storage.objects as restrictive for delete to authenticated,anon using(bucket_id<>'astor-measure-pilot');

-- Verify the submitted numerical geometry, NOT anatomy, quality of actual phone capture or clinical tolerance.
create function astor_order_private.geometry_ok(p jsonb,s text) returns boolean language plpgsql immutable set search_path='' as $$
declare k text;i int;x numeric;y numeric;w numeric;h numeric;span numeric;len numeric;wid numeric;ref numeric;d numeric;pts jsonb;pair jsonb;
begin
 if not astor_order_private.keys_exact(p,array['ok','side','widthKind','lengthCm','widthCm','referenceCm','referencePx','cmPerPx','method','view','imageWidth','imageHeight','points','quality']) or p->'ok' is distinct from 'true'::jsonb or p->>'side' is distinct from s or p->>'widthKind' is distinct from 'mtt' or p->>'method' is distinct from 'photo-two-point-orientative' or p->>'view' is distinct from 'dorsal' then return false;end if;
 if not astor_order_private.keys_exact(p->'quality',array['full','parallel','coplanar','known']) or p->'quality'->'full' is distinct from 'true'::jsonb or p->'quality'->'parallel' is distinct from 'true'::jsonb or p->'quality'->'coplanar' is distinct from 'true'::jsonb or p->'quality'->'known' is distinct from 'true'::jsonb then return false;end if;
 foreach k in array array['lengthCm','widthCm','referenceCm','referencePx','cmPerPx','imageWidth','imageHeight'] loop if jsonb_typeof(p->k) is distinct from 'number' then return false;end if;end loop;
 w:=(p->>'imageWidth')::numeric;h:=(p->>'imageHeight')::numeric;ref:=(p->>'referenceCm')::numeric;
 if w<=0 or h<=0 or w>20000 or h>20000 or ref<=0 or ref>100 then return false;end if;
 pts:=p->'points';if not astor_order_private.keys_exact(pts,array['calibration','length','width']) then return false;end if;
 foreach k in array array['calibration','length','width'] loop
  pair:=pts->k;if jsonb_typeof(pair) is distinct from 'array' or jsonb_array_length(pair)<>2 then return false;end if;
  for i in 0..1 loop
   if not astor_order_private.keys_exact(pair->i,array['x','y']) or jsonb_typeof(pair->i->'x') is distinct from 'number' or jsonb_typeof(pair->i->'y') is distinct from 'number' then return false;end if;
   x:=(pair->i->>'x')::numeric;y:=(pair->i->>'y')::numeric;if x<0 or y<0 or x>w or y>h then return false;end if;
  end loop;
  d:=sqrt(power((pair->0->>'x')::numeric-(pair->1->>'x')::numeric,2)+power((pair->0->>'y')::numeric-(pair->1->>'y')::numeric,2));
  if k='calibration' then span:=d;elsif k='length' then len:=d;else wid:=d;end if;
 end loop;
 if span<20 or wid<=0 or len<=wid then return false;end if;
 -- Numeric consistency only; real measurement error depends on the physical test.
 return abs(span-(p->>'referencePx')::numeric)<0.0001 and abs(ref/span-(p->>'cmPerPx')::numeric)<0.0001 and
 abs(len*ref/span-(p->>'lengthCm')::numeric)<0.0001 and abs(wid*ref/span-(p->>'widthCm')::numeric)<0.0001 and
 len*ref/span<=100 and round(wid*ref/span,1)>0 and round(len*ref/span,1)>round(wid*ref/span,1);
exception when others then return false;
end $$;

create function astor_order_private.evidence_view(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();o astor_order_private.orders%rowtype;e astor_order_private.measure_evidence%rowtype;is_patient boolean;is_reviewer boolean;is_lab boolean;
begin
 select * into o from astor_order_private.orders where id=p_id;
 if not found or not astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id) then raise exception 'Evidencia no disponible' using errcode='42501';end if;
 is_patient:=o.patient_id=a;is_reviewer:=o.reviewer_id=a and astor_order_private.operator_ok(a,'reviewer');is_lab:=o.lab_id=a and astor_order_private.operator_ok(a,'lab') and o.status in('paid','released','manufacturing');
 if not (is_patient or is_reviewer or is_lab) then raise exception 'Evidencia no disponible' using errcode='42501';end if;
 if o.measure_evidence_id is null then return jsonb_build_object('orderId',o.id,'orderVersion',o.version,'orderStatus',o.status,'evidence',null);end if;
 select * into e from astor_order_private.measure_evidence where id=o.measure_evidence_id and order_id=o.id;
 if not found then raise exception 'Evidencia no disponible';end if;
 if e.state='draft' and not is_patient then return jsonb_build_object('orderId',o.id,'orderVersion',o.version,'orderStatus',o.status,'evidence',jsonb_build_object('state','draft','revision',e.revision));end if;
 return jsonb_build_object('orderId',o.id,'orderVersion',o.version,'orderStatus',o.status,'evidence',jsonb_build_object(
 'id',e.id,'revision',e.revision,'state',e.state,'leftExt',e.left_ext,'rightExt',e.right_ext,'leftPath',astor_order_private.evidence_path(e,'left'),'rightPath',astor_order_private.evidence_path(e,'right'),'leftSha',e.left_sha,'rightSha',e.right_sha,'estimates',e.estimates,'filesPresent',astor_order_private.evidence_present(e)));
end $$;
create function astor_order_private.evidence_patient_orders() returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();out_json jsonb;
begin
 if not exists(select 1 from public.astor_intake_members p where p.user_id=a and p.role='patient' and p.active) then raise exception 'Piloto no autorizado' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'version',t.version,'status',t.status,'site',t.quote->>'originSite','evidenceState',t.es)),'[]'::jsonb) into out_json from(
 select o.id,o.version,o.status,o.quote,e.state es from astor_order_private.orders o left join astor_order_private.measure_evidence e on e.id=o.measure_evidence_id
 where o.patient_id=a and astor_order_private.active_intake(o.rx_id,a,o.reviewer_id) order by o.created_at desc limit 100)t;
 return out_json;
end $$;
create function astor_order_private.evidence_start(p_id uuid,p_version bigint,p_left_ext text,p_right_ext text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();o astor_order_private.orders%rowtype;e astor_order_private.measure_evidence%rowtype;rev bigint;prev text;next_status text;
begin
 select * into o from astor_order_private.orders where id=p_id for update;
 if not found or o.patient_id<>a or not astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id) then raise exception 'Evidencia no disponible' using errcode='42501';end if;
 if p_version is distinct from o.version then raise exception 'Versión obsoleta' using errcode='40001';end if;
 if p_left_ext is null or p_right_ext is null or p_left_ext not in('jpg','png') or p_right_ext not in('jpg','png') or o.status in('held','delivered') then raise exception 'No se admite nueva medición';end if;
 prev:=o.status;
 if o.measure_evidence_id is not null then update astor_order_private.measure_evidence set state='superseded',superseded_acceptance=coalesce(superseded_acceptance,o.acceptance) where id=o.measure_evidence_id;end if;
 if o.status not in('quoted','reviewed','accepted') then
  update astor_order_private.orders set status='held',hold_reason='TEST-MEASUREMENT-REVISION',version=version+1,updated_at=now() where id=o.id returning * into o;
  insert into astor_order_private.events(order_id,version,actor_id,action,from_status,to_status) values(o.id,o.version,a,'measure_hold',prev,'held');
  return astor_order_private.evidence_view(o.id);
 end if;
 select coalesce(max(revision),0)+1 into rev from astor_order_private.measure_evidence where order_id=o.id;
 insert into astor_order_private.measure_evidence(order_id,revision,left_ext,right_ext) values(o.id,rev,p_left_ext,p_right_ext) returning * into e;
 update astor_order_private.orders set measure_evidence_id=e.id,status='quoted',technical=null,acceptance=null,version=version+1,updated_at=now() where id=o.id returning * into o;
 insert into astor_order_private.events(order_id,version,actor_id,action,from_status,to_status) values(o.id,o.version,a,'measure_start',prev,'quoted');
 return astor_order_private.evidence_view(o.id);
end $$;
create function astor_order_private.evidence_submit(p_id uuid,p_version bigint,p_evidence uuid,p_left_sha text,p_right_sha text,p_estimates jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();o astor_order_private.orders%rowtype;e astor_order_private.measure_evidence%rowtype;
begin
 select * into o from astor_order_private.orders where id=p_id for update;
 if not found or o.patient_id<>a or not astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id) then raise exception 'Evidencia no disponible' using errcode='42501';end if;
 if o.version is distinct from p_version or o.measure_evidence_id is distinct from p_evidence or o.status<>'quoted' then raise exception 'Versión obsoleta' using errcode='40001';end if;
 select * into e from astor_order_private.measure_evidence where id=p_evidence and order_id=o.id for update;
 if not found or e.state<>'draft' or not astor_order_private.evidence_present(e) or p_left_sha is null or p_right_sha is null or p_left_sha !~ '^[a-f0-9]{64}$' or p_right_sha !~ '^[a-f0-9]{64}$' or p_left_sha=p_right_sha or octet_length(p_estimates::text)>10000 or not astor_order_private.keys_exact(p_estimates,array['left','right']) or not astor_order_private.geometry_ok(p_estimates->'left','left') or not astor_order_private.geometry_ok(p_estimates->'right','right') then raise exception 'Dos archivos y geometrías distintas, válidas y completas requeridos';end if;
 update astor_order_private.measure_evidence set state='submitted',left_sha=p_left_sha,right_sha=p_right_sha,estimates=p_estimates,submitted_at=now() where id=e.id;
 update astor_order_private.orders set version=version+1,updated_at=now() where id=o.id returning * into o;
 insert into astor_order_private.events(order_id,version,actor_id,action,from_status,to_status) values(o.id,o.version,a,'measure_submit','quoted','quoted');
 return astor_order_private.evidence_view(o.id);
end $$;
-- New guarded entry points confirm reviewed file bytes separately from estimated geometry.
create function astor_order_private.evidence_review(p_id uuid,p_version bigint,p_evidence uuid,p_left_sha text,p_right_sha text,p_left jsonb,p_right jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();o astor_order_private.orders%rowtype;e astor_order_private.measure_evidence%rowtype;p jsonb;
begin
 select * into o from astor_order_private.orders where id=p_id for update;
 if not found or o.reviewer_id<>a or not astor_order_private.operator_ok(a,'reviewer') or not astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id) then raise exception 'Evidencia no disponible' using errcode='42501';end if;
 if o.version is distinct from p_version or o.measure_evidence_id is distinct from p_evidence or o.status<>'quoted' then raise exception 'Versión obsoleta' using errcode='40001';end if;
 select * into e from astor_order_private.measure_evidence where id=p_evidence and order_id=o.id for update;
 if not found or e.state<>'submitted' or not astor_order_private.evidence_present(e) or e.left_sha is distinct from p_left_sha or e.right_sha is distinct from p_right_sha or not astor_order_private.measure_ok(p_left) or not astor_order_private.measure_ok(p_right) or p_left->>'source'=p_right->>'source' then raise exception 'Evidencia y contraste independiente por lado requeridos';end if;
 p:=jsonb_build_object('decision','approved_synthetic','revision',e.revision,'left',p_left,'right',p_right);
 update astor_order_private.measure_evidence set state='verified',review_snapshot=p,verified_by=a,verified_at=now() where id=e.id;
 return astor_order_private.transition(p_id,p_version,'review',p);
end $$;
create function astor_order_private.evidence_release(p_id uuid,p_version bigint,p_evidence uuid,p_left_sha text,p_right_sha text,p_receipt text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();o astor_order_private.orders%rowtype;e astor_order_private.measure_evidence%rowtype;
begin
 select * into o from astor_order_private.orders where id=p_id for update;
 if not found or o.lab_id<>a or not astor_order_private.operator_ok(a,'lab') or not astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id) then raise exception 'Evidencia no disponible' using errcode='42501';end if;
 if o.version is distinct from p_version or o.measure_evidence_id is distinct from p_evidence or o.status<>'paid' then raise exception 'Versión obsoleta' using errcode='40001';end if;
 select * into e from astor_order_private.measure_evidence where id=p_evidence and order_id=o.id for update;
 if not found or e.state<>'verified' or not astor_order_private.evidence_present(e) or e.left_sha is distinct from p_left_sha or e.right_sha is distinct from p_right_sha then raise exception 'Reabre y coteja los dos originales antes de liberar';end if;
 update astor_order_private.measure_evidence set release_verified_by=a,release_verified_version=p_version where id=e.id;
 return astor_order_private.transition(p_id,p_version,'release',jsonb_build_object('receiptRef',p_receipt));
end $$;
-- Guard ALL existing RPC transition paths. Direct legacy review/release cannot bypass the new bridge.
create function astor_order_private.evidence_order_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare e astor_order_private.measure_evidence%rowtype;
begin
 if new.status in ('quoted','held') then return new;end if;
 select * into e from astor_order_private.measure_evidence where id=new.measure_evidence_id and order_id=new.id;
 if not found or e.state<>'verified' or e.verified_by is distinct from new.reviewer_id or not astor_order_private.evidence_present(e) then raise exception 'Evidencia de medición vigente y completa requerida';end if;
 if new.status='reviewed' and old.status='quoted' then
  if (new.technical-array['reviewedBy','reviewedAt']) is distinct from e.review_snapshot then raise exception 'Revisión no corresponde a la evidencia';end if;
  new.technical:=new.technical||jsonb_build_object('evidenceId',e.id,'leftSha',e.left_sha,'rightSha',e.right_sha,'evidenceRevision',e.revision);
 elsif new.technical->>'evidenceId' is distinct from e.id::text or new.technical->>'evidenceRevision' is distinct from e.revision::text or new.technical->>'leftSha' is distinct from e.left_sha or new.technical->>'rightSha' is distinct from e.right_sha or (new.technical-array['reviewedBy','reviewedAt','evidenceId','leftSha','rightSha','evidenceRevision']) is distinct from e.review_snapshot then raise exception 'Revisión desactualizada';end if;
 if new.status='released' and old.status='paid' and (e.release_verified_by is distinct from new.lab_id or e.release_verified_version is distinct from old.version) then raise exception 'Laboratorio debe cotejar evidencia vigente antes de liberar';end if;
 return new;
end $$;
create trigger astor_measure_order_guard before update on astor_order_private.orders for each row execute function astor_order_private.evidence_order_guard();

revoke all on function astor_order_private.evidence_path(astor_order_private.measure_evidence,text),astor_order_private.evidence_present(astor_order_private.measure_evidence),astor_order_private.geometry_ok(jsonb,text),astor_order_private.evidence_order_guard(),astor_order_private.evidence_view(uuid),astor_order_private.evidence_patient_orders(),astor_order_private.evidence_start(uuid,bigint,text,text),astor_order_private.evidence_submit(uuid,bigint,uuid,text,text,jsonb),astor_order_private.evidence_review(uuid,bigint,uuid,text,text,jsonb,jsonb),astor_order_private.evidence_release(uuid,bigint,uuid,text,text,text) from public,anon,authenticated;
grant execute on function astor_order_private.evidence_view(uuid),astor_order_private.evidence_patient_orders(),astor_order_private.evidence_start(uuid,bigint,text,text),astor_order_private.evidence_submit(uuid,bigint,uuid,text,text,jsonb),astor_order_private.evidence_review(uuid,bigint,uuid,text,text,jsonb,jsonb),astor_order_private.evidence_release(uuid,bigint,uuid,text,text,text) to authenticated;
create function public.astor_measure_pilot_orders() returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.evidence_patient_orders()$$;
create function public.astor_measure_pilot_read(p_id uuid) returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.evidence_view(p_id)$$;
create function public.astor_measure_pilot_start(p_id uuid,p_version bigint,p_left_ext text,p_right_ext text) returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.evidence_start(p_id,p_version,p_left_ext,p_right_ext)$$;
create function public.astor_measure_pilot_submit(p_id uuid,p_version bigint,p_evidence uuid,p_left_sha text,p_right_sha text,p_estimates jsonb) returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.evidence_submit(p_id,p_version,p_evidence,p_left_sha,p_right_sha,p_estimates)$$;
create function public.astor_measure_pilot_review(p_id uuid,p_version bigint,p_evidence uuid,p_left_sha text,p_right_sha text,p_left jsonb,p_right jsonb) returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.evidence_review(p_id,p_version,p_evidence,p_left_sha,p_right_sha,p_left,p_right)$$;
create function public.astor_measure_pilot_release(p_id uuid,p_version bigint,p_evidence uuid,p_left_sha text,p_right_sha text,p_receipt text) returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.evidence_release(p_id,p_version,p_evidence,p_left_sha,p_right_sha,p_receipt)$$;
revoke all on function public.astor_measure_pilot_orders(),public.astor_measure_pilot_read(uuid),public.astor_measure_pilot_start(uuid,bigint,text,text),public.astor_measure_pilot_submit(uuid,bigint,uuid,text,text,jsonb),public.astor_measure_pilot_review(uuid,bigint,uuid,text,text,jsonb,jsonb),public.astor_measure_pilot_release(uuid,bigint,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.astor_measure_pilot_orders(),public.astor_measure_pilot_read(uuid),public.astor_measure_pilot_start(uuid,bigint,text,text),public.astor_measure_pilot_submit(uuid,bigint,uuid,text,text,jsonb),public.astor_measure_pilot_review(uuid,bigint,uuid,text,text,jsonb,jsonb),public.astor_measure_pilot_release(uuid,bigint,uuid,text,text,text) to authenticated;
commit;

-- Candidate, synthetic-only. Require a trusted server download before either critical transition.
-- Never apply to hosted project until deployment/privacy review and explicit authorization.
begin;
alter table astor_order_private.measure_evidence
 add column trusted_review jsonb,
 add column trusted_release jsonb;
-- The fingerprint binds an object to Storage's metadata at the time of download.
-- This is not a substitute for immutable Storage or independent backup.
create function astor_order_private.trusted_fingerprint(e astor_order_private.measure_evidence)
returns jsonb language sql stable set search_path='' as $$
 select case when count(*)=2 then jsonb_object_agg(f.name,jsonb_build_object('id',f.id,'updatedAt',f.updated_at,'metadata',f.metadata)) else null end
 from storage.objects f where f.bucket_id='astor-measure-pilot'
 and f.name in (astor_order_private.evidence_path(e,'left'),astor_order_private.evidence_path(e,'right'))
$$;
-- Only the trusted server authenticates the staff caller with GoTrue and supplies that user ID.
-- Never accept an actor, URL, path or client hash directly from a browser.
create function astor_order_private.trusted_prepare(p_id uuid,p_version bigint,p_evidence uuid,p_actor uuid,p_phase text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o astor_order_private.orders%rowtype;e astor_order_private.measure_evidence%rowtype;f jsonb;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'Servicio requerido' using errcode='42501';end if;
 select * into o from astor_order_private.orders where id=p_id for update;
 if not found or p_version is distinct from o.version or p_evidence is distinct from o.measure_evidence_id
 or not astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id)
 or not coalesce((p_phase='review' and o.status='quoted' and o.reviewer_id=p_actor and astor_order_private.operator_ok(p_actor,'reviewer'))
 or (p_phase='release' and o.status='paid' and o.lab_id=p_actor and astor_order_private.operator_ok(p_actor,'lab')),false)
 then raise exception 'Verificación no disponible' using errcode='42501';end if;
 select * into e from astor_order_private.measure_evidence where id=p_evidence and order_id=o.id for update;
 if not found or not coalesce((p_phase='review' and e.state='submitted') or (p_phase='release' and e.state='verified'),false)
 then raise exception 'Evidencia no disponible';end if;
 f:=astor_order_private.trusted_fingerprint(e);
 if f is null or e.left_sha is null or e.right_sha is null then raise exception 'Originales incompletos';end if;
 return jsonb_build_object('orderId',o.id,'version',o.version,'evidenceId',e.id,'revision',e.revision,'phase',p_phase,
 'leftPath',astor_order_private.evidence_path(e,'left'),'rightPath',astor_order_private.evidence_path(e,'right'),
 'leftSha',e.left_sha,'rightSha',e.right_sha,'fingerprint',f);
end $$;
create function astor_order_private.trusted_confirm(p_id uuid,p_version bigint,p_evidence uuid,p_actor uuid,p_phase text,p_fingerprint jsonb,p_left_sha text,p_right_sha text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actual jsonb;proof jsonb;
begin
 -- Rechecks assignment, version, phase, active membership, exact object metadata under order lock.
 actual:=astor_order_private.trusted_prepare(p_id,p_version,p_evidence,p_actor,p_phase);
 if actual->'fingerprint' is distinct from p_fingerprint or actual->>'leftSha' is distinct from p_left_sha
 or actual->>'rightSha' is distinct from p_right_sha then raise exception 'Los originales cambiaron o no coinciden';end if;
 proof:=jsonb_build_object('actor',p_actor,'version',p_version,'phase',p_phase,'evidenceId',p_evidence,
 'revision',actual->'revision','leftSha',p_left_sha,'rightSha',p_right_sha,'fingerprint',p_fingerprint,'verifiedAt',clock_timestamp());
 if p_phase='review' then update astor_order_private.measure_evidence set trusted_review=proof where id=p_evidence;
 else update astor_order_private.measure_evidence set trusted_release=proof where id=p_evidence;end if;
 return jsonb_build_object('verified',true,'phase',p_phase,'version',p_version);
end $$;
create function public.astor_trusted_pilot_prepare(p_id uuid,p_version bigint,p_evidence uuid,p_actor uuid,p_phase text)
returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.trusted_prepare(p_id,p_version,p_evidence,p_actor,p_phase)$$;
create function public.astor_trusted_pilot_confirm(p_id uuid,p_version bigint,p_evidence uuid,p_actor uuid,p_phase text,p_fingerprint jsonb,p_left_sha text,p_right_sha text)
returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.trusted_confirm(p_id,p_version,p_evidence,p_actor,p_phase,p_fingerprint,p_left_sha,p_right_sha)$$;
grant usage on schema astor_order_private to service_role;
revoke all on function astor_order_private.trusted_fingerprint(astor_order_private.measure_evidence),astor_order_private.trusted_prepare(uuid,bigint,uuid,uuid,text),astor_order_private.trusted_confirm(uuid,bigint,uuid,uuid,text,jsonb,text,text),public.astor_trusted_pilot_prepare(uuid,bigint,uuid,uuid,text),public.astor_trusted_pilot_confirm(uuid,bigint,uuid,uuid,text,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function astor_order_private.trusted_prepare(uuid,bigint,uuid,uuid,text),astor_order_private.trusted_confirm(uuid,bigint,uuid,uuid,text,jsonb,text,text),public.astor_trusted_pilot_prepare(uuid,bigint,uuid,uuid,text),public.astor_trusted_pilot_confirm(uuid,bigint,uuid,uuid,text,jsonb,text,text) to service_role;
create function astor_order_private.trusted_transition_guard()
returns trigger language plpgsql security invoker set search_path='' as $$
declare e astor_order_private.measure_evidence%rowtype;proof jsonb;phase text;actor uuid;fingerprint jsonb;
begin
 if old.status='quoted' and new.status='reviewed' then phase:='review';actor:=new.reviewer_id;
 elsif old.status='paid' and new.status='released' then phase:='release';actor:=new.lab_id;
 else return new;end if;
 select * into e from astor_order_private.measure_evidence where id=new.measure_evidence_id and order_id=new.id;
 if not found then raise exception 'Verificación de servidor requerida';end if;
 proof:=case when phase='review' then e.trusted_review else e.trusted_release end;
 fingerprint:=astor_order_private.trusted_fingerprint(e);
 if proof is null or fingerprint is null or auth.uid() is distinct from actor
 or proof->>'actor' is distinct from actor::text or proof->>'phase' is distinct from phase
 or proof->>'version' is distinct from old.version::text or proof->>'evidenceId' is distinct from e.id::text
 or proof->>'revision' is distinct from e.revision::text or proof->>'leftSha' is distinct from e.left_sha
 or proof->>'rightSha' is distinct from e.right_sha or proof->'fingerprint' is distinct from fingerprint
 or coalesce((proof->>'verifiedAt')::timestamptz < clock_timestamp()-interval '2 minutes',true)
 then raise exception 'Cotejo reciente de originales por servidor requerido';end if;
 return new;
end $$;
revoke all on function astor_order_private.trusted_transition_guard() from public,anon,authenticated,service_role;
create trigger astor_trusted_transition_guard before update on astor_order_private.orders
 for each row execute function astor_order_private.trusted_transition_guard();
commit;

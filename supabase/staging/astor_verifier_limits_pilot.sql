-- Synthetic candidate only. Persistent quota and live session check for the trusted Edge service.
-- Keep limited operational reservations separate from authoritative clinical/audit records.
begin;
create table astor_order_private.verifier_attempts(
 id uuid primary key default gen_random_uuid(), actor_id uuid not null,session_id uuid not null,
 order_id uuid not null,evidence_id uuid not null,order_version bigint not null check(order_version>0),
 phase text not null check(phase in ('review','release')),created_at timestamptz not null default clock_timestamp(),
 consumed boolean not null default false
);
create index verifier_attempts_actor_time on astor_order_private.verifier_attempts(actor_id,created_at);
create index verifier_attempts_time on astor_order_private.verifier_attempts(created_at);
alter table astor_order_private.verifier_attempts enable row level security;
revoke all on astor_order_private.verifier_attempts from public,anon,authenticated,service_role;
create function astor_order_private.verifier_session(p_actor uuid,p_session uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
 where s.id=p_session and s.user_id=p_actor and u.id=p_actor and coalesce(u.is_anonymous,false)=false
 and (s.not_after is null or s.not_after>now()))
$$;
create function astor_order_private.verifier_reserve(p_id uuid,p_version bigint,p_evidence uuid,p_actor uuid,p_phase text,p_session uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare spec jsonb;attempt uuid;actor_count bigint;total_count bigint;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' or not astor_order_private.verifier_session(p_actor,p_session) then raise exception 'Sesión no disponible' using errcode='42501';end if;
 -- Global quota lock precedes order lock consistently. No storage reads or clinical data in this transaction.
 perform pg_advisory_xact_lock(709824001);
 select count(*) into actor_count from astor_order_private.verifier_attempts where actor_id=p_actor and created_at>clock_timestamp()-interval '5 minutes';
 select count(*) into total_count from astor_order_private.verifier_attempts where created_at>clock_timestamp()-interval '5 minutes';
 if actor_count>=10 or total_count>=60 then raise exception 'Límite temporal de cotejo' using errcode='PT429';end if;
 spec:=astor_order_private.trusted_prepare(p_id,p_version,p_evidence,p_actor,p_phase);
 -- Only authorized and current attempts are counted. TTL pertains to quota records, not case history.
 delete from astor_order_private.verifier_attempts where created_at<clock_timestamp()-interval '24 hours';
 insert into astor_order_private.verifier_attempts(actor_id,session_id,order_id,evidence_id,order_version,phase)
 values(p_actor,p_session,p_id,p_evidence,p_version,p_phase) returning id into attempt;
 return spec||jsonb_build_object('attemptId',attempt);
end $$;
create function astor_order_private.verifier_confirm(p_id uuid,p_version bigint,p_evidence uuid,p_actor uuid,p_phase text,p_session uuid,p_attempt uuid,p_fingerprint jsonb,p_left_sha text,p_right_sha text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a astor_order_private.verifier_attempts%rowtype;result jsonb;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' or not astor_order_private.verifier_session(p_actor,p_session) then raise exception 'Sesión no disponible' using errcode='42501';end if;
 select * into a from astor_order_private.verifier_attempts where id=p_attempt for update;
 if not found or a.consumed or a.actor_id is distinct from p_actor or a.session_id is distinct from p_session
 or a.order_id is distinct from p_id or a.evidence_id is distinct from p_evidence or a.order_version is distinct from p_version
 or a.phase is distinct from p_phase or a.created_at<clock_timestamp()-interval '2 minutes' then raise exception 'Cotejo no disponible';end if;
 result:=astor_order_private.trusted_confirm(p_id,p_version,p_evidence,p_actor,p_phase,p_fingerprint,p_left_sha,p_right_sha);
 update astor_order_private.verifier_attempts set consumed=true where id=p_attempt;
 return result;
end $$;
create function public.astor_verifier_pilot_reserve(p_id uuid,p_version bigint,p_evidence uuid,p_actor uuid,p_phase text,p_session uuid)
returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.verifier_reserve(p_id,p_version,p_evidence,p_actor,p_phase,p_session)$$;
create function public.astor_verifier_pilot_confirm(p_id uuid,p_version bigint,p_evidence uuid,p_actor uuid,p_phase text,p_session uuid,p_attempt uuid,p_fingerprint jsonb,p_left_sha text,p_right_sha text)
returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.verifier_confirm(p_id,p_version,p_evidence,p_actor,p_phase,p_session,p_attempt,p_fingerprint,p_left_sha,p_right_sha)$$;
revoke all on function astor_order_private.verifier_session(uuid,uuid),astor_order_private.verifier_reserve(uuid,bigint,uuid,uuid,text,uuid),astor_order_private.verifier_confirm(uuid,bigint,uuid,uuid,text,uuid,uuid,jsonb,text,text),public.astor_verifier_pilot_reserve(uuid,bigint,uuid,uuid,text,uuid),public.astor_verifier_pilot_confirm(uuid,bigint,uuid,uuid,text,uuid,uuid,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function astor_order_private.verifier_reserve(uuid,bigint,uuid,uuid,text,uuid),astor_order_private.verifier_confirm(uuid,bigint,uuid,uuid,text,uuid,uuid,jsonb,text,text),public.astor_verifier_pilot_reserve(uuid,bigint,uuid,uuid,text,uuid),public.astor_verifier_pilot_confirm(uuid,bigint,uuid,uuid,text,uuid,uuid,jsonb,text,text) to service_role;
-- No compatibility bypass through the prior service-role public RPC wrappers.
revoke execute on function public.astor_trusted_pilot_prepare(uuid,bigint,uuid,uuid,text), public.astor_trusted_pilot_confirm(uuid,bigint,uuid,uuid,text,jsonb,text,text),astor_order_private.trusted_prepare(uuid,bigint,uuid,uuid,text),astor_order_private.trusted_confirm(uuid,bigint,uuid,uuid,text,jsonb,text,text) from service_role;
commit;

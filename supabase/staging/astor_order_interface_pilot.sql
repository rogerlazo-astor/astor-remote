-- Synthetic staging interface discovery; only assigned staff, no PII.
begin;
create function astor_order_private.context() returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();roles jsonb;candidates jsonb:='[]'::jsonb;operators jsonb:='[]'::jsonb;
begin
 select coalesce(jsonb_agg(role order by role),'[]'::jsonb) into roles from astor_order_private.operators where user_id=a and astor_order_private.operator_ok(a,role);
 if jsonb_array_length(roles)=0 then raise exception 'Equipo de piloto no habilitado' using errcode='42501';end if;
 if roles ? 'reviewer' then
  select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into candidates from (
   select r.id,r.site,r.created_at from public.astor_rx_requests r
   where r.reviewer_id=a and astor_order_private.active_intake(r.id,r.owner_id,a)
   and not exists(select 1 from astor_order_private.orders o where o.rx_id=r.id)
   order by r.created_at desc limit 100
  )t;
  select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into operators from (
   select o.user_id,o.role from astor_order_private.operators o
   where o.role in('cashier','lab','qa','dispatch') and astor_order_private.operator_ok(o.user_id,o.role)
   order by o.role,o.user_id limit 100
  )t;
 end if;
 return jsonb_build_object('actor',a,'roles',roles,'candidates',candidates,'operators',operators,'mode','synthetic-only');
end $$;
create function astor_order_private.list_orders() returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=astor_order_private.actor();result jsonb;
begin
 if not exists(select 1 from astor_order_private.operators x where user_id=a and astor_order_private.operator_ok(a,role)) then raise exception 'Equipo de piloto no habilitado' using errcode='42501';end if;
 select coalesce(jsonb_agg(astor_order_private.projection(t.ord,a)),'[]'::jsonb) into result from(
  select o as ord from astor_order_private.orders o
  where astor_order_private.operator_ok(a,'admin') or
  (astor_order_private.active_intake(o.rx_id,o.patient_id,o.reviewer_id) and
   ((o.reviewer_id=a and astor_order_private.operator_ok(a,'reviewer')) or
   (o.cashier_id=a and astor_order_private.operator_ok(a,'cashier')) or
   (o.lab_id=a and astor_order_private.operator_ok(a,'lab')) or
   (o.qa_id=a and astor_order_private.operator_ok(a,'qa')) or
   (o.dispatch_id=a and astor_order_private.operator_ok(a,'dispatch'))))
  order by o.updated_at desc limit 100
 )t;
 return result;
end $$;
revoke all on function astor_order_private.context(),astor_order_private.list_orders() from public,anon,authenticated;
grant execute on function astor_order_private.context(),astor_order_private.list_orders() to authenticated;
create function public.astor_order_pilot_context() returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.context()$$;
create function public.astor_order_pilot_list() returns jsonb language sql security invoker set search_path='' as $$select astor_order_private.list_orders()$$;
revoke all on function public.astor_order_pilot_context(),public.astor_order_pilot_list() from public,anon,authenticated;
grant execute on function public.astor_order_pilot_context(),public.astor_order_pilot_list() to authenticated;
commit;

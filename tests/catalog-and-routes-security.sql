-- Real catalogue is never duplicated here. Only synthetic leads/users, rollback.
begin;
insert into auth.users(id,email,aud,role) values
 ('a5710000-0000-4000-8000-000000000001','catalog-test-staff@example.invalid','authenticated','authenticated'),
 ('a5710000-0000-4000-8000-000000000002','catalog-test-patient@example.invalid','authenticated','authenticated');
insert into public.astor_profiles(user_id,role) values
 ('a5710000-0000-4000-8000-000000000001','staff'),
 ('a5710000-0000-4000-8000-000000000002','patient')
on conflict(user_id) do update set role=excluded.role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a5710000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5710000-0000-4000-8000-000000000002',true);
do $$ begin
 if exists(select 1 from public.astor_catalog_reference) then raise exception 'FAIL patient catalog read'; end if;
 begin
  update public.astor_catalog_reference set price_clp=1;
  raise exception 'FAIL patient catalogue mutation';
 exception when insufficient_privilege then null; end;
 begin
  update public.astor_profiles set role='staff' where user_id=auth.uid();
  raise exception 'FAIL profile escalation';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"a5710000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}',true);
select set_config('request.jwt.claim.sub','a5710000-0000-4000-8000-000000000001',true);
do $$ begin
 if exists(select 1 from public.astor_catalog_reference) then raise exception 'FAIL anonymous staff catalog read'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"a5710000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}',true);
do $$ begin
 if not exists(select 1 from public.astor_catalog_reference) then raise exception 'FAIL authenticated staff catalog read'; end if;
 if exists(select 1 from public.astor_catalog_reference where published) then raise exception 'FAIL published unapproved reference'; end if;
 begin
  update public.astor_catalog_reference set price_clp=1;
  raise exception 'FAIL staff catalogue mutation';
 exception when insufficient_privilege then null; end;
end $$;
insert into public.astor_remote_leads(id,contact_name,phone,city,care_path) values
 ('a5711000-0000-4000-8000-000000000001','TEST RX','000000000','TEST','prescription'),
 ('a5711000-0000-4000-8000-000000000002','TEST NO RX','000000000','TEST','remote-eval'),
 ('a5711000-0000-4000-8000-000000000003','TEST UNKNOWN','000000000','TEST','unknown');
update public.astor_remote_leads set stage='Contactado' where id in ('a5711000-0000-4000-8000-000000000001','a5711000-0000-4000-8000-000000000002','a5711000-0000-4000-8000-000000000003');
update public.astor_remote_leads set stage='Cotizado',quote_amount=12345 where id='a5711000-0000-4000-8000-000000000001';
do $$ declare target uuid; begin
 if (select stage from public.astor_remote_leads where id='a5711000-0000-4000-8000-000000000001')<>'Cotizado' then raise exception 'FAIL direct quote with order'; end if;
 foreach target in array array['a5711000-0000-4000-8000-000000000002'::uuid,'a5711000-0000-4000-8000-000000000003'::uuid] loop
  begin
   update public.astor_remote_leads set stage='Cotizado',quote_amount=12345 where id=target;
   raise exception 'FAIL direct quote without explicit order';
  exception when others then if sqlerrm<>'Avanza una etapa a la vez; cotización directa solo con orden' then raise; end if; end;
 end loop;
 begin
  update public.astor_remote_leads set care_path='remote-eval' where id='a5711000-0000-4000-8000-000000000001';
  raise exception 'FAIL route changed after quotation';
 exception when others then if sqlerrm<>'No se puede cambiar modalidad después de cotizar o cerrar' then raise; end if; end;
 begin
  update public.astor_remote_leads set stage='Pago confirmado',paid_amount=1,paid_at=current_date,payment_ref='SYNTHETIC' where id='a5711000-0000-4000-8000-000000000001';
  raise exception 'FAIL mismatched payment';
 exception when check_violation then null; end;
end $$;
update public.astor_remote_leads set stage='Evaluación coordinada' where id='a5711000-0000-4000-8000-000000000002';
update public.astor_remote_leads set stage='Cotizado',quote_amount=12345 where id='a5711000-0000-4000-8000-000000000002';
do $$ begin
 if (select stage from public.astor_remote_leads where id='a5711000-0000-4000-8000-000000000002')<>'Cotizado' then raise exception 'FAIL normal evaluation route'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform count(*) from public.astor_catalog_reference; raise exception 'FAIL anon catalog read'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'PASS: reference read/write isolation and both lead routes; rollback' as result;
rollback;

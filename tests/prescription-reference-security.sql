-- Test server matching against real catalogue and only synthetic identities. Rollback.
begin;
insert into auth.users(id,email,aud,role) values
 ('a5720000-0000-4000-8000-000000000001','rx-test-staff@example.invalid','authenticated','authenticated'),
 ('a5720000-0000-4000-8000-000000000002','rx-test-patient@example.invalid','authenticated','authenticated');
insert into public.astor_profiles(user_id,role) values
 ('a5720000-0000-4000-8000-000000000001','staff'),
 ('a5720000-0000-4000-8000-000000000002','patient')
on conflict(user_id) do update set role=excluded.role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a5720000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5720000-0000-4000-8000-000000000002',true);
do $$ begin
 begin perform public.astor_prescription_reference('{}');raise exception 'FAIL patient RPC';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"a5720000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}',true);
select set_config('request.jwt.claim.sub','a5720000-0000-4000-8000-000000000001',true);
do $$ begin
 begin perform public.astor_prescription_reference('{}');raise exception 'FAIL anonymous staff RPC';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"a5720000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}',true);
do $$
declare b jsonb:='{"documentType":"prescription","readable":true,"explicit":true,"conflict":false,"unmappedInstructions":false,"site":"arica","kind":"traditional","side":"both","quantity":2}'::jsonb;
 q jsonb; i record; height integer; cnt integer:=0; patch jsonb;
begin
 for i in select * from public.astor_catalog_reference where item_group='plantar_lab' and (variant like 'heel_lift_%' or variant in ('traditional_pair','traditional_single')) loop
  if i.variant like 'heel_lift_%' then
   foreach height in array array[greatest(1,split_part(i.variant,'_',3)::int),split_part(i.variant,'_',4)::int] loop
    q:=public.astor_prescription_reference(b||jsonb_build_object('site',i.site,'kind','heel_lift_only','side','right','quantity',1,'heightRole','prescribed_heel_lift','heightMm',height));
    if q->>'status' is distinct from 'reference' or q->>'sku' is distinct from i.sku or (q->>'amountCLP')::int is distinct from i.price_clp or q->'customerReady' is distinct from 'false'::jsonb or q->'paymentAuthorized' is distinct from 'false'::jsonb then raise exception 'FAIL heel match';end if;cnt:=cnt+1;
   end loop;
  else
   q:=public.astor_prescription_reference(b||jsonb_build_object('site',i.site,'side',case when i.variant='traditional_pair' then 'both' else 'left' end,'quantity',case when i.variant='traditional_pair' then 2 else 1 end));
   if q->>'status' is distinct from 'reference' or q->>'sku' is distinct from i.sku or (q->>'amountCLP')::int is distinct from i.price_clp or q->'customerReady' is distinct from 'false'::jsonb or q->'paymentAuthorized' is distinct from 'false'::jsonb then raise exception 'FAIL traditional match';end if;cnt:=cnt+1;
  end if;
 end loop;
 if cnt<>32 then raise exception 'FAIL reference coverage %',cnt;end if;
 for patch in select value from jsonb_array_elements('[{"documentType":"diagnostic_report"},{"readable":false},{"explicit":false},{"conflict":true},{"unmappedInstructions":true},{"site":"national"},{"kind":"generic_insole"},{"kind":"complete_plus_lift"},{"kind":"custom_correction"},{"heightMm":6},{"quantity":"2"},{"quantity":1},{"side":"unknown"},{"fullName":"synthetic"}]'::jsonb) loop
   if public.astor_prescription_reference(b||patch)->>'status' is distinct from 'review' then raise exception 'FAIL incomplete instruction';end if;
 end loop;
 b:=b||'{"kind":"heel_lift_only","side":"left","quantity":1,"heightRole":"prescribed_heel_lift","heightMm":15}';
 for patch in select value from jsonb_array_elements('[{"heightMm":0},{"heightMm":101},{"heightMm":10.5},{"heightMm":"15"},{"heightRole":"observed_discrepancy"},{"heightRole":"medial_wedge"},{"side":"both"},{"quantity":2}]'::jsonb) loop
   if public.astor_prescription_reference(b||patch)->>'status' is distinct from 'review' then raise exception 'FAIL invalid heel indication';end if;
 end loop;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform public.astor_prescription_reference('{}');raise exception 'FAIL anon RPC';exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'PASS: 32 catalogue cases, 22 ambiguity cases, staff/patient/anonymous isolation; rollback' as result;
rollback;

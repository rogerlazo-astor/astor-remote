-- Run only transactionally with administrative connection; all data fictitious, rolled back.
begin;
insert into auth.users(id,email,aud,role) values
 ('a5700000-0000-4000-8000-000000000001','pilot-test-a@example.invalid','authenticated','authenticated'),
 ('a5700000-0000-4000-8000-000000000002','pilot-test-b@example.invalid','authenticated','authenticated'),
 ('a5700000-0000-4000-8000-000000000003','pilot-test-review@example.invalid','authenticated','authenticated'),
 ('a5700000-0000-4000-8000-000000000004','pilot-test-inactive@example.invalid','authenticated','authenticated');
insert into public.astor_intake_members(user_id,role,active,reviewer_id) values
 ('a5700000-0000-4000-8000-000000000003','reviewer',true,null),
 ('a5700000-0000-4000-8000-000000000001','patient',true,'a5700000-0000-4000-8000-000000000003'),
 ('a5700000-0000-4000-8000-000000000002','patient',true,'a5700000-0000-4000-8000-000000000003'),
 ('a5700000-0000-4000-8000-000000000004','patient',false,'a5700000-0000-4000-8000-000000000003');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a5700000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5700000-0000-4000-8000-000000000001',true);
insert into public.astor_intake_cases(id, reviewer_id,modality) values ('a5701000-0000-4000-8000-000000000001','a5700000-0000-4000-8000-000000000003','remote-eval');
do $$
begin
 if (select count(*) from public.astor_intake_cases)<>1 then raise exception 'FAIL owner read'; end if;
 begin
  update public.astor_intake_cases set status='eligible' where id='a5701000-0000-4000-8000-000000000001';
  raise exception 'FAIL patient approval';
 exception when others then if sqlerrm like 'FAIL %' then raise; end if; end;
 begin
  update public.astor_intake_cases set reviewer_id='a5700000-0000-4000-8000-000000000002' where id='a5701000-0000-4000-8000-000000000001';
  raise exception 'FAIL reassignment';
 exception when others then if sqlerrm like 'FAIL %' then raise; end if; end;
 begin
  update public.astor_intake_cases set status='submitted' where id='a5701000-0000-4000-8000-000000000001';
  raise exception 'FAIL incomplete submission';
 exception when others then if sqlerrm like 'FAIL %' then raise; end if; end;
 update public.astor_intake_cases set details='{"fullName":"PILOT A","city":"TEST","phone":"000000000","diagnosis":"synthetic","consent":true,"consentVersion":"pilot-v1-pending-validation","adult":true,"finalConfirmation":true,"leftLengthCm":25,"rightLengthCm":25,"leftMttWidthCm":9,"rightMttWidthCm":9,"painScale":0,"hasWound":false,"redFlagNeuropathy":false,"redFlagRecentInjury":false}' where id='a5701000-0000-4000-8000-000000000001';
 if (select version from public.astor_intake_cases where id='a5701000-0000-4000-8000-000000000001')<>2 then raise exception 'FAIL version'; end if;
 begin
  update public.astor_intake_cases set status='submitted' where id='a5701000-0000-4000-8000-000000000001';
  raise exception 'FAIL missing files';
 exception when others then if sqlerrm<>'Faltan archivos requeridos del piloto' then raise; end if; end;
 begin
  update public.astor_intake_members set role='reviewer' where user_id=auth.uid();
  raise exception 'FAIL role escalation';
 exception when insufficient_privilege then null; end;
 begin
  delete from public.astor_intake_cases where id='a5701000-0000-4000-8000-000000000001';
  raise exception 'FAIL hard delete';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"a5700000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5700000-0000-4000-8000-000000000002',true);
do $$ begin
 if exists(select 1 from public.astor_intake_cases) then raise exception 'FAIL cross-patient read'; end if;
 update public.astor_intake_cases set details='{}' where id='a5701000-0000-4000-8000-000000000001';
 if found then raise exception 'FAIL cross-patient write'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"a5700000-0000-4000-8000-000000000003","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5700000-0000-4000-8000-000000000003',true);
do $$ begin
 if exists(select 1 from public.astor_intake_cases) then raise exception 'FAIL reviewer sees draft'; end if;
 update public.astor_intake_cases set status='eligible' where id='a5701000-0000-4000-8000-000000000001';
 if found then raise exception 'FAIL reviewer bypass draft'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"a5700000-0000-4000-8000-000000000004","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5700000-0000-4000-8000-000000000004',true);
do $$ begin if exists(select 1 from public.astor_intake_members) then raise exception 'FAIL inactive member'; end if; end $$;
select set_config('request.jwt.claims','{"sub":"a5700000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}',true);
select set_config('request.jwt.claim.sub','a5700000-0000-4000-8000-000000000001',true);
do $$ begin if exists(select 1 from public.astor_intake_cases) then raise exception 'FAIL anonymous auth'; end if; end $$;
reset role;
set local role anon;
do $$ begin
 begin perform count(*) from public.astor_intake_cases; raise exception 'FAIL anon read'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if (select count(*) from astor_intake_private.events where case_id='a5701000-0000-4000-8000-000000000001')<>1 then raise exception 'FAIL audit event'; end if;
 if (select public from storage.buckets where id='astor-intake-pilot') then raise exception 'FAIL bucket public'; end if;
end $$;
select 'PASS: all assertions; rollback all fixtures' as result;
rollback;

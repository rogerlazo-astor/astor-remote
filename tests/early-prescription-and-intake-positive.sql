-- Only synthetic identities and storage METADATA; no object bytes; transaction rollback.
begin;
insert into auth.users(id,email,aud,role) values
 ('a5730000-0000-4000-8000-000000000001','early-a@example.invalid','authenticated','authenticated'),
 ('a5730000-0000-4000-8000-000000000002','early-b@example.invalid','authenticated','authenticated'),
 ('a5730000-0000-4000-8000-000000000003','early-reviewer@example.invalid','authenticated','authenticated'),
 ('a5730000-0000-4000-8000-000000000004','early-other-reviewer@example.invalid','authenticated','authenticated');
insert into public.astor_intake_members(user_id,role,active,reviewer_id) values
 ('a5730000-0000-4000-8000-000000000003','reviewer',true,null),
 ('a5730000-0000-4000-8000-000000000004','reviewer',true,null),
 ('a5730000-0000-4000-8000-000000000001','patient',true,'a5730000-0000-4000-8000-000000000003'),
 ('a5730000-0000-4000-8000-000000000002','patient',true,'a5730000-0000-4000-8000-000000000004');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a5730000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5730000-0000-4000-8000-000000000001',true);
insert into public.astor_rx_requests(id,reviewer_id,site,extension,consent_version) values
 ('a5731000-0000-4000-8000-000000000001','a5730000-0000-4000-8000-000000000003','arica','pdf','synthetic-pilot-v1');
do $$ begin
 begin update public.astor_rx_requests set status='submitted';raise exception 'FAIL missing order';exception when others then if sqlerrm<>'Adjunta la orden antes de enviar' then raise;end if;end;
 begin update public.astor_rx_requests set status='read';raise exception 'FAIL patient read decision';exception when others then if sqlerrm like 'FAIL %' then raise;end if;end;
 begin insert into storage.objects(bucket_id,name) values('astor-rx-pilot','a5730000-0000-4000-8000-000000000001/a5731000-0000-4000-8000-000000000001/orden.jpg');raise exception 'FAIL wrong path';exception when insufficient_privilege then null;end;
end $$;
insert into storage.objects(bucket_id,name) values('astor-rx-pilot','a5730000-0000-4000-8000-000000000001/a5731000-0000-4000-8000-000000000001/orden.pdf');
-- An early request needs only its order, no measurements or clinical data.
update public.astor_rx_requests set status='submitted' where id='a5731000-0000-4000-8000-000000000001' and version=1;
do $$ begin
 if (select status from public.astor_rx_requests where id='a5731000-0000-4000-8000-000000000001') is distinct from 'submitted' then raise exception 'FAIL early submission';end if;
 begin delete from storage.objects where bucket_id='astor-rx-pilot';if found then raise exception 'FAIL delete';end if;exception when insufficient_privilege then null;end;
 update storage.objects set name='bad' where bucket_id='astor-rx-pilot';if found then raise exception 'FAIL update';end if;
end $$;
-- Both existing clinical routes: all required filenames must pass storage RLS using patient JWT.
insert into public.astor_intake_cases(id,reviewer_id,modality,details)
select id::uuid,'a5730000-0000-4000-8000-000000000003',mode,
 '{"fullName":"SYNTHETIC","city":"TEST","phone":"000000000","diagnosis":"TEST","consent":true,"consentVersion":"pilot-v1-pending-validation","adult":true,"finalConfirmation":true,"leftLengthCm":25,"rightLengthCm":25,"leftMttWidthCm":9,"rightMttWidthCm":9,"painScale":0,"hasWound":false,"redFlagNeuropathy":false,"redFlagRecentInjury":false}'::jsonb
 from (values('a5732000-0000-4000-8000-000000000001','prescription'),('a5732000-0000-4000-8000-000000000002','remote-eval'))v(id,mode);
insert into storage.objects(bucket_id,name)
 select 'astor-intake-pilot',c.owner_id::text||'/'||c.id::text||'/'||f
 from public.astor_intake_cases c cross join unnest(array['leftDorsal.jpg','leftPlantar.jpg','leftMedial.jpg','leftLateral.jpg','leftPosterior.jpg','rightDorsal.jpg','rightPlantar.jpg','rightMedial.jpg','rightLateral.jpg','rightPosterior.jpg','gaitVideo.mp4'])f;
insert into storage.objects(bucket_id,name) values('astor-intake-pilot','a5730000-0000-4000-8000-000000000001/a5732000-0000-4000-8000-000000000001/prescription.pdf');
update public.astor_intake_cases set status='submitted';
do $$ begin
 if (select count(*) from public.astor_intake_cases where status='submitted')<>2 then raise exception 'FAIL positive technical submission';end if;
 update storage.objects set name='bad' where bucket_id='astor-intake-pilot';if found then raise exception 'FAIL editing submitted file';end if;
end $$;
select set_config('request.jwt.claims','{"sub":"a5730000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5730000-0000-4000-8000-000000000002',true);
do $$ begin
 if exists(select 1 from public.astor_rx_requests) or exists(select 1 from storage.objects where bucket_id='astor-rx-pilot') then raise exception 'FAIL cross patient';end if;
 update public.astor_rx_requests set status='read';if found then raise exception 'FAIL cross write';end if;
end $$;
select set_config('request.jwt.claims','{"sub":"a5730000-0000-4000-8000-000000000004","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5730000-0000-4000-8000-000000000004',true);
do $$ begin if exists(select 1 from public.astor_rx_requests) or exists(select 1 from storage.objects where bucket_id='astor-rx-pilot') then raise exception 'FAIL unassigned reviewer';end if;end $$;
select set_config('request.jwt.claims','{"sub":"a5730000-0000-4000-8000-000000000003","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5730000-0000-4000-8000-000000000003',true);
do $$ begin
 if (select count(*) from public.astor_rx_requests where status='submitted')<>1 or (select count(*) from storage.objects where bucket_id='astor-rx-pilot')<>1 then raise exception 'FAIL reviewer access';end if;
 update public.astor_rx_requests set status='read' where version=2;
 if not found then raise exception 'FAIL reviewer decision';end if;
 update public.astor_intake_cases set status='eligible',review_explanation='SYNTHETIC positive test';
 if (select count(*) from public.astor_intake_cases where status='eligible')<>2 then raise exception 'FAIL reviewer technical approval';end if;
end $$;
select set_config('request.jwt.claims','{"sub":"a5730000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}',true);
select set_config('request.jwt.claim.sub','a5730000-0000-4000-8000-000000000001',true);
do $$ begin if exists(select 1 from public.astor_rx_requests) or exists(select 1 from storage.objects where bucket_id='astor-rx-pilot') then raise exception 'FAIL anonymous';end if;end $$;
reset role;
do $$ begin
 if (select count(*) from astor_intake_private.rx_events where request_id='a5731000-0000-4000-8000-000000000001')<>3 then raise exception 'FAIL audit';end if;
 if (select public from storage.buckets where id='astor-rx-pilot') is distinct from false then raise exception 'FAIL bucket';end if;
end $$;
select 'PASS: early order only; two full clinical modes; assigned reviewer; metadata RLS, immutability, audit and isolation; rollback' as result;
rollback;

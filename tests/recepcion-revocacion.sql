-- Synthetic transaction; test revocation after a patient has already submitted. Roll back.
begin;
insert into auth.users(id,email,aud,role) values
 ('a5790000-0000-4000-8000-000000000001','revoke-p@example.invalid','authenticated','authenticated'),
 ('a5790000-0000-4000-8000-000000000002','revoke-r@example.invalid','authenticated','authenticated');
insert into public.astor_intake_members(user_id,role,active,reviewer_id) values
 ('a5790000-0000-4000-8000-000000000002','reviewer',true,null),
 ('a5790000-0000-4000-8000-000000000001','patient',true,'a5790000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a5790000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5790000-0000-4000-8000-000000000001',true);
insert into public.astor_rx_requests(id,reviewer_id,site,extension,consent_version) values
 ('a5791000-0000-4000-8000-000000000001','a5790000-0000-4000-8000-000000000002','arica','pdf','synthetic-pilot-v1');
insert into storage.objects(bucket_id,name) values('astor-rx-pilot','a5790000-0000-4000-8000-000000000001/a5791000-0000-4000-8000-000000000001/orden.pdf');
update public.astor_rx_requests set status='submitted';
reset role;
update public.astor_intake_members set active=false where user_id='a5790000-0000-4000-8000-000000000001';
set local role authenticated;
-- Previously issued simulated JWT remains unchanged but membership revocation must take effect immediately.
do $$ begin
 if exists(select 1 from public.astor_rx_requests) or exists(select 1 from storage.objects where bucket_id='astor-rx-pilot') then raise exception 'FAIL revoked owner read';end if;
 update public.astor_rx_requests set status='read'; if found then raise exception 'FAIL revoked owner write';end if;
end $$;
reset role;
update public.astor_intake_members set active=false where user_id='a5790000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a5790000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}',true);
select set_config('request.jwt.claim.sub','a5790000-0000-4000-8000-000000000002',true);
do $$ begin
 if exists(select 1 from public.astor_rx_requests) or exists(select 1 from storage.objects where bucket_id='astor-rx-pilot') then raise exception 'FAIL revoked reviewer read';end if;
 update public.astor_rx_requests set status='read'; if found then raise exception 'FAIL revoked reviewer write';end if;
end $$;
reset role;
select 'PASS: membership revoked with prior session, owner and reviewer denied metadata and state writes' as result;
rollback;

import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
const root=fileURLToPath(new URL('../../',import.meta.url)); const db=new PGlite(); await db.waitReady;
await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
create table auth.users(id uuid primary key,email text,aud text,role text);
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),auth.jwt()->>'sub')::uuid$$;
grant usage on schema auth, storage to anon, authenticated; grant execute on function auth.uid(),auth.jwt() to anon,authenticated;
create table storage.buckets(id text primary key,name text,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid() primary key,bucket_id text references storage.buckets(id),name text not null,unique(bucket_id,name));
create function storage.foldername(s text) returns text[] language sql immutable as $$select (string_to_array(s,'/'))[1:cardinality(string_to_array(s,'/'))-1]$$;
create function storage.filename(s text) returns text language sql immutable as $$select (string_to_array(s,'/'))[cardinality(string_to_array(s,'/'))]$$;
alter table storage.objects enable row level security; grant select,insert,update,delete on storage.objects to authenticated; grant execute on function storage.foldername(text),storage.filename(text) to authenticated;
`);
for(const f of ['20261230_remote_intake_pilot.sql','20261230_intake_file_policy_fix.sql','20261230_early_prescription_pilot.sql']){await db.exec(readFileSync(root+'/supabase/migrations/'+f,'utf8')); console.log('MIGRATION PASS',f)}
for(const f of ['intake-security.sql','early-prescription-and-intake-positive.sql','recepcion-revocacion.sql']){try{const rows=await db.exec(readFileSync(root+'/tests/'+f,'utf8'));console.log('SQL SUITE PASS',f,rows.flatMap(x=>x.rows).filter(x=>x.result))}catch(e){console.error('SQL SUITE FAIL',f,e.message);process.exitCode=1;try{await db.exec('rollback')}catch{}}}
console.log('persisted counts',(await db.query('select (select count(*) from public.astor_intake_cases) as intake,(select count(*) from public.astor_rx_requests) as rx,(select count(*) from storage.objects) as objects')).rows);await db.close();

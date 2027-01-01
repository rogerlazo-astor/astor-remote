// Isolated PostgreSQL 17/PGlite, synthetic prices only. Never connects to a remote project.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const root=new URL('../../',import.meta.url),db=new PGlite();await db.waitReady;
const run=s=>db.exec(s), query=(s,p=[])=>db.query(s,p);let passed=0;
const U={admin:'a5800000-0000-4000-8000-000000000001',staff:'a5800000-0000-4000-8000-000000000002',patient:'a5800000-0000-4000-8000-000000000003'};
await run(`create role anon; create role authenticated;create schema auth;create table auth.users(id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
grant usage on schema auth to authenticated,anon;grant execute on function auth.uid(),auth.jwt() to authenticated,anon;
create table public.astor_profiles(user_id uuid primary key references auth.users,role text);alter table public.astor_profiles enable row level security;grant select on public.astor_profiles to authenticated;
create policy own_profile on public.astor_profiles for select to authenticated using(user_id=auth.uid());
create table public.astor_cases(id uuid);create table public.astor_case_files(id uuid);
create function public.astor_is_staff() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.astor_profiles p where p.user_id=auth.uid() and role in ('staff','admin'))$$;
revoke all on function public.astor_is_staff() from public,anon;grant execute on function public.astor_is_staff() to authenticated;
`);
for(const f of ['supabase/migrations/20261230_commercial_leads.sql','supabase/migrations/20261230_catalog_reference_and_routes.sql','supabase/migrations/20261230_prescription_reference_quote.sql','supabase/staging/astor_quote_pilot.sql']){await run(readFileSync(new URL(f,root),'utf8'));console.log('PASS migration',f)}
for(const [role,id] of Object.entries(U)){await query('insert into auth.users values($1)',[id]);await query('insert into public.astor_profiles values($1,$2)',[id,role])}
for(const [sku,site,variant,price] of [['TEST-PAR','arica','traditional_pair',12345],['TEST-LIFT','iquique','heel_lift_11_20',9876],['TEST-ONE','arica','traditional_single',6789]])await query(`insert into public.astor_catalog_reference(catalog_version,sku,name,item_group,site,variant,price_clp,reference_date,source_list,origin) values('TEST-LIST',$1,'FICTICIO','plantar_lab',$2,$3,$4,(now() at time zone 'America/Santiago')::date,'FICTICIO','fixture')`,[sku,site,variant,price]);
async function login(role,anonymous=false){await run('reset role');await query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:U[role],role:'authenticated',is_anonymous:anonymous})]);await run('set role authenticated')}
const c=(ok,title)=>{assert.ok(ok,title);passed++;console.log('PASS',title)};
async function reject(fn,title){await assert.rejects(fn);passed++;console.log('PASS',title)}
const now=new Date(),future=new Date(+now+86400000).toISOString(),past=new Date(+now-60000).toISOString();
const approve=(sku,price,unit,tax,valid=future)=>query('insert into public.astor_quote_price_approvals(catalog_version,sku,price_clp,unit,tax_treatment,valid_until) values(\'TEST-LIST\',$1,$2,$3,$4,$5)',[sku,price,unit,tax,valid]);
const rx={documentType:'prescription',readable:true,explicit:true,conflict:false,unmappedInstructions:false,site:'arica',kind:'traditional',side:'both',quantity:2};
const lift={...rx,site:'iquique',kind:'heel_lift_only',side:'right',quantity:1,heightRole:'prescribed_heel_lift',heightMm:15};
const pickup={mode:'pickup',originSite:'arica'};const shipping={mode:'shipping',originSite:'iquique',destinationCommune:'TEST',carrier:'FICTICIO',carrierQuoteRef:'DEMO-1',amountCLP:4500,confirmed:true,quotedAt:past,validUntil:future};
const quote=async(x,d)=> (await query('select public.astor_prescription_quote_draft($1::jsonb,$2::jsonb) as q',[JSON.stringify(x),JSON.stringify(d)])).rows[0].q;
await login('patient');await reject(()=>quote(rx,pickup),'Paciente no cotiza directamente');c((await query('select count(*) n from public.astor_quote_price_approvals')).rows[0].n===0,'Paciente no lee aprobaciones');await reject(()=>approve('TEST-PAR',12345,'pair','included'),'Paciente no aprueba');
await login('staff');await reject(()=>approve('TEST-PAR',12345,'pair','included'),'Staff no aprueba precio');let q=await quote(rx,pickup);c(q.status==='reference_only'&&!q.customerReady&&!q.paymentAuthorized&&!('totalCLP' in q),'Referencia sin aprobación no produce total');
await login('admin');await reject(()=>approve('TEST-PAR',12346,'pair','included'),'No inventa ajuste de precio');await reject(()=>approve('TEST-PAR',12345,'piece','included'),'Unidad par obligatoria');await reject(()=>approve('TEST-PAR',12345,'pair','unverified'),'Impuestos no verificados');await reject(()=>approve('TEST-ONE',6789,'piece','included'),'Otra variante fuera del piloto');await reject(()=>approve('TEST-PAR',12345,'pair','included',past),'Vigencia vencida');await approve('TEST-PAR',12345,'pair','included');await approve('TEST-LIFT',9876,'piece','exempt');await reject(()=>approve('TEST-PAR',12345,'pair','included'),'No duplica aprobación');await reject(()=>query("update public.astor_quote_price_approvals set price_clp=1"),'Aprobación inmutable');
await login('staff');q=await quote(rx,pickup);c(q.status==='quote_draft'&&q.unit==='pair'&&q.priceCLP===12345&&q.freightCLP===0&&q.totalCLP===12345&&q.taxTreatment==='included'&&q.technicalReviewRequired&&!q.paymentAuthorized,'Retiro par: precio una vez, sin inventar flete');
q=await quote(lift,shipping);c(q.status==='quote_draft'&&q.unit==='piece'&&q.priceCLP===9876&&q.freightCLP===4500&&q.totalCLP===14376&&q.shippingStaffConfirmed&&!q.paymentAuthorized,'Realce 15 mm: flete sintético separado y total');
for(const [title,d] of [['Flete sin confirmación',{...shipping,confirmed:false}],['Sin tarifa',{...shipping,amountCLP:undefined}],['Flete negativo',{...shipping,amountCLP:-1}],['Origen distinto',{...shipping,originSite:'arica'}],['Sin respaldo de cotización',{...shipping,carrierQuoteRef:''}],['Flete vencido',{...shipping,validUntil:past}],['Dirección no debe ir en RPC',{...shipping,address:'TEST ADDRESS'}],['Sin modo',{originSite:'iquique'}]]){q=await quote(lift,d);c(q.status==='review'&&!('totalCLP'in q),title)}
q=await quote({...rx,site:'national'},pickup);c(q.status==='review'&&!('totalCLP'in q),'Sin tarifa nacional aprobada');q=await quote({...rx,kind:'generic_insole'},pickup);c(q.status==='review','Receta ambigua no cotiza');q=await quote({...rx,patientName:'FICTICIO'},pickup);c(q.status==='review','Campo personal rechazado');
await login('staff',true);await reject(()=>quote(rx,pickup),'Sesión anónima no cotiza');await login('admin',true);await reject(()=>approve('TEST-PAR',12345,'pair','included'),'Admin anónimo no aprueba');
await run('reset role');console.log('QUOTE CASES',passed);await db.close();

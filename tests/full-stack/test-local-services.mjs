// Real GoTrue/Auth + Storage + PostgREST over a disposable local stack only.
// Refuse ANY endpoint beyond loopback. Never use hosted project/key, never print credentials.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash,randomUUID} from 'node:crypto';
import {exportCase} from './recovery-bundle.mjs';
import {exportFull} from './full-recovery-bundle.mjs';
import {createServer} from 'node:http';
import {existsSync,statSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{Client}=require('pg');
const root=new URL('../../',import.meta.url);
const cfg=Object.fromEntries(readFileSync(process.argv[2],'utf8').split(/\r?\n/).flatMap(line=>{
 const m=line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);if(!m)return [];
 let v=m[2].trim();if(v.startsWith('"')&&v.endsWith('"'))v=JSON.parse(v);
 return [[m[1],v]];
}));
const api=new URL(cfg.ASTOR_CI_URL||cfg.API_URL), dbUrl=new URL(cfg.ASTOR_CI_DB||cfg.DB_URL);
const anon=cfg.ASTOR_CI_ANON||cfg.ANON_KEY,service=cfg.ASTOR_CI_SERVICE||cfg.SERVICE_ROLE_KEY;
function local(u,protocols,port){return ['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&protocols.includes(u.protocol)&&u.port===port&&!u.search&&!u.hash;}
assert(local(api,['http:'],'54321')&&local(dbUrl,['postgres:','postgresql:'],'54322')&&dbUrl.pathname==='/postgres','Refuse nonlocal stack');
assert(anon&&service&&anon!==service&&anon.length>30&&service.length>30,'Local keys unavailable');
const jwtRole=key=>{try{return JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role}catch{return null}};
assert(jwtRole(anon)==='anon'&&jwtRole(service)==='service_role','Require LOCAL anon/service JWTs, never a production key');
let count=0;const check=(v,label)=>{assert.ok(v,label);count++;console.log('PASS',label);};
const db=new Client({connectionString:dbUrl.toString()});await db.connect();
const q=(s,p=[])=>db.query(s,p);
const pass=process.env.ASTOR_RECOVERY_TEST_PASSWORD||'Test-Only!'+randomUUID();
const roles=['reviewer','reviewer2','patient','patient2','cashier','cashier2','lab','qa','dispatch','admin'];
const users={},tokens={};
const apiOrigin=api.origin;
const frontOrigin='http://127.0.0.1:4173';
async function edge(token,body,origin=frontOrigin){
 return req('/functions/v1/astor-trusted-verify',{method:'POST',token,body,headers:{Origin:origin}});
}
async function verify(token,body){const r=await edge(token,body);if(!r.ok||!r.json?.verified)throw Error('Edge verification denied HTTP '+r.status);assert.ok([frontOrigin,'*'].includes(r.cors),'Gateway permite lectura al portal autorizado');return r.json;}
const verified=(role,o,e,phase)=>verify(tokens[role],{orderId:o.id,version:Number(o.version),evidenceId:e.id,phase});
async function rejects(p){try{await p;return false}catch{return true}}
async function req(path,{method='GET',token=null,key=anon,body,headers={}}={}){
 const u=new URL(path,apiOrigin);assert.equal(u.origin,apiOrigin);
 const opts={method,headers:{apikey:key,...token?{Authorization:'Bearer '+token}:{},...headers}};
 if(body!==undefined){if(Buffer.isBuffer(body))opts.body=body;else {opts.body=JSON.stringify(body);opts.headers['Content-Type']='application/json';}}
 const r=await fetch(u,opts);const bytes=Buffer.from(await r.arrayBuffer());let json=null;try{json=JSON.parse(bytes.toString('utf8'))}catch{}
 return {ok:r.ok,status:r.status,json,bytes,cors:r.headers.get('access-control-allow-origin')};
}
function need(r,label){if(!r.ok)throw Error(label+' HTTP '+r.status+' '+String(r.json?.message||r.json?.error||r.json?.msg||'').slice(0,150));return r.json;}
const rest=(role,path,method='GET',body)=>req('/rest/v1/'+path,{method,token:tokens[role],body,headers:{Prefer:'return=representation'}});
const rpc=(role,name,body)=>rest(role,'rpc/'+name,'POST',body);
const denied=(r)=>!r.ok;
const sameBytes=(a,b)=>createHash('sha256').update(a).digest('hex')===createHash('sha256').update(b).digest('hex');
try{
 const version=(await q('show server_version')).rows[0].server_version;check(version.startsWith('17.'),'PostgreSQL real v17 (no PGlite)');
 await q(readFileSync(new URL('tests/full-stack/bootstrap.sql',root),'utf8'));
 for(const f of ['supabase/migrations/20261230_remote_intake_pilot.sql','supabase/migrations/20261230_intake_file_policy_fix.sql','supabase/migrations/20261230_early_prescription_pilot.sql','supabase/migrations/20261230_commercial_leads.sql','supabase/migrations/20261230_catalog_reference_and_routes.sql','supabase/migrations/20261230_prescription_reference_quote.sql','supabase/staging/astor_quote_pilot.sql','supabase/staging/astor_order_pilot.sql','supabase/staging/astor_order_interface_pilot.sql','supabase/staging/astor_measure_evidence_pilot.sql','supabase/staging/astor_trusted_evidence_pilot.sql','supabase/staging/astor_admission_pilot.sql','supabase/staging/astor_verifier_limits_pilot.sql']){
  await q(readFileSync(new URL(f,root),'utf8'));console.log('MIGRATION LOCAL',f);
 }
 await q("notify pgrst, 'reload schema'");
 for(const role of roles){
  const email='astor-ci-'+role+'@example.com';
  const create=need(await req('/auth/v1/admin/users',{method:'POST',key:service,token:service,body:{email,password:pass,email_confirm:true}}),'crear usuario local '+role);
  users[role]=create.id;assert.match(users[role],/^[a-f0-9-]{36}$/i);
  const login=need(await req('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password:pass}}),'login local '+role);
  tokens[role]=login.access_token;
  const me=need(await req('/auth/v1/user',{token:tokens[role]}),'sesión local '+role);assert.equal(me.id,users[role]);
  await q('insert into public.astor_profiles values($1,$2)',[users[role],role.startsWith('patient')?'patient':role==='admin'?'admin':'staff']);
 }
 check(Object.keys(tokens).length===roles.length,'10 cuentas y sesiones GoTrue locales reales');
 for(const role of ['reviewer','reviewer2'])await q("insert into public.astor_intake_members(user_id,role,active) values($1,'reviewer',true)",[users[role]]);
 for(const [p,r] of [['patient','reviewer'],['patient2','reviewer2']])await q("insert into public.astor_intake_members(user_id,role,active,reviewer_id) values($1,'patient',true,$2)",[users[p],users[r]]);
 for(const role of roles.filter(r=>!r.startsWith('patient')))await q('insert into astor_order_private.operators(user_id,role,active) values($1,$2,true)',[users[role],role.replace(/2$/,'')]);
 const as=(role='admin')=>rpc(role,'astor_pilot_admission_status',{});
 const change=(role,version,action,target=null)=>rpc(role,'astor_pilot_admission_change',{p_version:version,p_action:action,p_target:target,p_reason:'TEST-'+action.toUpperCase()+'-CI'});
 const getGate=async()=>need(await as(),'estado control acceso');
 const adminChange=async(action,target=null)=>need(await change('admin',(await getGate()).version,action,target),'control '+action);
 const rxBody=(p='patient',r='reviewer')=>({owner_id:users[p],reviewer_id:users[r],site:'arica',extension:'png',consent_version:'synthetic-pilot-v1'});
 check((await getGate()).accepting===false,'Piloto arranca cerrado por defecto');
 check(denied(await rest('patient','astor_rx_requests','POST',rxBody())),'Cuenta con membresía pero sin apertura no crea solicitud');
 check(denied(await change('patient',1,'open'))&&denied(await change('reviewer',1,'open')),'Paciente y revisor no controlan admisiones');
 check(denied(await change('admin',1,'admit',users.lab)),'No se autoriza a operador como paciente');
 await adminChange('admit',users.patient);
 const gate=await getGate(),opens=await Promise.all([1,2].map(()=>change('admin',gate.version,'open')));
 check(opens.filter(x=>x.ok).length===1,'Dos aperturas simultáneas, una única versión');
 check(denied(await rest('patient2','astor_rx_requests','POST',rxBody('patient2','reviewer2'))),'Membresía activa y piloto abierto no bastan sin invitación');
 check(!('admissions' in need(await as('patient'),'estado paciente'))&&!('admissions' in need(await as('reviewer'),'estado profesional')),'Lista de invitaciones solo administrador');
 await adminChange('admit',users.patient2);
 check(need(await as('patient2'),'estado paciente invitado').canCreate,'Invitación explícita habilita nuevas solicitudes');
 check(denied(await rest('patient','astor_intake_cases','POST',{owner_id:users.patient,reviewer_id:users.reviewer,modality:'prescription'})),'Aunque receta esté abierta, ruta clínica antigua de solo lectura');
 await q(`insert into public.astor_catalog_reference(catalog_version,sku,name,item_group,site,variant,price_clp,reference_date,source_list,origin) values('TEST-LIST','TEST-PAR','PAR FICTICIO','plantar_lab','arica','traditional_pair',12345,(now() at time zone 'America/Santiago')::date,'FICTICIO','fixture')`);
 const future=new Date(Date.now()+86400000).toISOString(),day=(await q("select ((now() at time zone 'America/Santiago')::date)::text d")).rows[0].d;
 const approve={catalog_version:'TEST-LIST',sku:'TEST-PAR',price_clp:12345,unit:'pair',tax_treatment:'included',valid_until:future};
 check(denied(await rest('patient','astor_quote_price_approvals','POST',approve)),'No aprobación de precio por paciente con JWT real');
 need(await rest('admin','astor_quote_price_approvals','POST',approve),'precio de prueba');check(true,'Administrador aprueba precio sintético mediante PostgREST');
 // Real Storage upload and read: bytes are a valid minimal synthetic PNG, no diagnosis or patient media.
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAKAAAABaCAIAAACwpMoFAAADkklEQVR4nO3bP0vjYADH8bYWJS66iRbcFa1o7VCS9BJb8w4U4UYHJ1/BDU6nuPgCHCoOh0vBxUHREpTW5cBJ04KbdVKwTooBfW4Ihl5Mc/XOP9wvv8+UlCc+wa9PreQxKoSIEK7YZ98AvS8GBsfA4BgYXNxzHo1GP+U+6K14PjVzBYPzrmAH/3b6H/m++3IFg2NgcAwMjoHBMTA4BgbHwOAYGBwDg2NgcAwMjoHB+T9s8JX++u397iOEfv74/gGzcAWDY2BwDAyOgcExMLioZ3eOs+2DW3b+R77tuILBMTA4BgbHwOAYGBwDg2NgcHya9Acf88zn/XAFg2NgcAwMjoHB8WEDDj5sCCMGBsfA4BgYHAODY2BwDAyOgcExMDgGBsfA4BgYHAODe0Xg7e1tTdM0TYvH485BsVjs7u7Wnq2trUUikZOTE8MwdF2fnp6u1+u+VzlfcGNjI5VKZTKZVCq1ubnpvChJkq7r7qS9vb2eA4dlWaOjo09PT87p5OTk6enp330LwInf+b7o0dPT43vsGBsbq9frQohisTg7O9tq5O7urizLjUZDCNFoNGRZ3t/fd4YpimKapueqlxPNzc1tbW0JIXZ2dponCi3/oO0M8ggO3N/ff35+LoSwbfvo6KjVyFwud3x87J5WKpV8Pu8MK5VK2WzWc9XLiSzLGhkZeXx8lGX57Ows+J7DwLfd2/8OXl5eVlV1fn6+XC6rqtpqWLVaHR8fd08nJiYsy3KOp6amIpGIaZrBEw0NDSWTyYWFhcHBweHh4be4d0Tt/BR4NC8mSZK+PHNX5M3NTaFQSCaTS0tLvlcJIQYGBu7v793Tu7u7RCLhDjNNU1VVEbiChRC1Wi0Wi9VqteAbDgn/oO0M8gh4i766uqpUKu5xX19fq5H5fN4dKYQol8uGYTQP0zStVCoFBw54PYQ+IvD19XUikbi4uBBCVKvVdDrdauTe3p4sy7e3t+L5Q9bBwUHzsMPDQ0VRGLh9vu1e8Z8Nvmzb1jTNOc5kMisrK+vr6zMzM5IkdXR0FAqFVhcahnF5eanreldXl23bi4uLuVyueUA2m+3s7Hx4eHAnUhTFOZZleXV19R/vPCS4qxIHd1WGEQODY2BwDAyOgcExMDgGBsfA4BgYHAODY2BwDAyOgcExMDgGBsfA4BgYHAODY2BwDAyOgcH5b5t19ucRAK5gcN590QSGKxgcA4NjYHAMDO4X6sfr7v2yzOYAAAAASUVORK5CYII=','base64');
 const filePath=(patient,id)=>users[patient]+'/'+id+'/orden.png';
 const download=(role,path)=>req('/storage/v1/object/authenticated/astor-rx-pilot/'+path,{token:tokens[role]});
 async function receipt(patient,reviewer,otherPatient,otherReviewer){
  const row=need(await rest(patient,'astor_rx_requests','POST',{owner_id:users[patient],reviewer_id:users[reviewer],site:'arica',extension:'png',consent_version:'synthetic-pilot-v1'}),'borrador Rx')[0],id=row.id;
  const path=filePath(patient,id);
  const missing=await rest(patient,'astor_rx_requests?id=eq.'+id+'&version=eq.1','PATCH',{status:'submitted'});check(!missing.ok,'No envía antes de cargar bytes (PostgREST)');
  const foreignUpload=await req('/storage/v1/object/astor-rx-pilot/'+path,{token:tokens[otherPatient],method:'POST',body:png,headers:{'Content-Type':'image/png','x-upsert':'false'}});check(!foreignUpload.ok,'Paciente ajeno no sube archivo');
  need(await req('/storage/v1/object/astor-rx-pilot/'+path,{token:tokens[patient],method:'POST',body:png,headers:{'Content-Type':'image/png','x-upsert':'false'}}),'Storage local upload');
  const own=await download(patient,path);check(own.ok&&sameBytes(own.bytes,png),'Storage devolvió bytes exactos al propietario');
  check(!(await download(otherPatient,path)).ok,'Paciente ajeno no descarga bytes');
  const otherRows=need(await rest(otherPatient,'astor_rx_requests?id=eq.'+id),'RLS paciente ajeno');check(Array.isArray(otherRows)&&otherRows.length===0,'RLS no revela metadata a paciente ajeno');
  const pre=await download(reviewer,path);check(!pre.ok,'Revisor no puede leer borrador');
  const results=await Promise.all([1,2].map(()=>rest(patient,'astor_rx_requests?id=eq.'+id+'&version=eq.1','PATCH',{status:'submitted'})));
  check(results.filter(r=>r.ok&&Array.isArray(r.json)&&r.json.length===1).length===1,'Dos envíos simultáneos: una sola transición');
  const rev=await download(reviewer,path);check(rev.ok&&sameBytes(rev.bytes,png),'Revisor asignado leyó bytes reales');
  check(!(await download(otherReviewer,path)).ok,'Otro revisor no descarga archivo');
  check(!(await req('/storage/v1/object/astor-rx-pilot/'+path,{token:tokens[patient],method:'PUT',body:png,headers:{'Content-Type':'image/png','x-upsert':'true'}})).ok,'Archivo enviado inmutable');
  const accepted=need(await rest(reviewer,'astor_rx_requests?id=eq.'+id+'&version=eq.2','PATCH',{status:'read'}),'revisión Rx');check(accepted[0]?.status==='read'&&Number(accepted[0]?.version)===3,'Revisión de receta real por actor asignado');
  return {id,path,patient,reviewer};
 }
 const a=await receipt('patient','reviewer','patient2','reviewer2'),b=await receipt('patient2','reviewer2','patient','reviewer');
 const rx={documentType:'prescription',readable:true,explicit:true,conflict:false,unmappedInstructions:false,site:'arica',kind:'traditional',side:'both',quantity:2},delivery={mode:'pickup',originSite:'arica'};
 const createOrder=(rec,cashier,actor=rec.reviewer)=>rpc(actor,'astor_order_pilot_create',{p_rx_id:rec.id,p_rx:rx,p_delivery:delivery,p_cashier:users[cashier],p_lab:users.lab,p_qa:users.qa,p_dispatch:users.dispatch});
 check(denied(await createOrder(a,'cashier','reviewer2')),'Revisor ajeno no crea pedido');
 await adminChange('pause');
 check(denied(await createOrder(a,'cashier')),'Pausa impide crear pedido desde receta ya revisada');
 check((await download('reviewer',a.path)).ok,'Pausa preserva lectura de receta existente');
 check(denied(await rest('patient','astor_rx_requests','POST',rxBody())),'Pausa bloquea borrador nuevo con JWT anterior');
 await adminChange('open');
 let oa=need(await createOrder(a,'cashier'),'pedido A'),ob=need(await createOrder(b,'cashier2'),'pedido B');check(oa.quote.totalCLP===12345&&ob.quote.totalCLP===12345,'Pedidos reales API usan importe de cotización servidor');
 check(denied(await rpc('patient','astor_order_pilot_read',{p_id:oa.id})),'Paciente no lee pedido interno');
 check(denied(await rpc('reviewer2','astor_order_pilot_read',{p_id:oa.id})),'Otro revisor no lee pedido');
 const review={decision:'approved_synthetic',revision:1,left:{lengthCm:25,widthCm:9,source:'TEST-LEFT'},right:{lengthCm:25.2,widthCm:9.1,source:'TEST-RIGHT'}};
 const step=(role,o,action,p)=>rpc(role,'astor_order_pilot_transition',{p_id:o.id,p_version:o.version,p_action:action,p});
 const measure=require('../../measurement.rules.js'),pattern={left:readFileSync(new URL('tests/full-stack/fixtures/left.png',root)),right:readFileSync(new URL('tests/full-stack/fixtures/right.png',root))};
 const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
 const hashes={left:digest(pattern.left),right:digest(pattern.right)};
 const estimates=Object.fromEntries(['left','right'].map(side=>[side,measure.estimate({points:{calibration:[{x:20,y:20},{x:120,y:20}],length:[{x:50,y:200},{x:side==='left'?300:302,y:200}],width:[{x:200,y:155},{x:200,y:side==='left'?245:246}]},imageWidth:600,imageHeight:400,referenceCm:10,view:'dorsal',side,widthKind:'mtt',quality:{full:true,parallel:true,coplanar:true,known:true}})]));
 assert(estimates.left.ok&&estimates.right.ok);
 const mrpc=(role,name,p)=>rpc(role,'astor_measure_pilot_'+name,p),proofs=new Map();
 const medRead=(role,id)=>mrpc(role,'read',{p_id:id});
 const readMed=(role,path)=>req('/storage/v1/object/authenticated/astor-measure-pilot/'+path,{token:tokens[role]});
 const uploadMed=(role,path,bytes)=>req('/storage/v1/object/astor-measure-pilot/'+path,{method:'POST',token:tokens[role],body:bytes,headers:{'Content-Type':'image/png','x-upsert':'false'}});
 async function prepareEvidence(o,patient,reviewer,otherPatient){
  check(denied(await mrpc(otherPatient,'start',{p_id:o.id,p_version:o.version,p_left_ext:'png',p_right_ext:'png'})),'Otro paciente no crea evidencia de pedido');
  let evidence=need(await mrpc(patient,'start',{p_id:o.id,p_version:o.version,p_left_ext:'png',p_right_ext:'png'}),'borrador medición');
  const e=evidence.evidence;
  const submit={p_id:o.id,p_version:evidence.orderVersion,p_evidence:e.id,p_left_sha:hashes.left,p_right_sha:hashes.right,p_estimates:estimates};
  check(denied(await mrpc(patient,'submit',submit)),'No se envía evidencia sin bytes');
  for(const side of ['left','right']){const path=e[side+'Path'];check(!(await uploadMed(otherPatient,path,pattern[side])).ok,'Paciente ajeno no sube patrón');need(await uploadMed(patient,path,pattern[side]),'subir patrón');}
  evidence=need(await mrpc(patient,'submit',submit),'enviar ambos patrones');
  for(const side of ['left','right']){const b=await readMed(reviewer,e[side+'Path']);check(b.ok&&sameBytes(b.bytes,pattern[side]),'Revisor descarga original de lado '+side+' y hash');check(!(await readMed(otherPatient,e[side+'Path'])).ok,'Tercero no lee patrón');}
  const immutable=await req('/storage/v1/object/astor-measure-pilot/'+e.leftPath,{method:'PUT',token:tokens[patient],body:pattern.left,headers:{'Content-Type':'image/png','x-upsert':'true'}});
  check(!immutable.ok,'Original de medición enviado no se sobrescribe');
  proofs.set(o.id,evidence.evidence);return evidence;
 }
 async function accept(role,o,patient,otherPatient){
  check(denied(await step(role,o,'review',review)),'Ruta anterior de revisión no libera fixture sin evidencia');
  const v=await prepareEvidence(o,patient,role,otherPatient);
  const p={p_id:o.id,p_version:v.orderVersion,p_evidence:v.evidence.id,p_left_sha:hashes.left,p_right_sha:hashes.right,p_left:review.left,p_right:review.right};
  check(denied(await mrpc(role,'review',{...p,p_left_sha:hashes.right})),'Hash no coincide con original de lado');
  check(denied(await mrpc(role,'review',p)),'Revisión directa con hashes correctos pero sin servidor bloqueada');
  check(denied(await rpc(role,'astor_trusted_pilot_prepare',{p_id:o.id,p_version:v.orderVersion,p_evidence:v.evidence.id,p_actor:users[role],p_phase:'review'})),'RPC privilegiado inaccesible al revisor');
  check(denied(await rpc(role,'astor_verifier_pilot_reserve',{p_id:o.id,p_version:v.orderVersion,p_evidence:v.evidence.id,p_actor:users[role],p_phase:'review',p_session:users[role]})),'Reserva de cuota solo servidor');
  if(role==='reviewer'){
   const input={orderId:o.id,version:v.orderVersion,evidenceId:v.evidence.id,phase:'review'};
   const before=(await q('select count(*)::int n from astor_order_private.verifier_attempts')).rows[0].n;
   const foreign=await edge(tokens[role],input,'https://other.example');check(foreign.status===403&&foreign.json?.verified===false,'Edge deniega origen distinto aun si gateway publica CORS wildcard');
   check(denied(await edge(tokens[role],{...input,actor:users[role]})),'Edge rechaza actor enviado por cliente');
   const preflight=await fetch(apiOrigin+'/functions/v1/astor-trusted-verify',{method:'OPTIONS',headers:{Origin:frontOrigin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,apikey,content-type'}});
   const allowedCors=preflight.headers.get('access-control-allow-origin');
   console.log('EDGE local preflight HTTP',preflight.status,'CORS',allowedCors===frontOrigin?'exact':allowedCors==='*'?'gateway-wildcard':'none');
   check(preflight.ok&&[frontOrigin,'*'].includes(allowedCors),'Preflight permite portal; respuesta real debe limitar origen');
   const noUser=await edge(null,input);check(!noUser.ok,'Edge sin JWT de usuario rechaza petición');
   const t=need(await req('/auth/v1/token?grant_type=password',{method:'POST',body:{email:'astor-ci-reviewer@example.com',password:pass}}),'segunda sesión');
   const out=await req('/auth/v1/logout?scope=local',{method:'POST',token:t.access_token});
   check(out.ok&&denied(await edge(t.access_token,input)),'Sesión terminada no obtiene cotejo en Edge');
   check((await q('select count(*)::int n from astor_order_private.verifier_attempts')).rows[0].n===before,'Rechazos no reservaron cuota');
   const sid=JSON.parse(Buffer.from(tokens[role].split('.')[1],'base64url')).session_id;
   await q("insert into astor_order_private.verifier_attempts(actor_id,session_id,order_id,evidence_id,order_version,phase) select $1,$2,$3,$4,$5,'review' from generate_series(1,10)",[users[role],sid,o.id,v.evidence.id,v.orderVersion]);
   check((await edge(tokens[role],input)).status===429,'Cuota persistente rechaza 11º intento dentro de cinco minutos');
   await q('delete from astor_order_private.verifier_attempts where actor_id=$1',[users[role]]);
  }
  const orderVersion={...o,version:v.orderVersion};
  check(await rejects(verified(patient,orderVersion,v.evidence,'review')),'Paciente no solicita cotejo privilegiado');
  check(await rejects(verified(role,{...orderVersion,version:1},v.evidence,'review')),'Cotejo con versión obsoleta denegado');
  check((await verified(role,orderVersion,v.evidence,'review')).verified===true,'Edge real descarga y comprueba los dos SHA originales con JWT profesional');
  check((await q('select count(*)::int n from astor_order_private.verifier_attempts where actor_id=$1 and order_id=$2 and consumed',[users[role],o.id])).rows[0].n===1,'Reserva de cotejo consumida exactamente una vez');
  const attempts=await Promise.all([1,2].map(()=>mrpc(role,'review',p)));
  check(attempts.filter(x=>x.ok).length===1,'Dos sesiones HTTP: única revisión vinculada');
  o=attempts.find(x=>x.ok).json;check(o.technical.evidenceId===v.evidence.id,'Revisión exacta vinculada al pedido');
  return need(await step(role,o,'accept',{acceptanceRef:'TEST-ACCEPT',totalCLP:o.quote.totalCLP}),'aceptación');
 }
 oa=await accept('reviewer',oa,'patient','patient2');
 ob=await accept('reviewer2',ob,'patient2','patient');
 const pay=(o,ref='TEST-SAME')=>({method:'synthetic_transfer',verifiedAgainst:'bank_fixture',accountRef:'TEST-ACCOUNT',transactionRef:ref,amountCLP:o.quote.totalCLP,receivedDate:day});
 check(denied(await step('cashier',oa,'pay',{...pay(oa),amountCLP:1})),'PostgREST no acepta abono parcial');
 const payAttempts=await Promise.all([step('cashier',oa,'pay',pay(oa)),step('cashier2',ob,'pay',pay(ob))]);
 check(payAttempts.filter(x=>x.ok).length===1,'Dos cajeros/sesiones: misma operación bancaria solo una vez');
 if(payAttempts[0].ok){oa=payAttempts[0].json;ob=need(await step('cashier2',ob,'pay',pay(ob,'TEST-SECOND')),'segundo pago distinto');}else{ob=payAttempts[1].json;oa=need(await step('cashier',oa,'pay',pay(oa,'TEST-SECOND')),'segundo pago distinto');}
 await adminChange('pause');
 await adminChange('withdraw',users.patient2);
 check((await rpc('cashier2','astor_order_pilot_read',{p_id:ob.id})).ok,'Retirar invitación no cancela pedido existente ni altera acceso asignado');
 check(denied(await rest('patient2','astor_rx_requests','POST',rxBody('patient2','reviewer2'))),'Admisión retirada no crea nuevas solicitudes');
 const cashierView=need(await rpc('cashier','astor_order_pilot_read',{p_id:oa.id}),'caja scoped');check(!('technical' in cashierView),'Caja no recibe medidas en API real');
 const labView=need(await rpc('lab','astor_order_pilot_read',{p_id:oa.id}),'lab scoped');check(!('payment' in labView),'Laboratorio no recibe pago completo en API real');
 check(denied(await step('lab',oa,'release',{receiptRef:'TEST-REC'})),'Liberación anterior sin cotejo de evidencia bloqueada');
 const releasePayload=async o=>{const v=need(await medRead('lab',o.id),'lab evidencia');for(const side of ['left','right']){const b=await readMed('lab',v.evidence[side+'Path']);assert(b.ok&&sameBytes(b.bytes,pattern[side]));}return {p_id:o.id,p_version:o.version,p_evidence:v.evidence.id,p_left_sha:hashes.left,p_right_sha:hashes.right,p_receipt:'TEST-REC'}};
 const payload=await releasePayload(oa);
 check(denied(await mrpc('lab','release',payload)),'Liberación directa con hashes correctos pero sin servidor bloqueada');
 check(await rejects(verified('reviewer',oa,proofs.get(oa.id),'release')),'Revisor no suplanta al laboratorio');
 check((await verified('lab',oa,proofs.get(oa.id),'release')).verified===true,'Servidor coteja bytes con JWT laboratorio antes de liberar');
 const releaseAttempts=await Promise.all([1,2].map(()=>mrpc('lab','release',payload)));
 check(releaseAttempts.filter(x=>x.ok).length===1,'Liberación concurrente única');oa=releaseAttempts.find(x=>x.ok).json;
 oa=need(await step('lab',oa,'manufacture',{batchRef:'TEST-BATCH'}),'lote');
 oa=need(await step('qa',oa,'qa',{qaRef:'TEST-QA',identity:true,dimensions:true,finish:true,packaging:true,result:'pass'}),'QA');
 oa=need(await rpc('dispatch','astor_order_pilot_read',{p_id:oa.id}),'dispatch scoped');check(!('technical' in oa)&&!('accountRef' in oa.payment),'Despacho no recibe medidas/cuenta bancaria');
 const doc={patientRef:oa.patient_id,rxRef:oa.rx_id,orderRef:oa.id,issuerRef:'TEST-ISSUER',documentRef:'TEST-DTE',provider:'TEST-BSALE',documentType:'TEST-BOLETA-AFECTA',issuedDate:day,externalTotalCLP:oa.quote.totalCLP,certificateRef:'TEST-CERT',transactionRef:oa.payment.transactionRef,sku:oa.quote.sku,unit:oa.quote.unit,quantity:1,priceCLP:oa.quote.priceCLP,freightCLP:oa.quote.freightCLP,totalCLP:oa.quote.totalCLP};
 check(denied(await step('dispatch',oa,'docs',{...doc,externalTotalCLP:1})),'Documento externo con monto distinto bloqueado en API real');
 check(denied(await step('dispatch',oa,'docs',{...doc,issuerRef:'TEST-SECOND-ISSUER'})),'No se cambia el emisor único de prueba entre sedes');
 oa=need(await step('dispatch',oa,'docs',doc),'documentos TEST');
 if(process.env.ASTOR_RECOVERY_EXPORT_DIR)await exportCase({db,orderId:oa.id,users,req,service,dir:process.env.ASTOR_RECOVERY_EXPORT_DIR});
 oa=need(await step('dispatch',oa,'handover',{pickupRef:'TEST-RETIRE',date:day}),'retiro');
 oa=need(await step('dispatch',oa,'receive',{receiptRef:'TEST-RECEIVED',date:day}),'entrega');
 check(oa.status==='delivered'&&oa.documents.mode==='synthetic_not_dte','Recorrido real API completo sin operación externa');
 // Simulate a missing original through authorized service API in isolated test only.
 const e2=proofs.get(ob.id);
 check((await verified('lab',ob,e2,'release')).verified===true,'Segundo pedido cotejado antes de simular pérdida');
 const gone=await req('/storage/v1/object/astor-measure-pilot/'+e2.rightPath,{method:'DELETE',key:service,token:service});
 check(gone.ok&&!(await readMed('lab',e2.rightPath)).ok,'Original faltante no se descarga');
 check(denied(await mrpc('lab','release',{p_id:ob.id,p_version:ob.version,p_evidence:e2.id,p_left_sha:hashes.left,p_right_sha:hashes.right,p_receipt:'TEST-REC'})),'Falta original: servidor impide liberación');
 need(await req('/storage/v1/object/astor-measure-pilot/'+e2.rightPath,{method:'POST',key:service,token:service,body:pattern.right,headers:{'Content-Type':'image/png','x-upsert':'false'}}),'restaurar bytes sintéticos');
 check((await readMed('lab',e2.rightPath)).ok,'Original sintético recuperado en Storage (no restauración total de base)');
 const releaseB={p_id:ob.id,p_version:ob.version,p_evidence:e2.id,p_left_sha:hashes.left,p_right_sha:hashes.right,p_receipt:'TEST-REC'};
 check(denied(await mrpc('lab','release',releaseB)),'Recrear objeto con iguales bytes invalida el cotejo anterior');
 need(await req('/storage/v1/object/astor-measure-pilot/'+e2.rightPath,{method:'PUT',key:service,token:service,body:pattern.left,headers:{'Content-Type':'image/png','x-upsert':'true'}}),'simular mutación privilegiada');
 check(await rejects(verified('lab',ob,e2,'release')),'Objeto presente con bytes diferentes no obtiene cotejo');
 check(denied(await mrpc('lab','release',releaseB)),'Hash declarado correcto no libera bytes alterados');
 need(await req('/storage/v1/object/astor-measure-pilot/'+e2.rightPath,{method:'PUT',key:service,token:service,body:pattern.right,headers:{'Content-Type':'image/png','x-upsert':'true'}}),'restaurar patrón exacto');
 check((await verified('lab',ob,e2,'release')).verified===true,'Cotejo nuevo obtiene hashes correctos tras reparación');
 // Revoke memberships WITHOUT replacing previously issued JWTs.
 await q("update public.astor_intake_members set active=false where user_id=$1",[users.patient2]);
 check(!(await download('patient2',b.path)).ok,'Revocación de paciente impide bytes usando JWT antiguo');
 check(denied(await rpc('reviewer2','astor_order_pilot_read',{p_id:ob.id})),'Revocación clínica impide leer pedido con JWT antiguo');
 check(!(await readMed('patient2',e2.leftPath)).ok,'Revocación del paciente impide lectura de medición');
 await q("update public.astor_intake_members set active=true where user_id=$1",[users.patient2]);
 await q("update astor_order_private.operators set active=false where user_id=$1 and role='lab'",[users.lab]);
 check(denied(await mrpc('lab','release',{p_id:ob.id,p_version:ob.version,p_evidence:e2.id,p_left_sha:hashes.left,p_right_sha:hashes.right,p_receipt:'TEST-REC'})),'Operador revocado no libera con JWT antiguo');
 await q("update astor_order_private.operators set active=true where user_id=$1 and role='lab'",[users.lab]);
  const changed=need(await mrpc('patient2','start',{p_id:ob.id,p_version:ob.version,p_left_ext:'png',p_right_ext:'png'}),'solicitud nueva toma tras abono');
 check(changed.orderStatus==='held','Cambio posterior al abono bloquea pedido con pago intacto');
 check(denied(await mrpc('lab','release',{p_id:ob.id,p_version:changed.orderVersion,p_evidence:e2.id,p_left_sha:hashes.left,p_right_sha:hashes.right,p_receipt:'TEST-REC'})),'No liberar revisión antigua después de corrección');
 await q("update public.astor_intake_members set active=false where user_id=$1",[users.patient2]);

 const audit=(await q('select count(*)::int events,(select sum(version)::int from astor_order_private.orders) versions from astor_order_private.events')).rows[0];
 check(audit.events===audit.versions,'Evento único por versión, sin mutaciones de intentos rechazados');
 check((await q("select count(*)::int n from storage.objects where bucket_id='astor-rx-pilot'")).rows[0].n===2,'Dos archivos exactos en bucket privado local');
 check((await q("select count(*)::int n from astor_order_private.orders where payment_key is not null")).rows[0].n===2,'Dos referencias distintas, sin doble imputación');
 // Exercise the ACTUAL patient/reviewer recepcion.html UI with the same real
 // local API. Inject an ephemeral loopback-only config; never edit repo credentials.
 const {chromium}=require('playwright'),siteRoot=fileURLToPath(root),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.svg':'image/svg+xml'};
 const web=createServer(async (request,response)=>{
  const pathname=new URL(request.url,'http://127.0.0.1').pathname;
  if(pathname==='/recepcion.config.js'){
   response.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});
   response.end('window.ASTOR_RX_PILOT_CONFIG=Object.freeze('+JSON.stringify({enabled:true,mode:'synthetic-local-ci',allowedOrigin:'http://127.0.0.1:'+web.address().port,supabaseUrl:'http://127.0.0.1:54321',publishableKey:anon,allowOCR:false,allowTrustedEvidence:true})+');');return;
  }
  const file=resolve(siteRoot,'.'+pathname);if(!file.startsWith(siteRoot)||!existsSync(file)||!statSync(file).isFile()){response.writeHead(404);response.end();return;}
  response.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
  if(['/recepcion.html','/pedido-equipo.html','/medicion-piloto.html'].includes(pathname))response.end(readFileSync(file,'utf8').replace('connect-src https://*.supabase.co;','connect-src \'self\' http://127.0.0.1:54321;'));
  else response.end(readFileSync(file));
 });
 await new Promise(r=>web.listen(4173,'127.0.0.1',r));const webOrigin='http://127.0.0.1:'+web.address().port;
 const browser=await chromium.launch({...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{},args:['--no-sandbox','--disable-gpu','--no-proxy-server'],timeout:15000});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});const bad=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===webOrigin||u.origin==='http://127.0.0.1:54321'||u.protocol==='blob:'||u.protocol==='data:'){if(u.pathname.startsWith('/functions/')&&u.pathname!=='/functions/v1/astor-trusted-verify'){bad.push('OCR');return route.abort();}return route.continue();}bad.push('external');return route.abort();});
  await page.goto(webOrigin+'/recepcion.html');
  const loginUI=async role=>{await page.locator('[name=email]').fill('astor-ci-'+role+'@example.com');await page.locator('[name=password]').fill(pass);await page.locator('#signin button').click();await page.waitForFunction(()=>document.querySelector('#status').textContent==='Acceso autorizado.');};
  await loginUI('patient');
 check(await page.locator('#uploadForm').isHidden()&&await page.locator('#myRows .row').count()>=1,'Paciente ve solicitudes existentes con admisión pausada');
 await page.locator('#logout').click();await page.goto(webOrigin+'/pedido-equipo.html');await loginUI('admin');
 check(await page.locator('#admissionAdmin').isVisible()&&(await page.locator('#admissionState').textContent()).includes('Pausada'),'Administrador ve panel y estado de pausa');
 await page.locator('#admissionAction').selectOption('open');await page.locator('#admissionConfirm').check();await page.locator('#admissionForm button').click();await page.waitForFunction(()=>document.querySelector('#admissionState').textContent.includes('Abierta'));
 check((await getGate()).accepting,'Administrador abre desde interfaz con persistencia');
 await page.locator('#logout').click();await page.goto(webOrigin+'/recepcion.html');await loginUI('patient');await page.locator('#site').selectOption('arica');await page.locator('#file').setInputFiles({name:'synthetic-test.png',mimeType:'image/png',buffer:png});await page.locator('#consent').check();await page.locator('#send').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Orden enviada.'));
  check(await page.locator('#myRows').getByText('Recibida · pendiente de revisión').isVisible(),'Interfaz paciente: sesión local real, subida real y envío');
  await page.locator('#logout').click();await page.locator('#signin').waitFor();
  await loginUI('reviewer');const row=page.locator('#reviewRows .row').filter({hasText:'Recibida · pendiente de revisión'});assert.equal(await row.count(),1);
  await row.getByRole('button',{name:'Abrir documento'}).click();await page.waitForFunction(()=>document.querySelector('#status').textContent==='Documento disponible para revisión.');
  assert(await page.locator('#reviewImage').evaluate(im=>im.naturalWidth===160&&im.naturalHeight===90));assert(!(await page.locator('#ocrPanel').isVisible()));
  await page.locator('#reviewConfirm').check();await page.locator('#read').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Revisión registrada.'));
  check(await page.locator('#reviewRows').getByText('Orden leída · cotización pendiente').count()===2,'Interfaz profesional: imagen mostrada y revisión por Auth/Storage/REST reales');
  await page.locator('#logout').click();assert.equal(await page.locator('#reviewRows .row').count(),0);check(true,'Interfaz cierra sesión y limpia estado/documento');
  // Restore ONLY the synthetic lab actor for the separate staff UI scenario.
  await q("update astor_order_private.operators set active=true where user_id=$1 and role='lab'",[users.lab]);
  await page.goto(webOrigin+'/pedido-equipo.html');
  await loginUI('reviewer');
  const candidate=await page.locator('#rx option:not([value=""])').all();assert.equal(candidate.length,1);
  const rxId=await candidate[0].getAttribute('value');
  await page.locator('#rx').selectOption(rxId);
  for(const role of ['cashier','lab','qa','dispatch'])await page.locator('#'+role).selectOption(users[role]);
  await page.locator('#rxConfirmed').check();await page.locator('#create button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#orderTitle').textContent.includes('Cotizado'));
  const orderId=(await q('select id from astor_order_private.orders where rx_id=$1',[rxId])).rows[0].id;const prefix=orderId.slice(0,8);
  const nextUI=async(expected,checks=[])=>{
   for(const k of [...checks,'confirmed'])await page.locator('#actionPanel input[name="'+k+'"]').check();
   await page.locator('#actionPanel form button[type=submit]').click();await page.waitForFunction(t=>document.querySelector('#orderTitle').textContent.includes(t),expected);
  };
  // Actual patient order-measurement page on the same local Auth/Storage/PostgREST.
  await page.locator('#logout').click();await page.goto(webOrigin+'/medicion-piloto.html');await loginUI('patient');
  await page.locator('#order').selectOption(orderId);await page.locator('#capturePanel').waitFor();
  for(const side of ['left','right']){
   await page.locator('#'+side+'Gallery').setInputFiles({name:side+'.png',mimeType:'image/png',buffer:pattern[side]});
   await page.waitForFunction(s=>document.querySelector('#'+s+'Result').textContent.startsWith('Marca'),side);
   await page.locator('#'+side+'Ref').fill('10');await page.locator('#'+side+'Quality').check();
   const canvas=page.locator('#'+side+'Canvas');
   for(const [x,y] of [[20,20],[120,20],[50,200],[side==='left'?300:302,200],[200,155],[200,side==='left'?245:246]]){
    await canvas.scrollIntoViewIfNeeded();const pos=await canvas.evaluate((c,p)=>{const r=c.getBoundingClientRect();return {x:p[0]*r.width/c.width,y:p[1]*r.height/c.height}},[x,y]);await canvas.click({position:pos});
   }
   await page.waitForFunction(s=>document.querySelector('#'+s+'Result').textContent.includes('Estimación orientativa'),side);
  }
  await page.locator('#confirm').check();await page.locator('#send').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Evidencia enviada'));
  const stored=(await q('select e.order_id,e.state,e.left_sha,e.right_sha from astor_order_private.measure_evidence e join astor_order_private.orders o on o.measure_evidence_id=e.id where o.id=$1',[orderId])).rows[0];
  check(stored.order_id===orderId&&stored.state==='submitted'&&stored.left_sha===hashes.left&&stored.right_sha===hashes.right,'Paciente vincula fotos y marcas del patrón al MISMO pedido desde UI');
  await page.locator('#logout').click();await page.goto(webOrigin+'/pedido-equipo.html');await loginUI('reviewer');await page.locator('#orders .queue-order').filter({hasText:'Pedido '+prefix}).getByRole('button',{name:'Abrir'}).click();
  await page.locator('#actionPanel .measure-proof-grid img').first().waitFor();
  for(const [k,val] of [['leftL','25'],['leftW','9'],['rightL','25.2'],['rightW','9.1'],['leftSource','TEST-REGLE-LEFT'],['rightSource','TEST-REGLE-RIGHT']]){assert.equal(await page.locator('#actionPanel input[name="'+k+'"]').inputValue(),'');await page.locator('#actionPanel input[name="'+k+'"]').fill(val);}
  await nextUI('Revisado (ficticio)');await nextUI('Aceptado');

  const switchUI=async role=>{await page.locator('#logout').click();await loginUI(role);const item=page.locator('#orders .queue-order').filter({hasText:'Pedido '+prefix});assert.equal(await item.count(),1,role+' vista asignada');await item.getByRole('button',{name:'Abrir'}).click();await page.locator('#detail').waitFor({state:'visible'});};
  await switchUI('cashier');await nextUI('Pago conciliado',['bank']);
  await page.locator('#logout').click();await loginUI('admin');await page.locator('#admissionAction').selectOption('pause');await page.locator('#admissionConfirm').check();await page.locator('#admissionForm button').click();await page.waitForFunction(()=>document.querySelector('#admissionState').textContent.includes('Pausada'));
  check(!(await getGate()).accepting,'Administrador pausa desde interfaz con pedido ya abonado');
  await switchUI('lab');await nextUI('Liberado');await nextUI('Fabricación de prueba');
  await switchUI('qa');await nextUI('QA conforme',['identity','dimensions','finish','packaging']);
  await switchUI('dispatch');await page.locator('#actionPanel select[name=provider]').selectOption('TEST-SII');await page.locator('#actionPanel select[name=documentType]').selectOption('TEST-FACTURA-AFECTA');await page.locator('#actionPanel input[name=documentRef]').fill('TEST-DTE-UI');await page.locator('#actionPanel input[name=issuedDate]').fill(day);await page.locator('#actionPanel input[name=externalTotalCLP]').fill(String(12345));await nextUI('Documentos preparados',['documentChecked']);await nextUI('Retirado');await nextUI('Entrega confirmada');
  const actual=(await q('select status,version,documents from astor_order_private.orders where id=$1',[orderId])).rows[0];check(actual.status==='delivered'&&Number(actual.version)===12&&actual.documents.mode==='synthetic_not_dte'&&actual.documents.provider==='TEST-SII'&&actual.documents.documentType==='TEST-FACTURA-AFECTA'&&actual.documents.externalTotalCLP===12345,'Interfaz de equipo: cinco roles y recorrido completo a entrega, respaldado en Postgres');
  const proofRows=(await q('select trusted_review,trusted_release from astor_order_private.measure_evidence where order_id=$1',[orderId])).rows[0];check(proofRows.trusted_review.phase==='review'&&proofRows.trusted_release.phase==='release'&&proofRows.trusted_review.actor===users.reviewer&&proofRows.trusted_release.actor===users.lab,'Interfaz obtiene dos cotejos confiables registrados por servidor');
  const tech=(await q('select technical from astor_order_private.orders where id=$1',[orderId])).rows[0].technical;check(tech.leftSha===hashes.left&&tech.rightSha===hashes.right&&tech.left.source==='TEST-REGLE-LEFT'&&tech.evidenceRevision===1,'Entrega conserva evidencia y medición independiente de cada lado');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));check(true,'Portal de pedidos se adapta a pantalla móvil');
  await page.locator('#logout').click();await page.locator('[name=email]').fill('astor-ci-patient@example.com');await page.locator('[name=password]').fill(pass);await page.locator('#signin button').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Operación bloqueada'));assert(!(await page.locator('#portal').isVisible()));check(true,'Paciente real autenticado no puede entrar al panel de pedidos');
  assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);check(true,'Navegador no llamó a producción, OCR ni a servicios externos');
 }finally{await browser.close();web.close();}
 check((await q("select count(*)::int n from storage.objects where bucket_id='astor-rx-pilot'")).rows[0].n===3,'Recepción UI agregó exclusivamente el tercer archivo sintético local');
 // Competing HTTP operations: the gate row serializes new inserts with a pause.
 await adminChange('open');const gv=(await getGate()).version;
 const raced=await Promise.all([rest('patient','astor_rx_requests','POST',rxBody()),change('admin',gv,'pause')]);
 check(raced[1].ok&&!(await getGate()).accepting,'Pausa concurrente queda registrada');
 check(denied(await rest('patient','astor_rx_requests','POST',rxBody())),'Tras confirmar pausa no se admite otro borrador');
 if(raced[0].ok)check((await rest('patient','astor_rx_requests?id=eq.'+raced[0].json[0].id)).json.length===1,'Caso admitido antes de pausa se conserva');
 else check(true,'Caso que llegó tras pausa fue rechazado');
 const ctrlAudit=(await q('select version,(select count(*)::int from astor_order_private.pilot_admission_events) as events from astor_order_private.pilot_admission_control')).rows[0];
 check(Number(ctrlAudit.version)===ctrlAudit.events+1,'Un evento por cambio de control confirmado; fallos no mutan');
 if(process.env.ASTOR_FULL_RECOVERY_ARCHIVE){
  // Simulate an already-existing historical draft with a server-only synthetic fixture.
  // Ordinary authenticated users cannot create/update it, nor add files.
  await q('begin');let legacy;
  try{await q("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:users.patient,role:'authenticated',is_anonymous:false})]);
   legacy=(await q("insert into public.astor_intake_cases(owner_id,reviewer_id,modality,details) values($1,$2,'prescription',$3::jsonb) returning id",[users.patient,users.reviewer,JSON.stringify({fixture:'TEST-LEGACY'})])).rows[0];
   await q('commit');
  }catch(e){await q('rollback');throw e;}
  const historicalPath=users.patient+'/'+legacy.id+'/prescription.png';
  need(await req('/storage/v1/object/astor-intake-pilot/'+historicalPath,{method:'POST',key:service,token:service,body:png,headers:{'Content-Type':'image/png','x-upsert':'false'}}),'legacy synthetic file');
  check(denied(await rest('patient','astor_intake_cases?id=eq.'+legacy.id,'PATCH',{details:{fixture:'TEST-TAMPER'}})),'No editar el borrador histórico por la API');
  check(!(await req('/storage/v1/object/astor-intake-pilot/'+historicalPath,{method:'PUT',token:tokens.patient,body:png,headers:{'Content-Type':'image/png','x-upsert':'true'}})).ok,'No alterar archivo histórico aun siendo propietario');
  check(!(await req('/storage/v1/object/astor-intake-pilot/'+users.patient+'/'+legacy.id+'/studyReport.png',{method:'POST',token:tokens.patient,body:png,headers:{'Content-Type':'image/png','x-upsert':'false'}})).ok,'No crear archivo histórico por ruta alternativa');
  check((await req('/storage/v1/object/authenticated/astor-intake-pilot/'+historicalPath,{token:tokens.patient})).ok,'Dueño autorizado conserva lectura del original histórico');
  need(await rest('reviewer','astor_remote_leads','POST',{created_by:users.reviewer,contact_name:'TEST-LEAD',phone:'000000000',city:'TEST-CITY',source:'Otro'}),'synthetic lead');
  await exportFull({db,users,req,service,archive:process.env.ASTOR_FULL_RECOVERY_ARCHIVE,keyPath:process.env.ASTOR_FULL_RECOVERY_KEY});
 }
 console.log('FULL STACK LOCAL PASS',count,'checks; Auth/Storage/PostgREST real, PostgreSQL, concurrencia; no producción.');
}finally{await db.end();}

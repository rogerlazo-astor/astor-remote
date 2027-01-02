// New disposable local stack; authenticated encryption checked before DB initialization.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {loadFull,restoreFullRows,storageInventory} from './full-recovery-bundle.mjs';
import {migrationFiles,hash} from './recovery-bundle.mjs';
const require=createRequire(import.meta.url),{Client}=require('pg'),root=new URL('../../',import.meta.url);
assert.equal(process.env.ASTOR_LOCAL_TEST_ACK,'isolated-synthetic');
const cfg=Object.fromEntries(readFileSync(process.argv[2],'utf8').split(/\r?\n/).flatMap(line=>{const m=line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);if(!m)return[];let v=m[2].trim();if(v.startsWith('"')&&v.endsWith('"'))v=JSON.parse(v);return [[m[1],v]]}));
const api=new URL(cfg.ASTOR_CI_URL||cfg.API_URL),dbUrl=new URL(cfg.ASTOR_CI_DB||cfg.DB_URL);
const anon=cfg.ASTOR_CI_ANON||cfg.ANON_KEY,service=cfg.ASTOR_CI_SERVICE||cfg.SERVICE_ROLE_KEY;
const local=(u,protocols,port)=>['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&protocols.includes(u.protocol)&&u.port===port&&!u.search&&!u.hash;
assert(local(api,['http:'],'54321')&&local(dbUrl,['postgres:','postgresql:'],'54322')&&dbUrl.pathname==='/postgres','Refuse nonlocal stack');
const role=k=>{try{return JSON.parse(Buffer.from(k.split('.')[1],'base64url')).role}catch{return null}};
assert(role(anon)==='anon'&&role(service)==='service_role'&&anon!==service);
const password=process.env.ASTOR_RECOVERY_TEST_PASSWORD;assert(password?.startsWith('Test-Only!'),'Synthetic password required');
const p=loadFull(process.argv[3],process.argv[4]),g=p.groups,users=p.users;
const db=new Client({connectionString:dbUrl.toString()});await db.connect();const q=(s,v=[])=>db.query(s,v),tokens={};let count=0;
const check=(v,label)=>{assert(v,label);count++;console.log('FULL RECOVERY PASS',label)};
async function req(path,{method='GET',key=anon,token,body,headers={}}={}){
 const u=new URL(path,api.origin);assert.equal(u.origin,api.origin);const opts={method,headers:{apikey:key,...token?{Authorization:'Bearer '+token}:{},...headers}};
 if(body!==undefined){if(Buffer.isBuffer(body))opts.body=body;else {opts.body=JSON.stringify(body);opts.headers['Content-Type']='application/json';}}
 const r=await fetch(u,opts);const bytes=Buffer.from(await r.arrayBuffer());let json=null;try{json=JSON.parse(bytes.toString('utf8'))}catch{}
 return {ok:r.ok,status:r.status,json,bytes};
}
function need(r,label){assert(r.ok,label+' HTTP '+r.status);return r.json;}
const rpc=(actor,n,body={})=>req('/rest/v1/rpc/'+n,{method:'POST',token:tokens[actor],body});
const rest=(actor,path,method='GET',body)=>req('/rest/v1/'+path,{method,token:tokens[actor],body,headers:{Prefer:'return=representation'}});
const get=(actor,obj)=>req('/storage/v1/object/authenticated/'+obj.bucket+'/'+obj.path,{token:tokens[actor]});
const upload=async o=>need(await req('/storage/v1/object/'+o.bucket+'/'+o.path,{method:'POST',key:service,token:service,body:Buffer.from(o.data,'base64'),headers:{'Content-Type':o.mime,'x-upsert':'false'}}),'restaurar bytes');
try{
 check((await q("select to_regclass('astor_order_private.orders') is null ok")).rows[0].ok&&(await q('select count(*)::int n from auth.users')).rows[0].n===0&&(await q('select count(*)::int n from storage.objects')).rows[0].n===0,'Segundo stack independiente vacío');
 await q(readFileSync(new URL('tests/full-stack/bootstrap.sql',root),'utf8'));
 for(const f of migrationFiles)await q(readFileSync(new URL(f,root),'utf8'));
 await restoreFullRows(db,p);
 await q("notify pgrst, 'reload schema'");
 check((await q('select count(*)::int n from auth.sessions')).rows[0].n===0&&(await q('select count(*)::int n from astor_order_private.verifier_attempts')).rows[0].n===0,'No se reaniman sesiones, tokens ni reservas de cotejo');
 // Read before file restoration must remain closed. No manual reopen at any point.
 for(const [actor,id] of Object.entries(users)){const t=need(await req('/auth/v1/token?grant_type=password',{method:'POST',body:{email:'astor-ci-'+actor+'@example.com',password}}),'login regenerado');tokens[actor]=t.access_token;assert.equal(need(await req('/auth/v1/user',{token:tokens[actor]}),'identidad').id,id);}
 check(Object.keys(tokens).length===10,'Diez identidades GoTrue con UUID originales y sesiones nuevas');
 const gate=need(await rpc('admin','astor_pilot_admission_status'),'estado restaurado');
 check(!gate.accepting&&gate.version===g['astor_order_private.pilot_admission_control'][0].version&&gate.admissions.length===g['astor_order_private.pilot_admissions'].length,'Pausa, invitaciones e historial preservados');
 const delivered=g['astor_order_private.orders'].find(o=>o.status==='delivered'&&o.patient_id===users.patient);
 const held=g['astor_order_private.orders'].find(o=>o.status==='held'&&o.patient_id===users.patient2);
 assert(delivered&&held);
 check(!(await rpc('dispatch','astor_order_pilot_read',{p_id:delivered.id})).ok,'La fila sin receta privada no habilita el pedido');
 check((await storageInventory(db)).length===0,'Metadatos de aplicación no suplantan bytes Storage');
 for(const o of p.objects)await upload(o);
 assert.deepEqual(await storageInventory(db),p.objects.map(({bucket,path})=>({bucket,path})));for(const o of p.objects){const data=await req('/storage/v1/object/authenticated/'+o.bucket+'/'+o.path,{key:service,token:service});assert(data.ok&&hash(data.bytes)===o.sha256&&data.bytes.length===o.size);}
 check(true,'Todos los archivos de tres buckets privados restaurados y cotejados por SHA-256');
 const rx=p.objects.find(o=>o.bucket==='astor-rx-pilot'&&o.path.startsWith(users.patient+'/'+delivered.rx_id+'/'));
 const pattern=p.objects.find(o=>o.bucket==='astor-measure-pilot'&&o.path.startsWith(delivered.id+'/'));
 const legacy=p.objects.find(o=>o.bucket==='astor-intake-pilot');
 for(const obj of [rx,pattern,legacy]){assert(obj);const own=await get('patient',obj);check(own.ok&&hash(own.bytes)===obj.sha256,'Acceso del paciente dueño a '+obj.bucket);
  check(!(await get('patient2',obj)).ok,'Paciente ajeno o revocado no accede a '+obj.bucket);}
 check((await get('reviewer',rx)).ok&&!(await get('reviewer2',rx)).ok&&(await get('reviewer',pattern)).ok&&!(await get('reviewer2',pattern)).ok,'Revisores conservan alcance asignado');
 const restored=need(await rpc('dispatch','astor_order_pilot_read',{p_id:delivered.id}),'pedido recuperado');
 check(restored.status===delivered.status&&restored.version===delivered.version&&restored.documents.documentRef===delivered.documents.documentRef&&restored.documents.provider===delivered.documents.provider,'Pedido entregado y referencia externa registrados sin duplicación');
 check(!(await rpc('reviewer2','astor_order_pilot_read',{p_id:held.id})).ok,'Revocación permanece activa tras restaurar');
 const adminHeld=need(await rpc('admin','astor_order_pilot_read',{p_id:held.id}),'incidencia guardada');
 check(adminHeld.status==='held'&&adminHeld.payment_key===held.payment_key,'Pedido bloqueado y registro de pago intactos');
 const rxBody={owner_id:users.patient,reviewer_id:users.reviewer,site:'arica',extension:'png',consent_version:'synthetic-pilot-v1'};
 check(!(await rest('patient','astor_rx_requests','POST',rxBody)).ok,'No se abren nuevas recetas después de recuperar');
 const events=(await q('select count(*)::int n from astor_order_private.events')).rows[0].n;
 const versions=(await q('select sum(version)::int n from astor_order_private.orders')).rows[0].n;
 check(events===versions&&events===g['astor_order_private.events'].length,'Eventos y versiones de todos los pedidos sin colisiones');
 const refs=(await q('select count(payment_key)::int payments,count(distinct payment_key)::int unique_payments,count(document_key)::int docs,count(distinct document_key)::int unique_docs from astor_order_private.orders')).rows[0];
 check(refs.payments===refs.unique_payments&&refs.docs===refs.unique_docs&&refs.payments>=3&&refs.docs>=2,'No se duplica abono ni documento externo al recuperar');
 const staffLeads=await rest('reviewer','astor_remote_leads'),patientLeads=await rest('patient','astor_remote_leads');
 check(staffLeads.ok&&staffLeads.json.some(x=>x.contact_name==='TEST-LEAD')&&(!patientLeads.ok||patientLeads.json.length===0),'Cola comercial visible solo para equipo');
 // Historical intake remains read-only; only the selected prescription workflow is active.
 const legacyCase=g['public.astor_intake_cases'][0];
 // Existing records remain accessible, never edited through the old route.
 const upd=await rest('patient','astor_intake_cases?id=eq.'+legacyCase.id+'&version=eq.'+legacyCase.version,'PATCH',{details:{fixture:'TEST-LEGACY',resumed:'TEST-AFTER-RESTORE'}});
 check(!upd.ok&&(await rest('patient','astor_intake_cases?id=eq.'+legacyCase.id)).json?.[0]?.version===legacyCase.version,'Borrador histórico conservado de solo lectura tras recuperación');
 check(!(await rest('patient','astor_intake_cases','POST',{owner_id:users.patient,reviewer_id:users.reviewer,modality:'prescription'})).ok,'Ruta antigua no permite nuevas recepciones tras recuperar');
 // Admission changes are deliberately limited to a withdrawal, never opening the gate.
 const status=need(await rpc('admin','astor_pilot_admission_status'),'control');
 const invited=status.admissions.find(x=>x.enabled&&x.user_id===users.patient);assert(invited);
 const withdrawn=need(await rpc('admin','astor_pilot_admission_change',{p_version:status.version,p_action:'withdraw',p_target:users.patient,p_reason:'TEST-AFTER-RESTORE'}),'retirar invitación de prueba');
 check(!withdrawn.accepting&&withdrawn.version===Number(status.version)+1,'Auditoría continúa y admisión sigue cerrada');
 const finalAudit=(await q('select version,(select count(*)::int from astor_order_private.pilot_admission_events) events from astor_order_private.pilot_admission_control')).rows[0];
 check(Number(finalAudit.version)===finalAudit.events+1,'Versionado de admisión continúa coherente');
 console.log('FULL PILOT RECOVERY COMPLETE',count,'checks; dataset encrypted, exact domain rows, private bytes, restored access, no new enrollment or external operations.');
}finally{await db.end();}

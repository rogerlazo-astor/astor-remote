// Second independent Supabase local stack only. Restore selected-case DB rows + bytes separately.
// No actual patients, production hosts, keys, passwords or artifacts.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {loadBundle,restoreRows,migrationFiles,hash,readSample} from './recovery-bundle.mjs';
const require=createRequire(import.meta.url),{Client}=require('pg'),root=new URL('../../',import.meta.url);
const cfg=Object.fromEntries(readFileSync(process.argv[2],'utf8').split(/\r?\n/).flatMap(line=>{const m=line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);if(!m)return[];let v=m[2].trim();if(v.startsWith('"')&&v.endsWith('"'))v=JSON.parse(v);return [[m[1],v]]}));
const api=new URL(cfg.ASTOR_CI_URL||cfg.API_URL),dbUrl=new URL(cfg.ASTOR_CI_DB||cfg.DB_URL);
const anon=cfg.ASTOR_CI_ANON||cfg.ANON_KEY,service=cfg.ASTOR_CI_SERVICE||cfg.SERVICE_ROLE_KEY;
const local=(u,protocols,port)=>['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&protocols.includes(u.protocol)&&u.port===port&&!u.search&&!u.hash;
assert(local(api,['http:'],'54321')&&local(dbUrl,['postgres:','postgresql:'],'54322')&&dbUrl.pathname==='/postgres','Refuse nonlocal stack');
const role=k=>{try{return JSON.parse(Buffer.from(k.split('.')[1],'base64url')).role}catch{return null}};
assert(role(anon)==='anon'&&role(service)==='service_role'&&anon!==service);
const password=process.env.ASTOR_RECOVERY_TEST_PASSWORD;assert(password?.startsWith('Test-Only!'),'Synthetic password required');
const dir=process.argv[3],{manifest:m,groups}=loadBundle(dir);
const db=new Client({connectionString:dbUrl.toString()});await db.connect();const q=(s,p=[])=>db.query(s,p),tokens={};let count=0;
const check=(x,label)=>{assert.ok(x,label);count++;console.log('RECOVERY PASS',label);};
async function req(path,{method='GET',key=anon,token,body,headers={}}={}){
 const url=new URL(path,api.origin);assert(url.origin===api.origin);
 const h={apikey:key,...token?{Authorization:'Bearer '+token}:{},...headers};const opt={method,headers:h};
 if(body!==undefined){if(Buffer.isBuffer(body))opt.body=body;else{opt.body=JSON.stringify(body);h['Content-Type']='application/json'}}
 const r=await fetch(url,opt);const bytes=Buffer.from(await r.arrayBuffer());let json=null;try{json=JSON.parse(bytes.toString('utf8'))}catch{}return {ok:r.ok,status:r.status,json,bytes};
}
function need(r,label){if(!r.ok)throw Error(label+' HTTP '+r.status+' '+String(r.json?.message||r.json?.error||'').slice(0,120));return r.json;}
const rpc=(role,n,body)=>req('/rest/v1/rpc/'+n,{method:'POST',token:tokens[role],body});
const download=(role,o)=>req('/storage/v1/object/authenticated/'+o.bucket+'/'+o.path,{token:tokens[role]});
const upload=async o=>need(await req('/storage/v1/object/'+o.bucket+'/'+o.path,{method:'POST',key:service,token:service,body:readFileSync(join(dir,o.name)),headers:{'Content-Type':o.name.endsWith('.jpg')?'image/jpeg':'image/png','x-upsert':'false'}}),'restore private bytes');
try{
 check((await q("select to_regclass('astor_order_private.orders') is null ok")).rows[0].ok&&(await q('select count(*)::int n from auth.users')).rows[0].n===0,'Segundo entorno local vacío e independiente');
 await q(readFileSync(new URL('tests/full-stack/bootstrap.sql',root),'utf8'));
 for(const file of migrationFiles)await q(readFileSync(new URL(file,root),'utf8'));
 await restoreRows(db,groups);await q("notify pgrst,'reload schema'");
 const o=groups['astor_order_private.orders'][0],e=groups['astor_order_private.measure_evidence'][0],actual=(await q('select to_jsonb(o) row from astor_order_private.orders o where id=$1',[m.orderId])).rows[0].row;
 assert.deepEqual(actual,o);const actualE=(await q('select to_jsonb(e) row from astor_order_private.measure_evidence e where id=$1',[m.evidenceId])).rows[0].row;assert.deepEqual(actualE,e);
 check(actual.id===m.orderId&&actual.technical.evidenceId===m.evidenceId&&actual.rx_id===m.rxId,'Mismo pedido, receta, evidencia, versión y estado restaurados');
 check((await q('select count(*)::int n from astor_order_private.events where order_id=$1',[m.orderId])).rows[0].n===actual.version,'Historial de eventos íntegro');
 assert.deepEqual(readSample(actual),JSON.parse(readFileSync(join(dir,m.document.name),'utf8')));check(true,'Contenido del certificado sintético reconstruido idéntico (no DTE)');
 check((await q("select count(*)::int n from storage.objects where bucket_id in ('astor-rx-pilot','astor-measure-pilot')")).rows[0].n===0,'Restaurar filas DB no restauró archivos Storage');
 for(const r of ['patient','patient2','reviewer','dispatch']){
  const email='astor-ci-'+r+'@example.com';
  const t=need(await req('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}}),'login restaurado '+r);tokens[r]=t.access_token;
  const me=need(await req('/auth/v1/user',{token:tokens[r]}),'identidad restaurada');assert.equal(me.id,m.users[r]);
 }
 check(true,'GoTrue real: cuatro identidades restauradas, nuevas sesiones y mismos UUID de usuario');
 const gate=need(await rpc('patient','astor_pilot_admission_status',{}),'control restaurado');check(gate.accepting===false&&!gate.canCreate,'Restauración de caso no reabre admisiones automáticamente');
 check((await q('select count(*)::int n from astor_order_private.pilot_admissions')).rows[0].n===0,'Restauración seleccionada no habilita invitaciones nuevas');
 check(!(await rpc('dispatch','astor_order_pilot_read',{p_id:o.id})).ok,'Sin receta privada restaurada, el pedido no es operable');
 const rx=m.objects.find(x=>x.bucket==='astor-rx-pilot'),left=m.objects.find(x=>x.name.startsWith('izquierdo')),right=m.objects.find(x=>x.name.startsWith('derecho'));
 await upload(rx);await upload(left);
 const p={p_id:o.id,p_version:o.version,p_action:'handover',p:{pickupRef:'TEST-RECOVERY-PICK',date:(await q("select ((now() at time zone 'America/Santiago')::date)::text d")).rows[0].d}};
 check(!(await rpc('dispatch','astor_order_pilot_transition',p)).ok,'Faltando un original de medida, queda bloqueada toda salida');
 check(!(await download('reviewer',right)).ok,'Original faltante no descarga tras restauración parcial');
 await upload(right);
 for(const ob of m.objects){
  for(const actor of ['patient','reviewer']){const a=await download(actor,ob);check(a.ok&&hash(a.bytes)===ob.sha256,'Bytes originales idénticos · '+actor+' '+ob.name);}
  check(!(await download('patient2',ob)).ok,'Otro paciente no descarga '+ob.name);
 }
 const confirmed=need(await rpc('dispatch','astor_order_pilot_read',{p_id:o.id}),'pedido recuperado');
 assert.equal(confirmed.version,o.version);assert.equal(confirmed.status,'docs_ready');check(true,'Lectura interna con roles restaurados y ninguna mutación por intentos rechazados');
 const moved=need(await rpc('dispatch','astor_order_pilot_transition',p),'salida tras verificar originales');check(moved.status==='handed_over'&&Number(moved.version)===Number(o.version)+1,'Solo con todos los archivos, misma orden permite salida y evento nuevo');
 check((await q('select count(*)::int n from astor_order_private.events where order_id=$1',[o.id])).rows[0].n===Number(moved.version),'Auditoría continúa sin colisión de secuencia');
 console.log('RECOVERY LOCAL PASS',count,'checks; segundo Auth/Storage/Postgres; no respaldo o destino real.');
}finally{await db.end();}

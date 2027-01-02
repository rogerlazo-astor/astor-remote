// Interactive real local test stack, deliberately distinct from offline simulator.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {migrationFiles} from '../tests/full-stack/recovery-bundle.mjs';
import {FIXTURES} from '../supabase/functions/astor-ocr-pilot/fixtures.mjs';
const require=createRequire(import.meta.url),{Client}=require('pg');
const root=new URL('../',import.meta.url),front='http://127.0.0.1:4173',backend='http://127.0.0.1:54321';
const [status,mode]=process.argv.slice(2);
assert(process.env.ASTOR_LOCAL_TEST_ACK==='isolated-synthetic'&&['interactive','--smoke'].includes(mode),'Synthetic only');
const cfg=Object.fromEntries(readFileSync(status,'utf8').split(/\r?\n/).flatMap(line=>{const m=line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);if(!m)return[];let v=m[2].trim();if(v.startsWith('"')&&v.endsWith('"'))v=JSON.parse(v);return[[m[1],v]]}));
const api=new URL(cfg.ASTOR_CI_URL||cfg.API_URL),dbUrl=new URL(cfg.ASTOR_CI_DB||cfg.DB_URL),anon=cfg.ASTOR_CI_ANON||cfg.ANON_KEY,service=cfg.ASTOR_CI_SERVICE||cfg.SERVICE_ROLE_KEY;
assert(api.href===backend+'/'&&['postgres:','postgresql:'].includes(dbUrl.protocol)&&dbUrl.hostname==='127.0.0.1'&&dbUrl.port==='54322'&&dbUrl.pathname==='/postgres'&&!dbUrl.hash&&!dbUrl.search,'Refuse nonlocal stack');
const jwtRole=k=>{try{return JSON.parse(Buffer.from(k.split('.')[1],'base64url')).role}catch{return null}};
assert(jwtRole(anon)==='anon'&&jwtRole(service)==='service_role'&&anon!==service,'Local test keys required');
const roles=['admin','patient','patient2','reviewer','reviewer2','cashier','lab','qa','dispatch'];
const users={},password='Test-Only!'+randomBytes(18).toString('hex'),mail=r=>'astor-demo-'+r+'@example.com';
const call=async(path,{method='GET',key=anon,token,body}={})=>{
 const u=new URL(path,backend);assert(u.origin===backend);
 const r=await fetch(u,{method,headers:{apikey:key,...token?{Authorization:'Bearer '+token}:{},...body?{'Content-Type':'application/json','Prefer':'return=representation'}:{}},...body?{body:JSON.stringify(body)}:{}});
 assert(r.ok,'Local API rejected HTTP '+r.status);return r.json();
};
const db=new Client({connectionString:dbUrl.toString()});await db.connect();const q=(s,p=[])=>db.query(s,p);
let adminToken;
try{
 const fresh=(await q("select to_regclass('public.astor_profiles') is null as initial,(select count(*)::int from auth.users) as users, (select count(*)::int from storage.objects) as objects")).rows[0];
 assert(fresh.initial&&fresh.users===0&&fresh.objects===0,'Refuse non-empty local database');
 await q(readFileSync(new URL('tests/full-stack/bootstrap.sql',root),'utf8'));
 for(const f of migrationFiles)await q(readFileSync(new URL(f,root),'utf8'));
 await q("notify pgrst,'reload schema'");
 for(const role of roles){
  const user=await call('/auth/v1/admin/users',{method:'POST',key:service,token:service,body:{email:mail(role),password,email_confirm:true}});
  assert.match(user.id,/^[a-f0-9-]{36}$/);users[role]=user.id;
  await q('insert into public.astor_profiles values($1,$2)',[user.id,role.startsWith('patient')?'patient':role==='admin'?'admin':'staff']);
 }
 for(const role of ['reviewer','reviewer2'])await q("insert into public.astor_intake_members(user_id,role,active) values($1,'reviewer',true)",[users[role]]);
 for(const [p,r] of [['patient','reviewer'],['patient2','reviewer2']])await q("insert into public.astor_intake_members(user_id,role,active,reviewer_id) values($1,'patient',true,$2)",[users[p],users[r]]);
 for(const role of roles.filter(r=>!r.startsWith('patient')))await q('insert into astor_order_private.operators(user_id,role,active) values($1,$2,true)',[users[role],role.replace(/2$/,'')]);
 const login=await call('/auth/v1/token?grant_type=password',{method:'POST',body:{email:mail('admin'),password}});adminToken=login.access_token;
 const future=new Date(Date.now()+86400000).toISOString();
 for(const [site,sku,amount] of [['arica','TEST-PAR-A',12345],['iquique','TEST-PAR-I',23456]]){
  await q("insert into public.astor_catalog_reference(catalog_version,sku,name,item_group,site,variant,price_clp,reference_date,source_list,origin) values('TEST-LIST',$1,'PAR FICTICIO','plantar_lab',$2,'traditional_pair',$3,(now() at time zone 'America/Santiago')::date,'FICTICIO','fixture')",[sku,site,amount]);
  await call('/rest/v1/astor_quote_price_approvals',{method:'POST',token:adminToken,body:{catalog_version:'TEST-LIST',sku,price_clp:amount,unit:'pair',tax_treatment:'included',valid_until:future}});
 }
 const g=await call('/rest/v1/rpc/astor_pilot_admission_status',{method:'POST',token:adminToken,body:{}});
 assert(g.accepting===false&&g.admissions.length===0,'Pilot must start closed and without invitations');
 console.log('PASS demo seeded: 9 fictional accounts, 2 fictitious catalog entries, admissions closed.');
}finally{await db.end();}
const pages=new Set(['/recepcion.html','/pedido-equipo.html','/medicion-piloto.html']);
const allow=new Map([...pages].map(p=>[p,['text/html; charset=utf-8',p.slice(1)]]));
for(const p of ['recepcion.rules.js','recepcion.js','medicion-piloto.js','measurement.rules.js','pedido-equipo.js'])allow.set('/'+p,['text/javascript; charset=utf-8',p]);
for(const p of ['recepcion.css','brand-lbm.css','pedido-equipo.css','medicion-piloto.css'])allow.set('/'+p,['text/css; charset=utf-8',p]);
allow.set('/icon.svg',['image/svg+xml','icon.svg']);allow.set('/assets/lbm-logo.jpg',['image/jpeg','assets/lbm-logo.jpg']);
const fixtureMap={
 '/fixture/receta.png':Buffer.from(FIXTURES.par.base64,'base64'),
 '/fixture/izquierdo.png':readFileSync(new URL('tests/full-stack/fixtures/left.png',root)),
 '/fixture/derecho.png':readFileSync(new URL('tests/full-stack/fixtures/right.png',root))
};
const csp="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self' "+backend+"; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const home=()=>`<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ASTOR Remote · Piloto conectado TEST</title><link rel="stylesheet" href="/recepcion.css"><link rel="stylesheet" href="/brand-lbm.css"><body><header><div class="shell top"><div class="brand"><img class="lbm-logo" src="/assets/lbm-logo.jpg" alt="LBM"><span>ASTOR <small>Remote Clinic · TEST</small></span></div></div></header><main class="shell"><div class="notice"><strong>Aplicación conectada a servicios locales de prueba.</strong> Usa únicamente los archivos ficticios de abajo. Sin pacientes, dinero, DTE, OCR ni producción. La sesión termina al cerrar el proceso desde la terminal.</div><section class="card"><h1>Entrenamiento conectado</h1><p>Contraseña temporal en la terminal. No la compartas ni la guardes en el navegador. Cierra sesión antes de cambiar de perfil.</p><p><a href="/pedido-equipo.html">Administración y equipo</a> · <a href="/recepcion.html">Recepción y revisión</a> · <a href="/medicion-piloto.html">Medición de patrón</a></p><h2>Cuentas ficticias</h2><ul>${roles.map(r=>'<li>'+mail(r)+'</li>').join('')}</ul><p>UUID paciente de prueba: <code>${users.patient}</code></p><p>UUID segundo paciente (prueba de aislamiento): <code>${users.patient2}</code></p></section><section class="card"><h2>Archivos de ejemplo</h2><ul><li><a href="/fixture/receta.png" download>Receta inventada (NO VÁLIDA)</a></li><li><a href="/fixture/izquierdo.png" download>Patrón izquierdo</a></li><li><a href="/fixture/derecho.png" download>Patrón derecho</a></li></ul><p>Referencia 10 cm. Geometría ficticia: 25 x 9 cm izquierda, 25,2 x 9,1 cm derecha. Cotejo independiente TEST, no resultado clínico.</p><h2>Secuencia de práctica</h2><ol><li>Administración: admitir el UUID de paciente y abrir recepción.</li><li>Paciente: cargar receta de ejemplo. Revisor: abrir y marcar legible.</li><li>Revisor: crear pedido par tradicional y asignar roles.</li><li>Paciente: seleccionar pedido, cargar patrones y marcar seis puntos por lado.</li><li>Revisor: cotejar, revisar y registrar aceptación ficticia.</li><li>Caja: conciliar; LAB: cotejo, liberación y lote; QA: conformidad; despacho: documentos TEST, retiro y recepción.</li></ol></section></main></body></html>`;
const web=createServer((req,res)=>{
 const send=(code,type,body,extra={})=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':csp,...extra});res.end(body)};
 if(req.headers.host!=='127.0.0.1:4173'||req.method!=='GET'||(req.headers.origin&&req.headers.origin!==front))return send(403,'text/plain','Local pilot only.');
 const p=new URL(req.url,front).pathname;
 if(p==='/'||p==='/remote.html')return send(200,'text/html; charset=utf-8',home());
 if(p==='/recepcion.config.js')return send(200,'text/javascript; charset=utf-8','window.ASTOR_RX_PILOT_CONFIG=Object.freeze('+JSON.stringify({enabled:true,mode:'synthetic-local-ci',allowedOrigin:front,supabaseUrl:backend,publishableKey:anon,allowOCR:false,allowTrustedEvidence:true})+');');
 if(Object.hasOwn(fixtureMap,p))return send(200,'image/png',fixtureMap[p],{'Content-Disposition':'attachment; filename="'+p.split('/').at(-1)+'"'});
 if(!allow.has(p))return send(404,'text/plain','No disponible en el piloto local.');
 const [type,file]=allow.get(p);let content=readFileSync(new URL(file,root));
 if(pages.has(p)){content=content.toString('utf8');assert(content.includes('connect-src https://*.supabase.co;'));content=content.replace('connect-src https://*.supabase.co;',"connect-src 'self' "+backend+";");}
 return send(200,type,content);
});
await new Promise((resolve,reject)=>{web.once('error',reject);web.listen(4173,'127.0.0.1',resolve)});
try{
 if(mode==='--smoke'){
  const {smoke}=await import('../tests/full-stack/interactive-demo-smoke.mjs');
  await smoke({front,backend,users,mail,password,fixtureMap});
 }else{
  console.log('\nPILOTO SINTÉTICO LOCAL: '+front+'\nContraseña temporal (solo para esta sesión): '+password+'\nCierra con Ctrl+C. No introduzcas información real. No abras túneles.');
  await new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});
 }
}finally{await new Promise(resolve=>web.close(resolve));}

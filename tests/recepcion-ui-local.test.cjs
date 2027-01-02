'use strict';
// In-memory DOM + mocked HTTP; no network or live data, not a browser / Supabase integration test.
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const rules=require('../recepcion.rules.js');
const js=fs.readFileSync(path.resolve(__dirname,'../recepcion.js'),'utf8');
const html=fs.readFileSync(path.resolve(__dirname,'../recepcion.html'),'utf8');
const origin='https://preview.example.invalid',backend='https://aaaaaaaaaaaaaaaaaaaa.supabase.co';
const PAT='a5730000-0000-4000-8000-000000000001',REV='a5730000-0000-4000-8000-000000000003',RID='a5731000-0000-4000-8000-000000000001';
const config={enabled:true,mode:'synthetic-staging',allowedOrigin:origin,supabaseUrl:backend,publishableKey:'sb_publishable_FAKE_FIXTURE_1234',allowOCR:false};
class N{constructor(id=''){this.id=id;this.hidden=false;this.disabled=false;this.checked=false;this.value='';this.files=[];this.children=[];this.events={};this.textContent='';this.classList={toggle(){}}}addEventListener(t,f){this.events[t]=f} fire(t){this.events[t]?.({preventDefault(){},target:this})} click(){this.fire('click')} append(...args){this.children.push(...args)} replaceChildren(...args){this.children=[...args]} removeAttribute(k){delete this[k]} querySelectorAll(){return []} scrollIntoView(){} reset(){} }
function harness(cfg,gate={accepting:true,canCreate:true}){const ids=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new N(m[1])]));let calls=[],rows=[],files=new Map(),failTransition=true;const login=ids.signin;login.elements={email:new N(),password:new N()}; login.querySelectorAll=()=>[login.elements.email,login.elements.password]; login.reset=()=>{login.elements.email.value='';login.elements.password.value=''};ids.uploadForm.reset=()=>{ids.file.files=[];ids.site.value='';ids.consent.checked=false;};ids.portal.hidden=true;ids.patient.hidden=true;ids.reviewer.hidden=true;
 const document={getElementById(id){assert(ids[id],id);return ids[id]},querySelectorAll(){return []},createElement(tag){return new N(tag)},addEventListener(){}};
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
 const fetch=async(url,opt)=>{const u=new URL(url);assert.equal(u.origin,backend,'mock must never contact a real endpoint');const auth=opt.headers.Authorization||'';const actor=auth==='Bearer PAT'?'patient':auth==='Bearer REV'?'reviewer':null;calls.push([opt.method||'GET',u.pathname,actor]);
 if(u.pathname==='/auth/v1/token'){const x=JSON.parse(opt.body);assert.equal(x.password,'FAKE-ONLY');return json({access_token:x.email.startsWith('p')?'PAT':'REV',expires_in:3600,user:{id:x.email.startsWith('p')?PAT:REV}})}
 if(u.pathname==='/auth/v1/logout')return json({});
 if(u.pathname==='/rest/v1/rpc/astor_pilot_admission_status')return gate===null?json({},503):json({accepting:gate.accepting,canCreate:actor==='patient'&&gate.canCreate,version:2,admin:false});
 if(u.pathname==='/rest/v1/astor_intake_members')return json([{role:actor,active:true,user_id:actor==='patient'?PAT:REV,reviewer_id:actor==='patient'?REV:null}]);
 if(u.pathname==='/rest/v1/astor_rx_requests'){
  if(opt.method==='POST'){assert.equal(actor,'patient');const x=JSON.parse(opt.body);assert.equal(x.consent_version,'synthetic-pilot-v1');rows.push({id:RID,owner_id:PAT,reviewer_id:REV,site:x.site,extension:x.extension,status:'draft',version:1,created_at:'2026-12-31'});return json(rows.slice(-1))}
  if(opt.method==='PATCH'){const r=rows[0],x=JSON.parse(opt.body);assert.equal(u.searchParams.get('id'),'eq.'+RID);assert.equal(u.searchParams.get('version'),'eq.'+r.version);if(x.status==='submitted'&&failTransition){failTransition=false;return json({},503)}assert(rules.canTransition(actor,r.status,x.status));assert(files.size===1);r.status=x.status;r.version++;return json([r]);}
  return json(rows.filter(r=>actor==='patient'||actor==='reviewer'&&r.status!=='draft'));
 }
 if(u.pathname.startsWith('/storage/v1/object/')){const key=u.pathname.split('/').slice(-3).join('/');assert.equal(key,`${PAT}/${RID}/orden.pdf`);if(opt.method==='POST'){assert.equal(actor,'patient');assert.equal(opt.headers['x-upsert'],'false');assert.equal(await opt.body.text(),'%PDF-1.7 synthetic');files.set(key,opt.body);return json({})}assert.equal(actor,'reviewer');return new Response(files.get(key),{headers:{'Content-Type':'application/pdf'}})}
 throw Error('Unexpected mocked request '+u.pathname);
 };
 const window={ASTOR_RX_PILOT_CONFIG:cfg,ASTOR_RECEPCION:rules,addEventListener(){}};vm.runInNewContext(js,{window,document,location:{origin},URL,fetch,Date,console,clearTimeout(){},setTimeout(){return 1}});return {ids,calls,rows,files};}
const eventually=async(predicate)=>{for(let i=0;i<50;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,2))}assert.fail('UI did not reach expected state')};
const login=async(h,email)=>{h.ids.signin.elements.email.value=email;h.ids.signin.elements.password.value='FAKE-ONLY';h.ids.signin.fire('submit');await eventually(()=>h.ids.status.textContent==='Acceso autorizado.')};
const button=(root,label)=>{for(const x of root.children){if(x.textContent===label)return x;const found=button(x,label);if(found)return found}return null};
test('configuración cerrada niega login mediante UI y cero solicitudes HTTP',async()=>{const h=harness({enabled:false});assert(h.ids.signin.elements.email.disabled);h.ids.signin.fire('submit');await eventually(()=>h.ids.status.textContent.includes('Piloto cerrado'));assert.equal(h.calls.length,0)});
test('paciente ficticio adjunta PDF, recupera envío interrumpido sin duplicar y revisor verifica',async()=>{const h=harness(config);await login(h,'patient@example.invalid');assert.equal(h.ids.patient.hidden,false);h.ids.site.value='arica';h.ids.consent.checked=true;h.ids.file.files=[new Blob(['%PDF-1.7 synthetic'],{type:'application/pdf'})];h.ids.uploadForm.fire('submit');await eventually(()=>h.ids.status.textContent.includes('pudo quedar como borrador'));assert.equal(h.rows.length,1);assert.equal(h.files.size,1);const resume=button(h.ids.myRows,'Enviar documento ya adjuntado');assert(resume);resume.click();await eventually(()=>h.ids.status.textContent==='Orden enviada a revisión.');assert.equal(h.rows[0].status,'submitted');assert.equal(h.rows.length,1);h.ids.logout.click();assert(h.ids.portal.hidden);assert.equal(h.ids.myRows.children.length,0);await login(h,'reviewer@example.invalid');assert(!h.ids.reviewer.hidden);button(h.ids.reviewRows,'Abrir documento').click();await eventually(()=>h.ids.status.textContent==='Documento disponible para revisión.');assert.equal(h.ids.ocrPanel.hidden,true);h.ids.read.click();await eventually(()=>h.ids.status.textContent.includes('Abre y verifica'));assert.equal(h.rows[0].status,'submitted');h.ids.download.click();h.ids.reviewConfirm.checked=true;h.ids.read.click();await eventually(()=>h.ids.status.textContent.includes('Revisión registrada'));assert.equal(h.rows[0].status,'read');assert.equal(h.rows[0].version,3);assert(!h.calls.some(x=>x[1].startsWith('/functions/')));h.ids.logout.click();assert.equal(h.ids.reviewRows.children.length,0);});

test('recepción suspendida o control no disponible: no crea nuevas solicitudes',async()=>{
 for(const gate of [{accepting:false,canCreate:false},null]){
  const h=harness(config,gate);await login(h,'patient@example.invalid');
  assert.equal(h.ids.uploadForm.hidden,true);assert.match(h.ids.admissionNotice.textContent,/pausada/);
  h.ids.uploadForm.fire('submit');await eventually(()=>h.ids.status.textContent.includes('no habilitada'));
  assert.equal(h.rows.length,0);assert(!h.calls.some(x=>x[0]==='POST'&&x[1]==='/rest/v1/astor_rx_requests'));
 }
});

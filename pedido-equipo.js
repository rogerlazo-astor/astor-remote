(()=>{'use strict';
const $=id=>document.getElementById(id),cfg=window.ASTOR_RECEPCION.pilotConfig(window.ASTOR_RX_PILOT_CONFIG,location.origin);
const stages=['quoted','reviewed','accepted','paid','released','manufacturing','qa_passed','docs_ready','handover','delivered'];
const names={quoted:'Cotizado',reviewed:'Revisado (ficticio)',accepted:'Aceptado',paid:'Pago conciliado',released:'Liberado',manufacturing:'Fabricación de prueba',qa_passed:'QA conforme',docs_ready:'Documentos preparados',handover:'Salida',dispatched:'Despachado',handed_over:'Retirado',delivered:'Entrega confirmada',held:'Bloqueado'};
const actionNames={review:'revisión de medidas',accept:'aceptación',pay:'conciliación de abono',release:'recepción en laboratorio',manufacture:'lote de fabricación',qa:'control de calidad',docs:'paquete documental',handover:'salida',receive:'confirmación de entrega'};
const actionBy={quoted:['review','reviewer'],reviewed:['accept','reviewer'],accepted:['pay','cashier'],paid:['release','lab'],released:['manufacture','lab'],manufacturing:['qa','qa'],qa_passed:['docs','dispatch'],docs_ready:['handover','dispatch'],dispatched:['receive','dispatch'],handed_over:['receive','dispatch']};
const clp=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0});
let token=null,expiry=0,epoch=0,busy=false,context=null,orders=[],selected=null,timer,proofUrls=[],admission=null;
function clearProof(){for(const u of proofUrls)URL.revokeObjectURL(u);proofUrls=[];}
const el=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n};
const say=(text,error=false)=>{$('status').textContent=text;$('status').classList.toggle('error',error)};
function clear(){clearProof();epoch++;token=null;expiry=0;context=null;orders=[];selected=null;admission=null;$('admissionAdmin').hidden=true;$('admissionList').replaceChildren();$('admissionForm').reset();$('admissionTargetWrap').hidden=true;$('admissionSummary').textContent='';clearTimeout(timer);$('orders').replaceChildren();$('actionPanel').replaceChildren();$('detail').hidden=true;$('portal').hidden=true;$('login').hidden=false;$('logout').hidden=true;$('signin').reset();busy=false;for(const x of $('signin').querySelectorAll('input,button'))x.disabled=!cfg;}
function touch(){if(token){clearTimeout(timer);timer=setTimeout(()=>{clear();say('Sesión cerrada por inactividad.')},15*60*1000)}}
document.addEventListener('pointerdown',touch);document.addEventListener('keydown',touch);
async function request(path,{auth=true,data}={}){
 if(!cfg)throw Error('Piloto cerrado: falta entorno aislado.');if(auth&&(!token||Date.now()>=expiry)){clear();throw Error('Sesión vencida.');}
 const at=epoch,headers={apikey:cfg.publishableKey};if(auth)headers.Authorization='Bearer '+token;if(data!==undefined)headers['Content-Type']='application/json';
 const r=await fetch(cfg.supabaseUrl+path,{method:data===undefined?'GET':'POST',headers,cache:'no-store',referrerPolicy:'no-referrer',...(data!==undefined?{body:JSON.stringify(data)}:{})});
 if(at!==epoch)throw Error('La sesión cambió.');let body=null;try{body=await r.json()}catch{}
 if(!r.ok){if(r.status===401&&auth)clear();throw Error('Operación bloqueada o versión desactualizada. Actualiza y revisa el estado.');}return body;
}
const rpc=(name,data={})=>request('/rest/v1/rpc/astor_order_pilot_'+name,{data});
const arpc=(name,data={})=>request('/rest/v1/rpc/astor_pilot_admission_'+name,{data});
const mrpc=(name,data={})=>request('/rest/v1/rpc/astor_measure_pilot_'+name,{data});
async function showProof(o,panel){
 const stamp=epoch,v=await mrpc('read',{p_id:o.id}),e=v.evidence;
 if(v.orderVersion!==o.version||!e?.id||!(o.status==='quoted'?e.state==='submitted':e.state==='verified')||!e.filesPresent)throw Error('Falta evidencia vigente y completa de medición.');
 const grid=el('div','','measure-proof-grid');
 for(const side of ['left','right']){
  if(!token||Date.now()>=expiry)throw Error('Sesión vencida.');const path=e[side+'Path'];if(!/^[-a-f0-9]{36}\/[-a-f0-9]{36}\/(left|right)[.](png|jpg)$/.test(path)||!path.startsWith(o.id+'/'))throw Error('Ruta de evidencia inválida.');
  const res=await fetch(cfg.supabaseUrl+'/storage/v1/object/authenticated/astor-measure-pilot/'+path,{headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+token},cache:'no-store',referrerPolicy:'no-referrer'});if(stamp!==epoch||!res.ok)throw Error('No se pudo recuperar el original privado.');
  const b=await res.blob(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))].map(v=>v.toString(16).padStart(2,'0')).join('');
  if(hash!==e[side+'Sha'])throw Error('El archivo original no coincide con el hash.');
  const div=el('div',''),img=document.createElement('img');img.alt=(side==='left'?'Izquierdo':'Derecho')+' · patrón ficticio';const u=URL.createObjectURL(b);proofUrls.push(u);img.src=u;await img.decode();if(stamp!==epoch)throw Error('Sesión cambió.');
  const est=e.estimates[side];div.append(img,el('p',(side==='left'?'Izquierdo':'Derecho')+' · revisión '+e.revision+' · '+est.lengthCm.toFixed(1)+' × '+est.widthCm.toFixed(1)+' cm, estimación. Hash verificado.'));grid.append(div);
 }
 panel.append(grid);return e;
}
async function run(fn){if(busy)return;busy=true;const stamp=epoch;try{await fn()}catch(e){if(stamp===epoch)say(e.message,true)}finally{if(stamp===epoch)busy=false}}
if(!cfg){clear();say('Piloto cerrado: sin entorno aislado no se enviarán datos.');}
$('signin').addEventListener('submit',ev=>{ev.preventDefault();run(async()=>{const f=$('signin'),email=f.elements.email.value.trim(),password=f.elements.password.value;f.elements.password.value='';let t;
 try{t=await request('/auth/v1/token?grant_type=password',{auth:false,data:{email,password}});if(!t?.access_token)throw Error('Sesión no válida');token=t.access_token;expiry=Date.now()+Math.max(0,(t.expires_in||3600)-30)*1000;
 await load();$('login').hidden=true;$('portal').hidden=false;$('logout').hidden=false;touch();say('Acceso autorizado.');}catch(e){clear();say(e.message,true)}})});
$('logout').addEventListener('click',async()=>{const old=token;clear();say('Sesión cerrada.');if(old&&cfg)try{await fetch(cfg.supabaseUrl+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+old},cache:'no-store'})}catch{}});
window.addEventListener('pagehide',clear);
const choose=(sel,items,prompt)=>{const prior=sel.value;sel.replaceChildren(new Option(prompt,''));for(const [id,label] of items)sel.add(new Option(label,id));if(items.some(x=>x[0]===prior))sel.value=prior;};
async function load(){
 const c=await rpc('context');if(c?.mode!=='synthetic-only'||!Array.isArray(c.roles)||!c.roles.length)throw Error('Cuenta no habilitada para pedidos.');
 const rows=await rpc('list');if(!Array.isArray(rows))throw Error('Cola no disponible.');context=c;orders=rows;$('roles').textContent='Roles de prueba: '+c.roles.join(' · ');
 admission=null;$('admissionAdmin').hidden=true;$('admissionList').replaceChildren();
 try{admission=await arpc('status');}catch{}
 $('admissionSummary').textContent=admission?.accepting===true?'Recepción de prueba habilitada para invitados.':'Nuevas recetas y pedidos pausados. La cola existente sigue disponible.';
 if(c.roles.includes('admin')&&admission?.admin===true){$('admissionAdmin').hidden=false;$('admissionState').textContent=(admission.accepting?'Abierta':'Pausada')+' · versión '+admission.version;for(const row of admission.admissions||[])$('admissionList').append(el('p',row.user_id+' · '+(row.enabled?'Autorizado':'Retirado'),'subtle'));}
 $('newCard').hidden=!c.roles.includes('reviewer')||admission?.accepting!==true;choose($('rx'),c.candidates.map(x=>[x.id,x.site+' · '+x.id.slice(0,8)]),'Selecciona receta');
 for(const r of ['cashier','lab','qa','dispatch'])choose($(r),c.operators.filter(x=>x.role===r).map(x=>[x.user_id,r+' · '+x.user_id.slice(-8)]),'Selecciona '+r);
 const root=$('orders');root.replaceChildren();if(!rows.length)root.append(el('p','No hay pedidos asignados.','subtle'));
 for(const o of rows){const row=el('article','','queue-order'),d=el('div','');d.append(el('strong','Pedido '+o.id.slice(0,8)),el('small',(names[o.status]||o.status)+' · '+clp.format(o.quote.totalCLP)+' · v'+o.version));const b=el('button','Abrir');b.addEventListener('click',()=>run(async()=>{selected=o.id;await openOrder()}));row.append(d,b);root.append(row)}
 if(selected&&rows.some(o=>o.id===selected))await openOrder();else{selected=null;$('detail').hidden=true;}
}
$('refresh').addEventListener('click',()=>run(async()=>{await load();say('Pedidos actualizados.')}));
$('admissionAction').addEventListener('change',()=>{$('admissionTargetWrap').hidden=!['admit','withdraw'].includes($('admissionAction').value);});
$('admissionForm').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
 if(!admission?.admin||!context?.roles.includes('admin')||!$('admissionConfirm').checked)throw Error('Confirma la operación de prueba.');
 const op=$('admissionAction').value,target=['admit','withdraw'].includes(op)?$('admissionTarget').value.trim():null;
 if(target&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(target))throw Error('Identificador de prueba inválido.');
 await arpc('change',{p_version:admission.version,p_action:op,p_target:target,p_reason:'TEST-'+op.toUpperCase()+'-MANUAL'});
 $('admissionForm').reset();$('admissionTargetWrap').hidden=true;await load();say('Control de acceso actualizado. Los pedidos existentes no se modificaron.');
})});
$('kind').addEventListener('change',()=>$('liftFields').hidden=$('kind').value!=='heel_lift_only');
$('create').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
 if(admission?.accepting!==true)throw Error('Recepción pausada. Actualiza antes de crear.');
 const row=context?.candidates.find(x=>x.id===$('rx').value),kind=$('kind').value;if(!row||!$('rxConfirmed').checked)throw Error('Selecciona y verifica una receta ficticia.');
 const p_rx={documentType:'prescription',readable:true,explicit:true,conflict:false,unmappedInstructions:false,site:row.site,kind,side:kind==='traditional'?'both':$('side').value,quantity:kind==='traditional'?2:1};
 if(kind==='heel_lift_only'){p_rx.heightRole='prescribed_heel_lift';p_rx.heightMm=Number($('height').value);}
 const p_delivery={mode:$('delivery').value,originSite:row.site};
 if(p_delivery.mode==='shipping')Object.assign(p_delivery,{destinationCommune:'TEST-COMUNA',carrier:'TEST-CARRIER',carrierQuoteRef:'TEST-FLETE-'+row.id.slice(0,8).toUpperCase(),amountCLP:4500,confirmed:true,quotedAt:new Date(Date.now()-1000).toISOString(),validUntil:new Date(Date.now()+3600000).toISOString()});
 const o=await rpc('create',{p_rx_id:row.id,p_rx,p_delivery,p_cashier:$('cashier').value,p_lab:$('lab').value,p_qa:$('qa').value,p_dispatch:$('dispatch').value});selected=o.id;$('create').reset();$('liftFields').hidden=true;await load();say('Pedido de prueba creado con cotización del servidor.');
})});
function chileDate(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Santiago'}).formatToParts().map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day}
function ref(o,type){return 'TEST-'+type+'-'+o.id.slice(0,8).toUpperCase()+'-'+o.version}
function fields(form,label,name,{type='text',value='',required=true}={}){const l=el('label',label),i=document.createElement('input');i.name=name;i.type=type;i.required=required;i.value=value;if(type==='number')i.step='any';l.append(i);form.append(l);return i;}
function checkbox(form,label,name){const l=el('label',label,'check'),i=document.createElement('input');i.type='checkbox';i.name=name;l.prepend(i);form.append(l);return i;}
async function actionForm(o){
 clearProof();const panel=$('actionPanel');panel.replaceChildren();if(o.status==='held'){panel.append(el('p','Pedido bloqueado. No se realizan devoluciones ni reanudaciones automáticas.','hold'));return;}
 const a=actionBy[o.status],assigned=a&&o[a[1]==='dispatch'?'dispatch_id':a[1]+'_id']===context.actor&&context.roles.includes(a[1]);
 if(assigned){
  const action=a[0],form=el('form','','action-form');form.append(el('h3','Registrar '+actionNames[action]+' (solo prueba)'));
  let proof=null;if(action==='review'||action==='release'){try{proof=await showProof(o,panel);}catch(e){clearProof();panel.append(el('p',e.message+' Actualiza después de recibir los dos originales.','hold'));return;}}
  if(action==='review'){form.append(el('p','Registra mediciones independientes contrastadas; no copies automáticamente las estimaciones.'));for(const [k,label] of [['leftL','Largo izquierdo cm'],['leftW','Ancho izquierdo cm'],['rightL','Largo derecho cm'],['rightW','Ancho derecho cm']])fields(form,label,k,{type:'number'});fields(form,'Fuente independiente izquierda TEST','leftSource');fields(form,'Fuente independiente derecha TEST','rightSource');}

  if(action==='pay'){fields(form,'Cuenta de prueba','account',{value:'TEST-ACCOUNT'});fields(form,'Operación conciliada de prueba','transaction',{value:ref(o,'PAY')});fields(form,'Monto íntegro CLP de prueba','amount',{type:'number',value:String(o.quote.totalCLP)});checkbox(form,'Verifiqué el abono ficticio contra el patrón bancario','bank');}
  if(action==='docs'){
   form.append(el('p','Solo registra los datos de un documento EXTERNO FICTICIO ya emitido. No se conecta a Bsale, SII ni otro emisor; no genera DTE.'));
   for(const [name,label,options] of [
    ['provider','Sistema emisor de prueba',[['TEST-BSALE','Bsale (simulación)'],['TEST-SII','SII (simulación)'],['TEST-OTHER','Otro (simulación)']]],
    ['documentType','Tipo de documento de prueba',o.quote.taxTreatment==='included'?[['TEST-BOLETA-AFECTA','Boleta afecta (simulación)'],['TEST-FACTURA-AFECTA','Factura afecta (simulación)']]:[['TEST-BOLETA-EXENTA','Boleta exenta (simulación)'],['TEST-FACTURA-EXENTA','Factura exenta (simulación)']]]]){
    const l=el('label',label),i=document.createElement('select');i.name=name;i.required=true;i.add(new Option('Selecciona…',''));for(const [v,t] of options)i.add(new Option(t,v));l.append(i);form.append(l);
   }
   const folio=fields(form,'Referencia de folio ficticio (TEST-...)','documentRef');folio.pattern='TEST-[A-Z0-9][A-Z0-9_-]{1,79}';folio.maxLength=85;
   fields(form,'Fecha indicada en el documento ficticio','issuedDate',{type:'date'});
   const amt=fields(form,'Total indicado en el documento ficticio (CLP)','externalTotalCLP',{type:'number'});amt.min='1';amt.step='1';
   checkbox(form,'Cotejé emisor ficticio, tipo, folio y monto contra el documento de prueba externo','documentChecked').required=true;
  }
  if(action==='qa'){for(const [k,label] of [['identity','Identidad de lote/caso'],['dimensions','Dimensiones contrastadas'],['finish','Terminación conforme'],['packaging','Embalaje conforme']])checkbox(form,label,k);}
  const final=checkbox(form,'Confirmo que es una prueba sintética y revisé este paso','confirmed');final.required=true;const submit=el('button','Registrar '+actionNames[action],'primary');submit.type='submit';form.append(submit);
  form.addEventListener('submit',e=>{e.preventDefault();run(async()=>{const f=form.elements,day=chileDate();let p;
   if(!f.confirmed.checked)throw Error('Confirma que es una prueba.');
   switch(action){
    case 'review':p={decision:'approved_synthetic',revision:o.version,left:{lengthCm:Number(f.leftL.value),widthCm:Number(f.leftW.value),source:f.leftSource.value},right:{lengthCm:Number(f.rightL.value),widthCm:Number(f.rightW.value),source:f.rightSource.value}};break;
    case 'accept':p={acceptanceRef:ref(o,'ACCEPT'),totalCLP:o.quote.totalCLP};break;
    case 'pay':if(!f.bank.checked)throw Error('Primero verifica el abono ficticio; un comprobante no basta.');p={method:'synthetic_transfer',verifiedAgainst:'bank_fixture',accountRef:f.account.value,transactionRef:f.transaction.value,amountCLP:Number(f.amount.value),receivedDate:day};break;
    case 'release':p={receiptRef:ref(o,'REC')};break;
    case 'manufacture':p={batchRef:ref(o,'BATCH')};break;
    case 'qa':{const keys=['identity','dimensions','finish','packaging'];p={qaRef:ref(o,'QA'),...Object.fromEntries(keys.map(k=>[k,f[k].checked])),result:keys.every(k=>f[k].checked)?'pass':'fail'};break;}
    case 'docs':if(!f.documentChecked.checked)throw Error('Coteja primero el documento ficticio externo.');p={patientRef:o.patient_id,rxRef:o.rx_id,orderRef:o.id,issuerRef:'TEST-ISSUER',documentRef:f.documentRef.value.trim(),provider:f.provider.value,documentType:f.documentType.value,issuedDate:f.issuedDate.value,externalTotalCLP:Number(f.externalTotalCLP.value),certificateRef:ref(o,'CERT'),transactionRef:o.payment?.transactionRef,sku:o.quote.sku,unit:o.quote.unit,quantity:1,priceCLP:o.quote.priceCLP,freightCLP:o.quote.freightCLP,totalCLP:o.quote.totalCLP};break;
    case 'handover':p=o.delivery_mode==='shipping'?{carrier:o.carrier,trackingRef:ref(o,'TRACK'),date:day}:{pickupRef:ref(o,'PICK'),date:day};break;
    case 'receive':p={receiptRef:ref(o,'RECEIVED'),date:day};break;
   }
   if(action==='review'||action==='release'){
    if(window.ASTOR_RX_PILOT_CONFIG?.allowTrustedEvidence!==true)throw Error('Cotejo de servidor no habilitado. Piloto cerrado para este paso.');
    if(!token||Date.now()>=expiry)throw Error('Sesión vencida.');
    const before=epoch;
    const r=await fetch(cfg.supabaseUrl+'/functions/v1/astor-trusted-verify',{method:'POST',headers:{'Content-Type':'application/json',apikey:cfg.publishableKey,Authorization:'Bearer '+token},body:JSON.stringify({orderId:o.id,version:Number(o.version),evidenceId:proof.id,phase:action}),cache:'no-store',redirect:'error'});
    if(before!==epoch)throw Error('Sesión cambió.');
    if(r.status===429)throw Error('Límite temporal de cotejo. Espera unos minutos y actualiza. No se registró el paso.');
    if(!r.ok||!(await r.json()).verified)throw Error('Servidor no pudo comprobar los originales. No se registró el paso.');
   }
   if(action==='review'){await mrpc('review',{p_id:o.id,p_version:o.version,p_evidence:proof.id,p_left_sha:proof.leftSha,p_right_sha:proof.rightSha,p_left:p.left,p_right:p.right});}else if(action==='release'){await mrpc('release',{p_id:o.id,p_version:o.version,p_evidence:proof.id,p_left_sha:proof.leftSha,p_right_sha:proof.rightSha,p_receipt:p.receiptRef});}else await rpc('transition',{p_id:o.id,p_version:o.version,p_action:action,p});await load();say('Paso de prueba registrado. No se realizó ninguna operación real.');
  })});panel.append(form);
 }else panel.append(el('p','Siguiente paso: '+(a?a[1]:'ninguno')+'. Actualiza después de que el operador asignado lo complete.','subtle'));
 if(context.roles.includes('admin')&&!['delivered','held'].includes(o.status)){const b=el('button','Bloquear incidencia de prueba');b.addEventListener('click',()=>run(async()=>{await rpc('transition',{p_id:o.id,p_version:o.version,p_action:'hold',p:{reasonRef:ref(o,'HOLD')}});await load();say('Pedido bloqueado; no es un reembolso.')}));panel.append(b);}
}
async function openOrder(){const o=await rpc('read',{p_id:selected});$('detail').hidden=false;$('orderTitle').textContent='Pedido '+o.id.slice(0,8)+' · '+names[o.status];$('orderSummary').textContent=(o.delivery_mode==='pickup'?'Retiro':'Despacho')+' · Artículo '+clp.format(o.quote.priceCLP)+' · Flete '+clp.format(o.quote.freightCLP)+' · Total '+clp.format(o.quote.totalCLP)+' (ficticio)';
 const t=$('trace');t.replaceChildren();const current=stages.indexOf(['dispatched','handed_over'].includes(o.status)?'handover':o.status);for(let i=0;i<stages.length;i++)t.append(el('li',names[stages[i]],i===current?'current':i<current?'done':''));
 if(o.documents?.capture==='manual_external_fixture')$('orderSummary').append(document.createTextNode(' · Documento externo ficticio: '+o.documents.provider+' / '+o.documents.documentType+' / '+o.documents.documentRef));
 await actionForm(o);$('detail').scrollIntoView({block:'nearest'});
}
})();

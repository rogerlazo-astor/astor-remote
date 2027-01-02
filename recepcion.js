(() => {
 'use strict';
 const $=id=>document.getElementById(id),rules=window.ASTOR_RECEPCION;
 const cfg=rules.pilotConfig(window.ASTOR_RX_PILOT_CONFIG,location.origin);
 const {inspectFile,pathFor,canTransition,createPayload,types}=rules;
 const bucket='astor-rx-pilot',table='/rest/v1/astor_rx_requests',columns='id,owner_id,reviewer_id,site,extension,status,version,created_at';
 const labels={draft:'Borrador',submitted:'Recibida · pendiente de revisión',clarify:'Necesitamos una nueva orden de prueba',read:'Orden leída · cotización pendiente'};
 const sites={arica:'Arica',iquique:'Iquique',national:'Otra región'};
 let token=null,expiry=0,member=null,rows=[],epoch=0,timer=null,active=null,reviewURL=null,localURL=null,reviewed=false,busy=false,ocrPending=null,admission=null;
 function message(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
 function el(tag,text,cls){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
 function setBusy(value){busy=value;for(const b of document.querySelectorAll('#portal button, #signin button, #uploadForm input, #uploadForm select'))b.disabled=value; $('ocrQuote').disabled=value||!ocrPending||!$('ocrConfirm').checked;}
 function clearOCR(){ocrPending=null;$('ocrPanel').hidden=true;$('ocrInfo').textContent='';$('ocrConfirmWrap').hidden=true;$('ocrConfirm').checked=false;$('ocrQuote').hidden=true;$('ocrQuote').disabled=true;$('ocrQuoteInfo').textContent='';}
 function closeReview(){clearOCR();if(reviewURL)URL.revokeObjectURL(reviewURL);reviewURL=null;active=null;reviewed=false;$('reviewImage').removeAttribute('src');$('reviewImageWrap').hidden=true;$('download').hidden=true;$('reviewPanel').hidden=true;$('reviewConfirm').checked=false;$('referenceLabel').textContent='';}
 function clearPreview(){if(localURL)URL.revokeObjectURL(localURL);localURL=null;$('previewImage').removeAttribute('src');$('localPreview').hidden=true;}
 function clearSession(msg='Sesión cerrada.'){epoch++;token=null;expiry=0;member=null;rows=[];admission=null;$('admissionNotice').textContent='';$('uploadForm').hidden=true;clearTimeout(timer);closeReview();clearPreview();$('signin').reset();$('uploadForm').reset();$('myRows').replaceChildren();$('reviewRows').replaceChildren();$('portal').hidden=true;$('patient').hidden=true;$('reviewer').hidden=true;$('login').hidden=false;$('logout').hidden=true;setBusy(false);message(msg);}
 if(!cfg){$('signin').querySelectorAll('input,button').forEach(x=>x.disabled=true);message('Piloto cerrado: falta configurar un entorno aislado. No se enviarán datos.');}
 function touch(){if(!token)return;clearTimeout(timer);timer=setTimeout(()=>clearSession('Sesión cerrada por inactividad.'),15*60*1000);}
 document.addEventListener('pointerdown',touch);document.addEventListener('keydown',touch);
 async function request(path,{method='GET',data,raw,auth=true,prefer,blob=false}={}){
  if(!cfg)throw Error('Piloto cerrado: se requiere un entorno de prueba aislado.');
  if(path.startsWith('/functions/')&&!cfg.allowOCR)throw Error('Reconocimiento automático desactivado en este piloto.');
  if(auth&&(!token||Date.now()>=expiry)){clearSession('Sesión vencida. Ingresa nuevamente.');throw Error('Sesión vencida.');}
  const stamp=epoch,headers={apikey:cfg.publishableKey};
  if(auth)headers.Authorization='Bearer '+token;
  if(data!==undefined)headers['Content-Type']='application/json';
  if(raw){headers['Content-Type']=raw.type;headers['x-upsert']='false';}
  if(prefer)headers.Prefer=prefer;
  const r=await fetch(cfg.supabaseUrl+path,{method,headers,cache:'no-store',referrerPolicy:'no-referrer',...(raw?{body:raw}:data===undefined?{}:{body:JSON.stringify(data)})});
  if(stamp!==epoch)throw Error('La sesión cambió.');
  if(!r.ok){if(path.startsWith('/functions/')){const b=await r.json().catch(()=>null);if(stamp!==epoch)throw Error('La sesión cambió.');throw Error(b?.reason||'No se pudo completar el reconocimiento.')}if(auth&&r.status===401)clearSession('Sesión vencida. Ingresa nuevamente.');throw Error(auth?'No se pudo completar la operación. Actualiza y verifica el estado de la solicitud.':'No se pudo iniciar sesión. Revisa tus credenciales.');}
  const result=blob?await r.blob():await r.text();if(stamp!==epoch)throw Error('La sesión cambió.');return blob?result:result?JSON.parse(result):null;
 }
 async function run(task){if(busy)return;const stamp=epoch;setBusy(true);try{await task();}catch(e){if(stamp===epoch)message(e.message||'No se pudo completar la operación.',true);}finally{if(stamp===epoch)setBusy(false);}}
 $('signin').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
  const form=$('signin'),email=form.elements.email.value.trim(),password=form.elements.password.value;form.elements.password.value='';message('Verificando invitación…');
  try{
   const data=await request('/auth/v1/token?grant_type=password',{method:'POST',data:{email,password},auth:false});
   if(!data?.access_token||!data?.user?.id)throw Error('No se recibió una sesión válida.');
   token=data.access_token;expiry=Date.now()+Math.max(0,Number(data.expires_in||3600)-30)*1000;
   const m=await request('/rest/v1/astor_intake_members?select=user_id,role,active,reviewer_id&user_id=eq.'+encodeURIComponent(data.user.id));
   if(!Array.isArray(m)||m.length!==1||!m[0].active||!['patient','reviewer'].includes(m[0].role))throw Error('Tu cuenta no está habilitada para este piloto.');
   member=m[0];$('login').hidden=true;$('portal').hidden=false;$('logout').hidden=false;$('patient').hidden=member.role!=='patient';$('reviewer').hidden=member.role!=='reviewer';$('roleLabel').textContent=member.role==='patient'?'Paciente de prueba':'Profesional de prueba';$('portalTitle').textContent=member.role==='patient'?'Cotiza con tu orden':'Recepción de órdenes';touch();await load();message('Acceso autorizado.');
  }catch(err){clearSession(err.message);}
 });});
 $('logout').addEventListener('click',async()=>{const old=token;clearSession();if(old&&cfg)try{await fetch(cfg.supabaseUrl+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+old},cache:'no-store'});}catch{}});
 async function load(){
  if(member?.role==='patient'){
   admission=null;$('uploadForm').hidden=true;
   try{admission=await request('/rest/v1/rpc/astor_pilot_admission_status',{method:'POST',data:{}});}catch{}
   const allowed=admission?.canCreate===true;
   $('uploadForm').hidden=!allowed;
   $('admissionNotice').textContent=allowed?'Tu invitación está vigente.':admission?.accepting===true?'No tienes autorización para nuevas solicitudes. Puedes revisar las existentes.':'Recepción de nuevas solicitudes pausada. Conservas acceso a las existentes.';
  }
  const result=await request(table+'?select='+columns+'&order=created_at.desc&limit=100');if(!Array.isArray(result))throw Error('No se pudieron consultar las solicitudes.');rows=result;render();}
 $('refresh').addEventListener('click',()=>run(async()=>{closeReview();await load();message('Solicitudes actualizadas.');}));
 function render(){
  const target=$(member.role==='patient'?'myRows':'reviewRows');target.replaceChildren();
  if(!rows.length){target.append(el('p',member.role==='patient'?'Aún no tienes solicitudes.':'No hay órdenes asignadas.','subtle'));return;}
  for(const r of rows){
   const card=el('article','','row'),info=el('div',''),controls=el('div','','actions');
   info.append(el('strong','Orden '+String(r.id).slice(0,8)),el('small',sites[r.site]||'Sede por confirmar'),el('span',labels[r.status]||'Estado no reconocido','pill'));
   if(member.role==='patient'&&r.status==='draft'){
    const resume=el('button','Enviar documento ya adjuntado');resume.addEventListener('click',()=>run(async()=>{await transition(r,'submitted');await load();message('Orden enviada a revisión.');}));
    const retry=el('button','Retomar con archivo');retry.addEventListener('click',()=>run(async()=>{
     const f=$('file').files[0];if(!f)throw Error('Selecciona el archivo en el formulario superior y vuelve a pulsar Retomar.');
     if(!$('consent').checked)throw Error('Confirma que es un archivo ficticio.');
     const meta=await inspectFile(f);if(meta.extension!==r.extension)throw Error('El borrador requiere el mismo formato. Si cambias el tipo, crea una nueva solicitud.');
     await upload(r,f);await transition(r,'submitted');clearPreview();$('uploadForm').reset();await load();message('Orden enviada a revisión.');
    }));controls.append(resume,retry);
   }
   if(member.role==='reviewer'){
    const open=el('button','Abrir documento');open.addEventListener('click',()=>run(()=>openReview(r)));controls.append(open);
   }
   card.append(info,controls);target.append(card);
  }
 }
 async function transition(row,to){
  if(!canTransition(member.role,row.status,to))throw Error('Transición no autorizada.');
  const result=await request(table+'?id=eq.'+encodeURIComponent(row.id)+'&version=eq.'+encodeURIComponent(row.version),{method:'PATCH',data:{status:to},prefer:'return=representation'});
  if(!Array.isArray(result)||result.length!==1||result[0].status!==to)throw Error('La solicitud cambió. Actualiza antes de intentar nuevamente.');
 }
 async function upload(row,file){await request('/storage/v1/object/'+bucket+'/'+pathFor(row),{method:'POST',raw:file});}
 $('file').addEventListener('change',async()=>{clearPreview();const f=$('file').files[0],stamp=epoch;if(!f)return;try{const meta=await inspectFile(f);if(stamp!==epoch||$('file').files[0]!==f)return;if(meta.mime.startsWith('image/')){localURL=URL.createObjectURL(f);$('previewImage').src=localURL;$('localPreview').hidden=false;}}catch(e){if(stamp===epoch){$('file').value='';message(e.message,true);}}});
 $('uploadForm').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
  if(member?.role!=='patient'||admission?.canCreate!==true)throw Error('Recepción no habilitada para nuevas solicitudes. Actualiza el estado.');
  const stamp=epoch,f=$('file').files[0],meta=await inspectFile(f),payload=createPayload(member,$('site').value,meta.extension,$('consent').checked);
  message('Creando solicitud…');
  const result=await request(table,{method:'POST',data:payload,prefer:'return=representation'});
  if(!Array.isArray(result)||result.length!==1||result[0].status!=='draft')throw Error('No se pudo identificar el borrador. Actualiza las solicitudes.');
  const row=result[0];
  try{message('Adjuntando documento…');await upload(row,f);await transition(row,'submitted');clearPreview();$('uploadForm').reset();await load();message('Orden enviada. No necesitas completar la ficha clínica para esta etapa.');}
  catch(e){if(member&&stamp===epoch){await load().catch(()=>{});throw Error('La orden pudo quedar como borrador. Actualiza y usa Retomar o Enviar documento ya adjuntado.');}throw e;}
 });});
 async function openReview(row){
  if(member?.role!=='reviewer'||row.status==='draft')throw Error('Orden no disponible.');
  closeReview();const stamp=epoch;message('Abriendo documento privado…');
  const file=await request('/storage/v1/object/authenticated/'+bucket+'/'+pathFor(row),{blob:true});
  const meta=await inspectFile(file);if(meta.extension!==row.extension)throw Error('El formato recibido no coincide.');
  reviewURL=URL.createObjectURL(file);active=row;$('referenceLabel').textContent='Orden '+row.id.slice(0,8)+' · '+(sites[row.site]||'Sede por confirmar');
  if(meta.mime.startsWith('image/')){const img=$('reviewImage');img.src=reviewURL;$('reviewImageWrap').hidden=false;try{if(typeof img.decode==='function'){await img.decode();if(!img.naturalWidth)throw Error('Imagen no legible');}}catch{if(stamp===epoch)closeReview();throw Error('No se pudo mostrar la imagen. Solicita otro documento.');}if(stamp!==epoch||active!==row)throw Error('La sesión cambió.');reviewed=true;}
  else {$('download').hidden=false;}
  $('reviewPanel').hidden=false;$('ocrPanel').hidden=row.status!=='submitted'||!cfg?.allowOCR;$('reviewConfirm').disabled=row.status!=='submitted';$('read').hidden=row.status!=='submitted';$('clarify').hidden=row.status!=='submitted';message('Documento disponible para revisión.');$('reviewPanel').scrollIntoView({behavior:'smooth',block:'start'});
 }
 $('download').addEventListener('click',()=>{if(!reviewURL||!active||!member)return;const a=document.createElement('a');a.href=reviewURL;a.download='orden-prueba.pdf';a.click();reviewed=true;});
 $('closeReview').addEventListener('click',closeReview);
 for(const [id,to] of [['read','read'],['clarify','clarify']])$(id).addEventListener('click',()=>run(async()=>{if(!active||!reviewed||!$('reviewConfirm').checked)throw Error('Abre y verifica el documento antes de registrar la revisión.');await transition(active,to);closeReview();await load();message('Revisión registrada. No autoriza cobros ni fabricación.');}));
 $('ocr').addEventListener('click',()=>run(async()=>{
  if(!cfg?.allowOCR)throw Error('El reconocimiento automático está desactivado en el piloto.');
  if(!active||active.status!=='submitted')throw Error('Orden no disponible.');
  ocrPending=null;$('ocrConfirmWrap').hidden=true;$('ocrConfirm').checked=false;$('ocrQuote').hidden=true;$('ocrQuoteInfo').textContent='';$('ocrInfo').textContent='Leyendo orden ficticia…';
  try{const b=await request('/functions/v1/astor-ocr-pilot',{method:'POST',data:{requestId:active.id}});if(b?.source!=='openai')throw Error('Respuesta de IA no confirmada.');
   const x=b.extraction,r=b.rx;
   const names={traditional:'Tradicional',heel_lift_only:'Realce independiente',generic_insole:'Genérica',both:'Ambos',left:'Izquierdo',right:'Derecho'};
   $('ocrInfo').textContent=(x?'Indicación: '+(names[x.kind]||'Pendiente')+' · Lado: '+(names[x.side]||'Pendiente')+' · Cantidad: '+(x.quantity??'Pendiente')+' · Altura: '+(x.heightValue??'No indicada')+' '+(x.heightUnit??'')+'. ':'')+(b.reason||'Verifica la lectura antes de consultar.');
   const valid=r&&((b.fixture==='par'&&r.kind==='traditional'&&r.side==='both'&&r.quantity===2&&r.heightMm===null)||(b.fixture==='realce'&&r.kind==='heel_lift_only'&&r.side==='right'&&r.quantity===1&&r.heightMm===15));
   if(b.status==='needs_confirmation'&&valid){ocrPending=r;$('ocrConfirmWrap').hidden=false;$('ocrQuote').hidden=false;}else if(b.status==='needs_confirmation')$('ocrInfo').textContent+=' Lectura discrepante del ejemplo; consulta bloqueada.';
  }catch(e){$('ocrInfo').textContent=e.message;throw e;}
 }));
 $('ocrConfirm').addEventListener('change',()=>{$('ocrQuote').disabled=!ocrPending||!$('ocrConfirm').checked;});
 $('ocrQuote').addEventListener('click',()=>run(async()=>{if(!ocrPending||!$('ocrConfirm').checked)throw Error('Verifica el documento.');const b=await request('/rest/v1/rpc/astor_prescription_reference',{method:'POST',data:{p_rx:ocrPending}});$('ocrQuoteInfo').textContent=b?.status==='reference'?b.productName+' · '+new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(b.amountCLP)+' · Referencia interna, impuestos y envío por confirmar.':b?.reason||'Sin coincidencia.';}));
 window.addEventListener('pagehide',()=>clearSession());
})();

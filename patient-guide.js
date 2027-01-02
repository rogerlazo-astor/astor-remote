/* Guided patient interface; shares the original case model. UI guidance is not clinical authorization. */
(()=>{
'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const demo=window.ASTOR_DEMO_ONLY===true;
const steps=[
 {id:'ficha',group:[0],title:'Cuéntanos quién eres',desc:'Completa tus datos de contacto. Si un campo no aplica, puedes dejarlo vacío.'},
 {id:'ficha',group:[1],title:'¿Dónde recibiremos tu pedido?',desc:'Indica tu dirección y ciudad de envío. Nuestro equipo confirmará el despacho contigo.'},
 {id:'ficha',group:[2,3,4],title:'Conozcamos tus necesidades',desc:'Cuéntanos tu actividad, tu objetivo y el motivo de la consulta. No necesitas saber términos médicos.'},
 {id:'consentimiento',title:'Lee y revisa las autorizaciones',desc:'Antes de enviar tus antecedentes, conoce el alcance de la atención remota y el uso de tus datos.'},
 {id:'evaluacion',title:'¿Cómo se sienten tus pies?',desc:'Marca lo que corresponda y explica si hay molestias, antecedentes o dificultades para caminar.'},
 {id:'imagenes',title:'Tu orden y tus fotografías',desc:'Te mostraremos exactamente cómo fotografiar cada pie.'},
 {id:'postura',title:'Registra tu postura',desc:'Si puedes mantenerte de pie con seguridad, pide ayuda a otra persona para tomar las fotos.'},
 {id:'marcha',title:'Graba cómo caminas',desc:'Usa un espacio despejado y pide ayuda. Si no puedes caminar con seguridad, no intentes grabar el video.'},
 {id:'medidas',title:'Midamos los dos pies',desc:'Con una regla, mide desde el talón hasta el dedo más largo y el ancho del antepié. El profesional verificará las medidas.'},
 {id:'patient-review',title:'Revisa antes de terminar',desc:'Comprueba los datos y los archivos. Nada pasa a fabricación sin revisión profesional.'}
];
const photos=[
 ['dorsal','Desde arriba','Apoya el pie en el suelo. Toma la foto desde arriba, sin inclinación, con una regla al lado en el mismo plano. Deben verse el talón y todos los dedos.'],
 ['plantar','La planta del pie','Siéntate de forma estable. Pide ayuda para fotografiar la planta completa, desde el talón hasta los dedos. No apoyes el peso sobre el teléfono.'],
 ['medial','El lado interno','Con el pie apoyado, fotografía el lado del dedo gordo y del arco interno. La cámara debe estar a la altura del pie.'],
 ['lateral','El lado externo','Fotografía el lado del dedo pequeño, con el talón y los dedos completos. Mantén la cámara a la altura del pie.'],
 ['posterior','El talón desde atrás','Con el pie apoyado, toma la foto desde atrás. Debe verse todo el talón y la parte inferior del tobillo.']
];
const postures=[
 ['front','De frente','Pide a alguien que te fotografíe de frente, con los pies y el cuerpo completos. Mantente en una posición cómoda.','postureFront'],
 ['back','De espalda','Gira para quedar de espalda a la cámara, de forma estable, con ambos talones visibles.','postureBack'],
 ['right','De lado derecho','Muestra tu lado derecho a la cámara, con todo el cuerpo visible.','postureRight'],
 ['left','De lado izquierdo','Muestra tu lado izquierdo a la cámara, con todo el cuerpo visible.','postureLeft']
];
let step=0,photoIndex=-1,postureIndex=0,lastId='',lastSection='',moving=false,special=false;
const simulations=new Set();
const active=()=>typeof activeRecord==='function'?activeRecord():null;
const section=()=>$('.main-panel > .view.active-view')?.id||'inicio';
const isPatient=()=>document.body.classList.contains('patient-mode');
const hide=(el,value)=>el?.classList.toggle('pg-step-hidden',Boolean(value));
const photoCards=()=>$$('#footPhotoGrid .upload-card');
const postureCards=()=>$$('#postura .upload-grid .upload-card');
const docs=()=>$$('#imagenes > .upload-grid');
const currentPhoto=()=>photoCards()[photoIndex];
const currentPosture=()=>postureCards()[postureIndex];
function button(label,cls,cb){const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.addEventListener('click',cb);return b;}
function makeReference(angle,label){const img=document.createElement('div');img.className='pg-ref-photo';img.dataset.angle=angle;img.setAttribute('role','img');img.setAttribute('aria-label','Referencia fotográfica ilustrativa: '+label);return img;}
function markStaff(name){const label=$('[name="'+name+'"]')?.closest('label');if(label)label.classList.add('pg-staff-only');}
function setupStaff(){
 ['carePath','leadSource','leadFollowUpDate','leadLastContactDate','leadOwner','commercialClosed','leadNotes','carrier','trackingCode','bmiValue','bmiClassification','manufacturingNotes','medicalIndication','evaluationNotes','posturalNotes','gaitNotes','leftArch','rightArch'].forEach(markStaff);
 $$('#evaluacion fieldset').at(-1)?.classList.add('pg-staff-only');
 $$('#medidas fieldset').at(-1)?.classList.add('pg-staff-only');
 $$('#postura > fieldset').forEach(x=>x.classList.add('pg-staff-only'));
 $('#copyLeftToRight')?.classList.add('pg-staff-only');
 // Simplify wording without changing field names or clinical record schema.
 for(const [name,label] of [['diagnosis','Cuéntanos qué te pasa o por qué necesitas plantillas'],['leftMttWidthCm','Ancho del antepié (cm)'],['rightMttWidthCm','Ancho del antepié (cm)'],['leftLengthCm','Largo del pie (cm)'],['rightLengthCm','Largo del pie (cm)'],['leftHeelWidthCm','Ancho del talón (cm, si lo conoces)'],['rightHeelWidthCm','Ancho del talón (cm, si lo conoces)']]){
  const input=$('[name="'+name+'"]');if(!input)continue;
  const text=Array.from(input.closest('label').childNodes).find(n=>n.nodeType===3&&n.textContent.trim());if(text)text.textContent=label+' ';
 }
}
function attachCapture(card,key,angle,label,instructions){
 if(!card||card.dataset.pgReady)return;
 const input=card.querySelector('input[type=file]'),preview=card.querySelector('.preview-zone');
 if(!input||!preview)return;
 card.dataset.pgReady='yes';card.dataset.pgKey=key;card.dataset.pgAngle=angle;
 const tip=document.createElement('p');tip.className='pg-capture-tip';tip.textContent=instructions;
 const grid=document.createElement('div');grid.className='pg-capture-grid';
 const example=document.createElement('div');example.className='pg-capture-box';
 const refLabel=document.createElement('div');refLabel.className='pg-capture-label';refLabel.textContent='Así debe verse';
 const note=document.createElement('p');note.className='pg-reference-note';note.textContent='Imagen generada para mostrar la posición; no es una fotografía clínica.';
 example.append(refLabel,makeReference(angle,label),note);
 const taken=document.createElement('div');taken.className='pg-capture-box';
 const capturedLabel=document.createElement('div');capturedLabel.className='pg-capture-label';capturedLabel.textContent=demo?'Tu foto de prueba':'Tu fotografía';
 taken.append(capturedLabel,preview);grid.append(example,taken);
 const actions=document.createElement('div');actions.className='pg-capture-actions';
 const status=document.createElement('p');status.className='pg-capture-status';status.setAttribute('role','status');
 input.classList.add('pg-native-input');
 const camera=button(demo?'Probar con imagen de ejemplo':'Tomar foto','pg-primary',()=>{
   if(demo){simulations.add(key);refreshCard(card);refreshFooter();return;}
   input.click();
 });camera.dataset.pgCamera='yes';actions.append(camera);
 if(demo){actions.append(button('Repetir prueba','pg-secondary',()=>{simulations.delete(key);refreshCard(card);refreshFooter();}));}
 else{
   const gallery=document.createElement('input');gallery.type='file';gallery.accept='image/*';gallery.className='pg-native-input pg-patient-only';gallery.setAttribute('aria-label','Elegir fotografía de galería');
   gallery.addEventListener('change',async()=>{const f=gallery.files?.[0];if(f)await handleFile(key,f);if(key.startsWith('posture'))renderPreview(preview,active()?.files?.[key]);gallery.value='';refreshCard(card);refreshFooter();});
   actions.append(button('Elegir de galería','pg-secondary',()=>gallery.click()));card.append(gallery);
 }
 card.append(tip,grid,actions,status);
 refreshCard(card);
}
function refreshCard(card){
 const key=card?.dataset.pgKey,angle=card?.dataset.pgAngle;if(!key)return;
 const preview=card.querySelector('.preview-zone'),status=card.querySelector('.pg-capture-status'),camera=card.querySelector('[data-pg-camera]');
 const actual=Boolean(active()?.files?.[key]?.blob);
 const simulated=demo&&simulations.has(key);
 preview.classList.toggle('pg-simulated',simulated&&!actual);
 if(simulated&&!actual){
  if(!preview.querySelector('.pg-ref-photo'))preview.replaceChildren(makeReference(angle,'muestra de prueba, no es tu pie'));
 }else if(!actual){
  if(!preview.querySelector('.pg-empty-camera')){
   const empty=document.createElement('div');empty.className='pg-empty-camera';const icon=document.createElement('b');icon.setAttribute('aria-hidden','true');icon.textContent='▣';const text=document.createElement('span');text.textContent=demo?'Aquí verás la muestra de prueba':'Aquí aparecerá tu propia foto';empty.append(icon,text);preview.replaceChildren(empty);
  }
 }else if(!preview.querySelector('img'))renderPreview(preview,active().files[key]);
 status.classList.toggle('has-photo',actual||simulated);
 status.textContent=actual?'Foto recibida; comprueba que esté completa y nítida. Puedes repetirla.':simulated?'✓ Prueba visual completada. No se guardó una fotografía clínica.':'Aún no hay una foto. Sigue el ejemplo y revisa antes de continuar.';
 camera.textContent=demo?(simulated?'Usar ejemplo otra vez':'Probar con imagen de ejemplo'):(actual?'Volver a tomar foto':'Tomar foto');
}
function setupPhotos(){
 photoCards().forEach((card,i)=>{
  const [angle,label,info]=photos[i%5];
  attachCapture(card,card.dataset.fileKey,angle,label,info+' Usa buena luz.');
 });
 postureCards().forEach((card,i)=>{const [angle,label,info,key]=postures[i];attachCapture(card,key,angle,label,info);});
}
function setupGuidance(){
 if($('#pgMeasureHelper'))return;
 setupStaff();
 const h=document.createElement('div');h.id='pgMeasureHelper';h.className='pg-measure-helper pg-patient-only';
 const copy=document.createElement('div');const title=document.createElement('h3');title.textContent='Usa una referencia conocida';const para=document.createElement('p');para.textContent='Apoya el pie y la regla en el mismo plano. Fotografía desde arriba, sin inclinar el teléfono. Si no puedes medir, deja el dato pendiente.';copy.append(title,para,button('Medir usando una fotografía','pg-primary',()=>{special=true;navigate('medir-foto');refresh(true);}));
 h.append(makeReference('measure','pie y regla en el mismo plano'),copy);$('#medidas').prepend(h);
 const store=document.createElement('div');store.className='pg-stored-photo';const lab=document.createElement('label');lab.textContent='Usar una foto que ya tomaste';const select=document.createElement('select');select.id='pgStoredPhoto';select.setAttribute('aria-label','Elegir fotografía del caso');lab.append(select);
 const load=button('Cargar mi foto','pg-secondary',()=>{const key=select.value,record=active(),blob=record?.files?.[key]?.blob;if(!blob)return;loadPhotoMeasure(blob,{side:key.startsWith('left')?'left':'right',view:key.endsWith('Dorsal')?'dorsal':'plantar',source:'foto guardada · '+key});});
 load.id='pgLoadStored';store.append(lab,load);$('.measure-photo-main').prepend(store);
 const quick=document.createElement('div');quick.className='pg-measure-quick pg-patient-only';const qs=document.createElement('p');qs.id='pgQuickStatus';qs.textContent='Primero carga tu fotografía. Usa una referencia de longitud conocida.';
 const bs=document.createElement('div');bs.className='pg-measure-buttons';
 for(const [txt,id] of [['1. Referencia','setCalibrationMode'],['2. Largo','setLengthMode'],['3. Ancho','setWidthMode']])bs.append(button(txt,'pg-secondary',()=>{document.getElementById(id).click();}));
 quick.append(qs,bs,button('Deshacer último punto','pg-measure-undo',()=>$('#undoPhotoPoint').click()));
 $('#photoMeasureStage').before(quick);
 const status=$('#calibrationStatus');new MutationObserver(()=>{qs.textContent=status.textContent;}).observe(status,{childList:true,subtree:true,characterData:true});
 
 const gait=document.createElement('div');gait.className='pg-measure-helper pg-patient-only';const gc=document.createElement('div');const gt=document.createElement('h3');gt.textContent='Camina a tu ritmo habitual';const gp=document.createElement('p');gp.textContent='Otra persona sostiene el teléfono a baja altura, mostrando las rodillas y ambos pies. Graba ida y vuelta en un espacio libre de obstáculos.';gc.append(gt,gp);gait.append(makeReference('gait','vista baja de una persona caminando'),gc);$('#marcha').prepend(gait);
 const videoInput=$('#gaitVideoInput');const videoPreview=$('#gaitVideoPreview');if(videoInput&&videoPreview){
  videoInput.classList.add('pg-native-input');
  const actions=document.createElement('div');actions.className='pg-capture-actions pg-patient-only';
  actions.append(button(demo?'Simular video de marcha':'Grabar video','pg-primary',()=>{if(demo){simulations.add('gaitVideo');refreshGait();refreshFooter();}else videoInput.click();}));
  if(!demo){const g=document.createElement('input');g.type='file';g.accept='video/*';g.className='pg-native-input pg-patient-only';g.addEventListener('change',async()=>{await handleFile('gaitVideo',g.files?.[0]);g.value='';refreshGait();});actions.append(button('Elegir video','pg-secondary',()=>g.click()));videoInput.after(g);}
  else actions.append(button('Repetir prueba','pg-secondary',()=>{simulations.delete('gaitVideo');refreshGait();refreshFooter();}));
  videoInput.after(actions);
 }
}
function refreshGait(){if(!demo)return;const p=$('#gaitVideoPreview');if(simulations.has('gaitVideo')){p.textContent='✓ Prueba de video completada. No se guardó ni se grabó un video real.';}else if(!active()?.files?.gaitVideo){p.textContent='Aquí aparecerá tu video.';}}
function refreshStored(){
 const sel=$('#pgStoredPhoto');if(!sel)return;
 const files=active()?.files||{},keys=['leftDorsal','leftPlantar','rightDorsal','rightPlantar'].filter(k=>files[k]?.blob instanceof Blob),prior=sel.value;
 sel.replaceChildren();
 const placeholder=new Option(keys.length?'Elige una imagen':'Aún no hay fotografías del pie','');sel.add(placeholder);
 for(const key of keys)sel.add(new Option((key.startsWith('left')?'Pie izquierdo':'Pie derecho')+' · '+(key.endsWith('Dorsal')?'desde arriba':'planta'),key));
 sel.value=keys.includes(prior)?prior:'';
 $('#pgLoadStored').disabled=demo||!sel.value;sel.onchange=()=>$('#pgLoadStored').disabled=demo||!sel.value;
}
function refreshReview(){
 const r=active(),f=r?.fields||{},c=r?.checks||{},files=r?.files||{};
 const photoCount=photoCards().filter(x=>files[x.dataset.pgKey]?.blob).length;const sampleCount=photoCards().filter(x=>simulations.has(x.dataset.pgKey)).length;
 const postureCount=postureCards().filter(x=>files[x.dataset.pgKey]?.blob).length;const ps=postureCards().filter(x=>simulations.has(x.dataset.pgKey)).length;
 const rows=[
 ['Datos de contacto',f.fullName&&f.phone&&f.city?'Registrados':'Pendientes',Boolean(f.fullName&&f.phone&&f.city)],
 ['Motivo de consulta',f.diagnosis?'Registrado':'Pendiente',Boolean(f.diagnosis)],
 ['Consentimiento',c.consentTerms&&c.consentHealthData&&c.consentPhotosVideos&&c.consentRemoteEvaluation&&c.consentCommunication&&f.consentSignerName&&f.consentDate?'Registrado':'Pendiente',Boolean(c.consentTerms&&c.consentHealthData&&c.consentPhotosVideos&&c.consentRemoteEvaluation&&c.consentCommunication&&f.consentSignerName&&f.consentDate)],
 ['Orden médica',r?.fields.carePath==='prescription'?(files.prescription?'Adjuntada':'Pendiente'):'Opcional',r?.fields.carePath!=='prescription'||Boolean(files.prescription)],
 ['Fotos de los pies',photoCount+' / 10 reales'+(demo&&sampleCount?' · '+sampleCount+' pruebas':''),photoCount===10],
 ['Postura',postureCount+' / 4 reales'+(demo&&ps?' · '+ps+' pruebas':''),postureCount===4],
 ['Marcha',files.gaitVideo?'Adjuntada':simulations.has('gaitVideo')?'Prueba visual, sin video':'Pendiente',Boolean(files.gaitVideo)],
 ['Medidas',window.ASTOR_MEASURE.isVerified(r)?'Verificadas (piloto local)':f.leftLengthCm&&f.rightLengthCm&&f.leftMttWidthCm&&f.rightMttWidthCm?'Anotadas · por verificar':Object.keys(r?.measurementEstimates||{}).length?'Estimaciones fotográficas · por verificar':'Pendientes',Boolean(window.ASTOR_MEASURE.isVerified(r))]
 ];
 const root=$('#pgReviewCards');root.replaceChildren();for(const [title,value,ok] of rows){const row=document.createElement('div');row.className='pg-review-row'+(ok?' is-complete':'');const b=document.createElement('strong');b.textContent=title;const v=document.createElement('span');v.textContent=(ok?'✓ ':'')+value;row.append(b,v);root.append(row);}
 $('#pgReviewMissing').textContent=demo?'Prueba de interfaz: las muestras no son fotos clínicas. Ningún archivo se ha enviado a ASTOR.':'El envío no está habilitado durante el piloto. Si faltan antecedentes, vuelve al paso correspondiente para completarlos.';
}
function refreshFooter(){
 if(!isPatient()||section()==='inicio')return;
 let next='Continuar';
 const r=active();
 if(special)next='Volver a mis medidas';
 else if(step===5&&photoIndex>=0){const key=currentPhoto()?.dataset.pgKey;next=(r?.files?.[key]?.blob||simulations.has(key))?'Continuar':'Dejar pendiente';}
 else if(step===6){const key=currentPosture()?.dataset.pgKey;next=(r?.files?.[key]?.blob||simulations.has(key))?'Continuar':'Dejar pendiente';}
 else if(step===9)next='Terminar demostración';
 $('#pgNext').textContent=next+(step===9?'':' →');
 $('#pgNext').classList.toggle('pg-primary',next!=='Dejar pendiente');$('#pgNext').classList.toggle('pg-secondary',next==='Dejar pendiente');
}
function navigate(id){moving=true;$('.nav-item[data-section="'+id+'"]')?.click();moving=false;}
function refresh(focus=false){
 if(!isPatient()){restoreCards();$('#patientProgress').hidden=true;$('#patientFooter').hidden=true;lastSection=section();if(lastSection==='medir-foto')refreshStored();return;}
 const id=section();if(id==='inicio'){$('#patientProgress').hidden=true;$('#patientFooter').hidden=true;lastSection=id;return;}
 if(id==='ficha'&&lastSection==='inicio'&&step!==0)step=0;
 if(!special&&id!==steps[step]?.id){const at=steps.findIndex(s=>s.id===id);if(at>=0)step=at;else{special=id==='medir-foto';if(!special){navigate('inicio');return refresh(false);}}}
 setupGuidance();setupPhotos();
 // Clear only the guide's own visibility classes, never the application's own hidden attributes.
 restoreCards();
 const s=steps[step];let title=s.title,desc=s.desc,label='Paso '+(step+1)+' de '+steps.length,note='';
 if(special){title='Medición desde fotografía';desc='Elige el pie y una foto desde arriba. Verifica una referencia conocida en el mismo plano; marca referencia, largo y ancho. Solo se guarda una estimación, nunca una medida verificada.';refreshStored();}
 else if(id==='ficha'){const groups=$$('#recordForm > fieldset');groups.forEach((x,i)=>hide(x,!s.group.includes(i)));}
 else if(id==='imagenes'){
  if(photoIndex<0){
   hide($('#footPhotoGrid'),true);title=active()?.fields?.carePath==='prescription'?'Adjunta tu orden médica':'¿Tienes estudios anteriores?';
   desc=active()?.fields?.carePath==='prescription'?'Puedes fotografiar la orden o elegir su PDF. Debe verse completa y legible.':'Si tienes una radiografía o un informe, puedes adjuntarlo. No ingreses contraseñas de portales médicos.';
   if(active()?.fields?.carePath!=='prescription')hide($('.prescription-card'),true);
   if(demo)note='En esta demostración no se pueden subir órdenes ni estudios reales.';
  }else{
   docs().forEach(x=>hide(x,true));photoCards().forEach((x,i)=>hide(x,i!==photoIndex));
   const [angle,labelText,info]=photos[photoIndex%5];title=(photoIndex<5?'Pie izquierdo':'Pie derecho')+' · '+labelText;desc=info;
   label+=' · Foto '+(photoIndex+1)+' de 10';
  }
 }
 else if(id==='postura'){
  postureCards().forEach((x,i)=>hide(x,i!==postureIndex));const meta=postures[postureIndex];title='Postura · '+meta[1];desc=meta[2];label+=' · Foto '+(postureIndex+1)+' de 4';
 }
 else if(id==='marcha')refreshGait();
 else if(id==='patient-review')refreshReview();
 $('#patientProgress').hidden=false;$('#patientFooter').hidden=false;$('#pgStepLabel').textContent=label;
 const percent=Math.round((step+1)*100/steps.length);$('#pgPercent').textContent=percent+'% del recorrido';$('#pgProgressFill').style.width=percent+'%';$('#pgProgressBar').setAttribute('aria-valuenow',percent);
 $('#pgTitle').textContent=title;$('#pgDescription').textContent=desc;$('#pgNotice').hidden=!note;$('#pgNotice').textContent=note;
 [...photoCards(),...postureCards()].forEach(refreshCard);refreshFooter();lastSection=id;
 if(focus){window.scrollTo({top:0,behavior:'instant'});$('#pgTitle').focus({preventScroll:true});}
}
function restoreCards(){$$('.pg-step-hidden').forEach(x=>x.classList.remove('pg-step-hidden'));}
function go(index){
 special=false;step=Math.max(0,Math.min(steps.length-1,index));
 if(step===5)photoIndex=-1;if(step===6)postureIndex=0;
 navigate(steps[step].id);refresh(true);
}
function next(){
 if(special){special=false;go(8);return;}
 if(step===5&&photoIndex<9){photoIndex++;refresh(true);return;}
 if(step===6&&postureIndex<3){postureIndex++;refresh(true);return;}
 if(step===steps.length-1){navigate('inicio');step=0;lastSection='inicio';refresh();window.scrollTo({top:0,behavior:'instant'});return;}
 go(step+1);
}
function back(){
 if(special){special=false;go(8);return;}
 if(step===5&&photoIndex>=0){photoIndex--;refresh(true);return;}
 if(step===6&&postureIndex>0){postureIndex--;refresh(true);return;}
 if(step===0){navigate('inicio');refresh();window.scrollTo({top:0,behavior:'instant'});return;}
 const previous=step-1;go(previous);if(previous===5){photoIndex=9;refresh(true);}if(previous===6){postureIndex=3;refresh(true);}
}
$('#pgChoosePath')?.addEventListener('click',()=>$('.patient-choice-title')?.scrollIntoView({behavior:'smooth',block:'start'}));
$('#pgNext').addEventListener('click',next);$('#pgBack').addEventListener('click',back);
$('#pgHome').addEventListener('click',()=>{document.body.classList.add('patient-mode');$('#pgModeSwitch').textContent='Panel del equipo ↗';step=0;special=false;navigate('inicio');refresh();window.scrollTo({top:0,behavior:'instant'});});
$('#pgModeSwitch').addEventListener('click',()=>{
 const patient=isPatient();document.body.classList.toggle('patient-mode',!patient);$('#pgModeSwitch').textContent=patient?'Guía del paciente ↗':'Panel del equipo ↗';
 restoreCards();simulations.clear();[...photoCards(),...postureCards()].forEach(refreshCard);refreshGait();special=false;step=0;navigate(patient?'panel-pro':'inicio');refresh();window.scrollTo({top:0,behavior:'instant'});
});
$('#pgSpeak').addEventListener('click',()=>{
 if(!('speechSynthesis' in window)){const n=$('#pgNotice');n.hidden=false;n.textContent='Tu navegador no tiene lectura de voz. Puedes seguir leyendo las instrucciones en pantalla.';return;}
 speechSynthesis.cancel();const u=new SpeechSynthesisUtterance($('#pgTitle').textContent+'. '+$('#pgDescription').textContent);u.lang='es-CL';u.rate=.85;u.onerror=()=>{const n=$('#pgNotice');n.hidden=false;n.textContent='No se pudo reproducir la voz en este dispositivo. Las instrucciones siguen disponibles en pantalla.';};speechSynthesis.speak(u);
});
for(const b of $$('[data-care-path]'))b.addEventListener('click',()=>{step=0;photoIndex=-1;postureIndex=0;special=false;simulations.clear();lastSection='inicio';});
let timer;
function onRecords(){
 const id=active()?.id||'';if(id!==lastId){lastId=id;simulations.clear();}clearTimeout(timer);
 timer=setTimeout(()=>{setupGuidance();setupPhotos();if(section()==='medir-foto')refreshStored();if(isPatient()){[...photoCards(),...postureCards()].forEach(refreshCard);refreshGait();if(special)refreshStored();if(section()==='patient-review')refreshReview();refreshFooter();}},40);
}
window.addEventListener('astor:records',onRecords);
const observer=new MutationObserver(()=>{const id=section();if(!moving&&id!==lastSection){lastSection=id;refresh(true);}});
$$('.main-panel > .view').forEach(x=>observer.observe(x,{attributes:true,attributeFilter:['class']}));
setupGuidance();setupPhotos();refresh();
})();

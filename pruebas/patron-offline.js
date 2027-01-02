(()=>{'use strict';
const $=id=>document.getElementById(id),measure=window.ASTOR_MEASURE,labels=['1/6 · Cruz roja superior: inicio de la referencia','2/6 · Cruz roja inferior: fin de la referencia','3/6 · Cruz azul superior: inicio del largo','4/6 · Cruz azul inferior: fin del largo','5/6 · Cruz verde izquierda: inicio del ancho','6/6 · Cruz verde derecha: fin del ancho'];
const patterns={A:{physical:null,trials:[]},B:{physical:null,trials:[]}},keys=['reference','actualLength','actualWidth'],checks=['qFull','qParallel','qCoplanar','qKnown'];
let img=null,url=null,points=[],result=null,digest=null,epoch=0,busy=false,zoom=0;
const seen=new Set(),round=n=>Math.round(n*100)/100,fmt=n=>Number(n).toLocaleString('es-CL',{minimumFractionDigits:2,maximumFractionDigits:2}),signed=n=>(n>0?'+':'')+fmt(n);
const state=() => patterns[$('pattern').value];
function values(){const [ref,l,w]=keys.map(k=>Number($(k).value));if(![ref,l,w].every(n=>Number.isFinite(n)&&n>=1&&n<=1000)||w>=l)return null;return {referenceMm:ref,lengthMm:l,widthMm:w};}
function message(el,msg,error=false){$(el).textContent=msg;$(el).classList.toggle('error',error);}
function physicalStatus(){const v=values();message('physicalStatus',state().trials.length?'Medidas físicas bloqueadas para que las repeticiones sean comparables.':v?'Medidas físicas registradas para la siguiente foto.':'Completa las tres medidas reales en milímetros.',!v);compute();}
function draw(){const c=$('canvas'),ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);if(!img)return;ctx.drawImage(img,0,0);const colors=['#d92132','#007b8b','#15952c'];for(let i=0;i<points.length;i++){const p=points[i],color=colors[Math.floor(i/2)],r=Math.max(4,c.width/100);ctx.lineWidth=Math.max(2,c.width/300);ctx.strokeStyle='#fff';ctx.fillStyle=color;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();ctx.stroke();if(i%2===1){ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(points[i-1].x,points[i-1].y);ctx.lineTo(p.x,p.y);ctx.stroke();}}}
function compute(){
 result=null;$('save').disabled=true;$('undo').disabled=!points.length;$('resetMarks').disabled=!points.length;
 if(!img)return;
 const g=$('markGuide');g.dataset.tone='';
 if(points.length!==6){g.textContent=labels[points.length];$('estimate').textContent='';return;}
 const v=values();if(!v){g.textContent='Completa las medidas físicas del papel.';g.dataset.tone='error';return;}
 const quality={full:$('qFull').checked,parallel:$('qParallel').checked,coplanar:$('qCoplanar').checked,known:$('qKnown').checked};
 if(!Object.values(quality).every(Boolean)){g.textContent='Confirma las cuatro condiciones de calidad del patrón.';g.dataset.tone='error';$('estimate').textContent='';return;}
 const e=measure.estimate({points:{calibration:points.slice(0,2),length:points.slice(2,4),width:points.slice(4,6)},imageWidth:img.naturalWidth,imageHeight:img.naturalHeight,referenceCm:v.referenceMm/10,view:'dorsal',side:$('pattern').value==='A'?'left':'right',widthKind:'mtt',quality});
 if(!e.ok){g.textContent=e.reason;g.dataset.tone='error';$('estimate').textContent='';return;}
 const l=e.lengthCm*10,w=e.widthCm*10,dl=l-v.lengthMm,dw=w-v.widthMm;
 result={estimate:e,physical:v,lengthEstimateMm:round(l),widthEstimateMm:round(w),lengthErrorMm:round(dl),widthErrorMm:round(dw),lengthAbsErrorMm:round(Math.abs(dl)),widthAbsErrorMm:round(Math.abs(dw))};
 g.textContent='6 marcas completas · compara con la regla.';
 $('estimate').textContent='Estimación: '+fmt(l)+' × '+fmt(w)+' mm. Error (estimado − real): largo '+signed(dl)+' mm, ancho '+signed(dw)+' mm.';
 $('save').disabled=busy||state().trials.length>=3||!digest||seen.has(digest);
}
function clearPhoto(){epoch++;busy=false;if(url)URL.revokeObjectURL(url);img=null;url=null;points=[];result=null;digest=null;zoom=0;const c=$('canvas');c.width=1;c.height=1;c.className='';$('zoom').textContent='Acercar 1×';for(const k of checks)$(k).checked=false;$('camera').value='';$('gallery').value='';$('qualityPanel').hidden=true;$('marksPanel').hidden=true;$('save').disabled=true;message('fileStatus','Sin foto. JPG o PNG, hasta 10 MB.');}
async function fileKey(f,bytes){if(globalThis.crypto?.subtle){const hash=await crypto.subtle.digest('SHA-256',bytes);return 'sha:'+Array.from(new Uint8Array(hash)).map(n=>n.toString(16).padStart(2,'0')).join('');}
 // Offline viewers may not provide WebCrypto; do not claim byte-level duplicate detection.
 return 'meta:'+f.name+'|'+f.size+'|'+f.lastModified;
}
async function loadFile(f){
 if(!f)return;clearPhoto();const stamp=epoch;busy=true;
 try{
  if(!values())throw Error('Primero mide el patrón con una regla e introduce los milímetros.');
  if(state().trials.length>=3)throw Error('Este patrón ya tiene tres repeticiones. Selecciona el otro.');
  if(f.size<8||f.size>10485760||!['image/jpeg','image/png'].includes(f.type))throw Error('Usa JPG o PNG de hasta 10 MB.');
  const bytes=await f.arrayBuffer();const h=new Uint8Array(bytes,0,8),valid=f.type==='image/png'?h.join(',')==='137,80,78,71,13,10,26,10':h[0]===255&&h[1]===216&&h[2]===255;
  if(!valid)throw Error('El archivo no es una imagen JPG o PNG válida.');
  const key=await fileKey(f,bytes);if(stamp!==epoch)return;if(seen.has(key))throw Error('Ya registraste esta misma foto. Toma otra.');
  const candidate=new Image(),u=URL.createObjectURL(f);try{candidate.src=u;await candidate.decode();if(stamp!==epoch){URL.revokeObjectURL(u);return;}if(!candidate.naturalWidth||candidate.naturalWidth>6000||candidate.naturalHeight>6000)throw Error('Imagen fuera del tamaño del ensayo; usa resolución ≤6000 px por lado.');
   img=candidate;url=u;digest=key;const c=$('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;$('qualityPanel').hidden=false;$('marksPanel').hidden=false;draw();message('fileStatus','Foto cargada localmente. No se enviará. '+(key.startsWith('meta:')?'Este navegador solo detecta repeticiones por datos del archivo; confirma fotos independientes.':''));
  }catch(e){URL.revokeObjectURL(u);throw e;}
 }catch(e){if(stamp===epoch)message('fileStatus',e.message,true);}finally{if(stamp===epoch){busy=false;compute();}}
}
function bindPattern(){
 clearPhoto();const v=state().physical;for(const [idx,k] of keys.entries()){$(k).value=v?[v.referenceMm,v.lengthMm,v.widthMm][idx]:'';$(k).disabled=state().trials.length>0;}
 physicalStatus();render();
}
for(const k of checks)$(k).addEventListener('change',compute);
for(const k of keys)$(k).addEventListener('input',()=>{if(!state().trials.length){state().physical=values();physicalStatus();}});
$('pattern').addEventListener('change',bindPattern);
for(const k of ['camera','gallery'])$(k).addEventListener('change',e=>loadFile(e.target.files?.[0]));
$('canvas').addEventListener('click',e=>{if(!img||busy||points.length>=6)return;const c=e.currentTarget,r=c.getBoundingClientRect(),p={x:(e.clientX-r.left)*c.width/r.width,y:(e.clientY-r.top)*c.height/r.height};if(!measure.pointInImage(p,c.width,c.height))return;points.push(p);draw();compute();});
$('zoom').addEventListener('click',()=>{zoom=(zoom+1)%3;$('canvas').className=['','zoom15','zoom2'][zoom];$('zoom').textContent=['Acercar 1×','Acercar 1,5×','Acercar 2×'][zoom];});
$('undo').addEventListener('click',()=>{points.pop();draw();compute();});
$('resetMarks').addEventListener('click',()=>{points=[];draw();compute();});
$('discard').addEventListener('click',clearPhoto);
$('save').addEventListener('click',()=>{
 if(!result||!digest||seen.has(digest)||state().trials.length>=3)return;
 const data=state();if(data.physical&&data.trials.length&&JSON.stringify(data.physical)!==JSON.stringify(result.physical))return;
 data.physical={...result.physical};data.trials.push({n:data.trials.length+1,...result,duplicateCheck:digest.startsWith('sha:')?'sha256-local':'metadata-local',_key:digest});seen.add(digest);
 clearPhoto();for(const k of keys)$(k).disabled=true;physicalStatus();render();
 message('fileStatus',data.trials.length===3?'Tres fotos registradas. Selecciona el otro patrón o descarga los resultados.':'Repetición guardada. Toma una foto nueva.');
});
function stats(trials,field){const x=trials.map(r=>r[field]);return x.length?round(Math.max(...x)-Math.min(...x)):null;}
function packet(){
 const data=Object.fromEntries(Object.entries(patterns).map(([k,v])=>[k,{physical:v.physical,trials:v.trials.map(({_key,...trial})=>trial),lengthRangeMm:stats(v.trials,'lengthEstimateMm'),widthRangeMm:stats(v.trials,'widthEstimateMm')}]));
 return {mode:'paper-pattern-only',method:'photo-two-point-orientative',device:$('device').value.trim(),recordedAt:new Date().toISOString(),patterns:data,clinicalValidation:false};
}
function el(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
function render(){
 const p=packet(),count=p.patterns.A.trials.length+p.patterns.B.trials.length;$('progress').textContent=count+' de 6 repeticiones';
 const root=$('results');root.replaceChildren();
 const lines=['ASTOR · LBM | Ensayo geométrico (papel, no clínico)','Teléfono: '+(p.device||'sin especificar')];
 for(const [k,v] of Object.entries(p.patterns)){root.append(el('h3','Patrón '+k+' · '+v.trials.length+'/3'));if(!v.trials.length){root.append(el('p','Sin resultados.'));continue;}
  lines.push('Patrón '+k+' real: '+fmt(v.physical.lengthMm)+' × '+fmt(v.physical.widthMm)+' mm; referencia '+fmt(v.physical.referenceMm)+' mm.');
  const wrap=el('div','');wrap.className='tableWrap';const t=el('table',''),h=el('tr','');for(const s of ['N°','Largo est. mm','Error largo mm','Ancho est. mm','Error ancho mm'])h.append(el('th',s));t.append(h);
  for(const r of v.trials){const tr=el('tr','');for(const out of [r.n,fmt(r.lengthEstimateMm),signed(r.lengthErrorMm),fmt(r.widthEstimateMm),signed(r.widthErrorMm)])tr.append(el('td',out));t.append(tr);lines.push('#'+r.n+' est. '+fmt(r.lengthEstimateMm)+'×'+fmt(r.widthEstimateMm)+' mm; error '+signed(r.lengthErrorMm)+' / '+signed(r.widthErrorMm)+' mm; absoluto '+fmt(r.lengthAbsErrorMm)+' / '+fmt(r.widthAbsErrorMm)+' mm.');}
  wrap.append(t);root.append(wrap,el('p','Rango entre tomas: largo '+fmt(v.lengthRangeMm)+' mm · ancho '+fmt(v.widthRangeMm)+' mm (no tolerancia clínica).'));
  lines.push('Rango largo/ancho: '+fmt(v.lengthRangeMm)+' / '+fmt(v.widthRangeMm)+' mm.');
 }
 lines.push(count===6?'Seis repeticiones registradas. Requiere revisión independiente.':'Registro parcial: '+count+'/6.','No constituye validación clínica; no autoriza fabricación.');
 $('summary').value=count?lines.join('\n'):'';$('export').disabled=!count;$('copy').disabled=!count;$('finish').textContent=count===6?'Seis repeticiones registradas. Comparte el resumen para revisión independiente; ningún resultado constituye aprobación clínica.':'Registra tres fotos distintas por patrón. Ninguna medición queda aprobada clínicamente.';
}
$('device').addEventListener('input',render);
$('clearPattern').addEventListener('click',()=>{const data=state();if(data.trials.length&&!window.confirm('¿Borrar solo las repeticiones de este patrón?'))return;for(const t of data.trials)seen.delete(t._key);data.trials=[];data.physical=null;bindPattern();});
$('export').addEventListener('click',()=>{const blob=new Blob([JSON.stringify(packet(),null,2)],{type:'application/json'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='ASTOR_resultados_patron_papel.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);});
$('copy').addEventListener('click',async()=>{const t=$('summary');try{await navigator.clipboard.writeText(t.value);message('finish','Resumen copiado. Comparte solo las medidas del patrón.');}catch{t.focus();t.select();message('finish','Selecciona y copia el resumen manualmente.');}});
window.addEventListener('pagehide',clearPhoto);
bindPattern();
})();

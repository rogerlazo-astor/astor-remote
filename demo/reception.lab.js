(function(){
"use strict";
const q=s=>document.querySelector(s);
function rec(){return typeof activeRecord==="function"?activeRecord():null}
function esc(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function consentOk(r){return ["consentRemoteEvaluation","consentHealthData","consentPhotosVideos","consentCommunication","consentTerms"].every(k=>!!r?.checks?.[k])}
function photoCount(r){return typeof footViews==="undefined"?0:footViews.filter(([k])=>!!r?.files?.[k]).length}
function shortCode(r){
  r.fields=r.fields||{};
  if(r.fields.productionShortCode)return r.fields.productionShortCode;
  const city=(r.fields.city||"").toLowerCase();
  const prefix=city.includes("iquique")?"IQ":city.includes("arica")?"A":"RC";
  const digits=String(r.id||r.code).replace(/[^a-zA-Z0-9]/g,"").slice(0,8).toUpperCase();
  return r.fields.productionShortCode=`${prefix}-${digits}`;
}
function readiness(r){
  if(!r)return{color:"red",label:"Sin caso",canSend:false,done:[],block:["Crear o seleccionar un caso"],warn:[]};
  const gate=ASTOR_FLOW.release(r);
  const done=[ASTOR_FLOW.capture(r).ready?"Antecedentes completos":null,ASTOR_FLOW.review(r).ready?"Revisión profesional y técnica aprobada":null,ASTOR_FLOW.payment(r).ready?"Pago conciliado":null].filter(Boolean);
  if(ASTOR_FLOW.released(r))return {color:"green",label:"Orden ya liberada",canSend:false,done,block:[],warn:[]};
  const block=gate.missing;
  return {color:gate.ready?"green":"red",label:gate.ready?"Listo para producción":"No fabricar",canSend:gate.ready,done,block,warn:[]};
}
function inject(){
  const nav=q(".nav-list"),main=q(".main-panel");
  if(nav&&!q('[data-section="recepcion-lab"]')){
    const b=document.createElement("button"); b.className="nav-item"; b.type="button"; b.dataset.section="recepcion-lab";
    b.innerHTML='<span class="icon">R</span><span>Recepción LAB</span>'; nav.appendChild(b);
    b.onclick=()=>{document.querySelectorAll(".nav-item").forEach(x=>x.classList.remove("active"));b.classList.add("active");document.querySelectorAll(".view").forEach(x=>x.classList.remove("active-view"));q("#recepcion-lab")?.classList.add("active-view");render()};
  }
  if(main&&(!q("#recepcion-lab")||!q("#recepcion-lab").children.length)){
    const s=q("#recepcion-lab")||document.createElement("section"); s.id="recepcion-lab"; s.className="view";
    s.innerHTML=`<div class="reception-hero"><div><p class="eyebrow">ASTOR · RECEPCIÓN LAB</p><h3>Finalizar caso y enviar a producción</h3><p>Revisa los requisitos antes de liberar el caso.</p></div><div id="receptionTraffic" class="reception-traffic red"><span></span><strong id="receptionLabel">Sin caso</strong></div></div>
    <div class="reception-case"><div><small>Paciente</small><strong id="rPatient">—</strong></div><div><small>Código clínico</small><strong id="rClinical">—</strong></div><div><small>Código producción</small><strong id="rProduction">—</strong></div><div><small>Sede</small><strong id="rCity">—</strong></div></div>
    <div class="reception-grid"><article><h4>Completado</h4><ul id="rDone"></ul></article><article><h4>Bloqueos</h4><ul id="rBlock"></ul></article><article><h4>Advertencias</h4><ul id="rWarn"></ul></article></div>
    <fieldset><legend>Control final</legend><label>Responsable<input name="receptionResponsible"></label><label>Prioridad<select name="labPriority"><option>Normal</option><option>Alta</option><option>Urgente</option><option>Baja</option></select></label><label>Observaciones<textarea name="receptionLabNotes" rows="4"></textarea></label><label><input type="checkbox" name="receptionFinalConfirmation"> Confirmo la revisión final.</label><div class="reception-actions"><button id="rRefresh" class="ghost-btn" type="button">Actualizar</button><button id="rSend" class="primary-btn" type="button">Enviar a producción</button></div></fieldset>`;
    if(!s.parentElement)main.appendChild(s); const _rr=q("#rRefresh");if(_rr)_rr.onclick=render; const _rs=q("#rSend");if(_rs)_rs.onclick=send;
    s.querySelectorAll("input[name],select[name],textarea[name]").forEach(x=>x.addEventListener(x.type==="checkbox"||x.tagName==="SELECT"?"change":"input",persist));
  }
}
function li(a,e){return a.length?a.map(x=>`<li>${esc(x)}</li>`).join(""):`<li>${e}</li>`}
function loadFields(r){if(!r)return;["receptionResponsible","labPriority","receptionLabNotes"].forEach(n=>{const x=q(`[name="${n}"]`);if(x&&document.activeElement!==x)x.value=r.fields?.[n]|| (n==="labPriority"?"Normal":"")});const c=q('[name="receptionFinalConfirmation"]');if(c)c.checked=!!r.checks?.receptionFinalConfirmation}
function persist(){
  const r=rec(); if(!r)return; r.fields=r.fields||{};r.checks=r.checks||{};
  r.fields.receptionResponsible=q('[name="receptionResponsible"]')?.value||"";
  r.fields.labPriority=q('[name="labPriority"]')?.value||"Normal";
  r.fields.receptionLabNotes=q('[name="receptionLabNotes"]')?.value||"";
  r.checks.receptionFinalConfirmation=!!q('[name="receptionFinalConfirmation"]')?.checked;
  shortCode(r); if(typeof scheduleSave==="function")scheduleSave(); setTimeout(render,0);
}
function render(){
  const r=rec(),st=readiness(r),t=q("#receptionTraffic"); if(!t)return;
  t.className=`reception-traffic ${st.color}`;q("#receptionLabel").textContent=st.label;q("#rPatient").textContent=r?.fields?.fullName||"—";q("#rClinical").textContent=r?.code||"—";q("#rProduction").textContent=r?shortCode(r):"—";q("#rCity").textContent=r?.fields?.city||"—";q("#rDone").innerHTML=li(st.done,"Nada completado");q("#rBlock").innerHTML=li(st.block,"Sin bloqueos");q("#rWarn").innerHTML=li(st.warn,"Sin advertencias");q("#rSend").disabled=!st.canSend;loadFields(r);
}
async function send(){
  const r=rec();if(!r)return alert("Selecciona un caso.");persist();const st=readiness(r);
  if(!r.checks?.receptionFinalConfirmation)return alert("Confirma la revisión final.");
  if(!st.canSend)return alert("No se puede enviar.\n\nFalta:\n- "+st.block.join("\n- "));
  const now=new Date().toISOString();const released=ASTOR_FLOW.markReleased(r,now);if(!released.ok)return alert(released.missing.join("; "));
  r.history=r.history||[];r.history.unshift({at:now,title:"Caso enviado a ASTOR LAB",detail:shortCode(r)+" · "+r.fields.receptionResponsible});
  if(typeof persistRecordLocal==="function")await persistRecordLocal(r);else if(typeof saveRecord==="function")await saveRecord(r);
  if(typeof renderAll==="function")renderAll();alert(`Caso ${shortCode(r)} enviado a producción.`);render();
}
function init(){inject();setTimeout(render,350);const title=q("#activePatientTitle");if(title&&window.MutationObserver)new MutationObserver(()=>setTimeout(render,60)).observe(title,{childList:true,subtree:true,characterData:true})}
init();
})();

"use strict";
// Solo estado local de entrenamiento. No implementar autorización clínica aquí.
const roles={admin:"Administración",patient:"Paciente",reviewer:"Revisor",cashier:"Caja",lab:"Laboratorio",qa:"Calidad",dispatch:"Entrega"};
const stages=[
 ["Inicio cerrado","admin","Abrir recepción", "Abrir recepción TEST"],
 ["Recepción abierta","admin","Autorizar paciente", "Invitar a paciente TEST"],
 ["Paciente autorizado","patient","Enviar receta de muestra","Enviar receta ficticia"],
 ["Receta recibida","reviewer","Leer receta","Marcar receta como leída"],
 ["Receta leída","reviewer","Crear cotización","Crear cotización TEST"],
 ["Cotización creada","patient","Adjuntar patrones","Adjuntar ambos patrones ficticios"],
 ["Patrones recibidos","reviewer","Verificar evidencia","Cotejar ambos originales y registrar contraste"],
 ["Medidas revisadas","reviewer","Aceptar cotización","Registrar aceptación del total TEST"],
 ["Cotización aceptada","cashier","Conciliar abono","Conciliar abono exacto TEST"],
 ["Pago conciliado","lab","Liberar pedido","Cotejar originales y liberar pedido"],
 ["Pedido liberado","lab","Fabricar","Registrar lote TEST"],
 ["En fabricación","qa","Control de calidad","Aprobar identidad, dimensiones, terminación y embalaje"],
 ["QA aprobado","dispatch","Documentación","Preparar documentos de muestra (NO DTE)"],
 ["Documentos listos","dispatch","Retiro","Registrar retiro en sede TEST"],
 ["Retiro registrado","dispatch","Recepción","Confirmar recepción TEST"],
 ["Entregado",null,"Finalizado",null]
];
let state,role,branch="Arica",feedback="";
const $=id=>document.getElementById(id);
const price=()=>branch==="Arica"?12345:23456;
const clp=n=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(n);
function reset(){state={step:0,open:false,admitted:false,held:false,events:[]};role="admin";feedback="";render()}
function event(message,bad=false){state.events.unshift({message,bad,role:roles[role]});feedback=message;render(bad)}
function blocked(message){event("Bloqueado: "+message,true)}
function advance(){
 if(state.held||state.step===15)return blocked("El caso está cerrado o inmovilizado.");
 const [_,required,action]=stages[state.step];
 if(role!==required)return blocked("Esta acción corresponde a "+roles[required]+".");
 if([2,4].includes(state.step)&&!state.open)return blocked("La recepción está pausada: no ingresar nuevas recetas o pedidos.");
 if(state.step===2&&!state.admitted)return blocked("Paciente sin invitación activa.");
 if(state.step===0)state.open=true;
 if(state.step===1)state.admitted=true;
 state.step++;event(action+" · completado.");
}
function gate(){if(role!=="admin")return blocked("Solo Administración puede abrir o pausar.");state.open=!state.open;if(state.step===0&&state.open){state.step=1;event("Recepción TEST abierta.");return;}event(state.open?"Recepción TEST reabierta.":"Recepción pausada; los pedidos ya creados conservan su flujo.")}
function hold(){if(role!=="admin"||state.step<5||state.step===15||state.held)return blocked("No se puede inmovilizar en esta etapa.");state.held=true;event("Pedido inmovilizado por incidencia TEST. No se realizó devolución.",true)}
function failQA(){if(role!=="qa"||state.step!==11||state.held)return blocked("Control de calidad no disponible.");state.held=true;event("QA no conforme: pedido inmovilizado. No puede llegar a entrega.",true)}
function wrongAttempt(action){const messages={receipt:"El comprobante no acredita un abono conciliado.",amount:"Monto diferente al total de la cotización.",evidence:"Falta cotejo de los dos patrones originales y contraste independiente.",release:"La evidencia ha cambiado; no se libera la fabricación.",docs:"La referencia de transacción no coincide con el pedido.",skip:"No se permite omitir una etapa ni operar con un perfil distinto."};blocked(messages[action])}
function el(tag,value,cls){const x=document.createElement(tag);x.textContent=value;if(cls)x.className=cls;return x}
function button(label,fn,cls="",disabled=false){const b=el("button",label,cls);b.type="button";b.disabled=disabled;b.addEventListener("click",fn);return b}
function render(bad=false){
 const s=stages[state.step],closed=state.held||state.step===15,required=s[1];$("state").textContent=state.held?"Inmovilizado · TEST":s[0];
 $("gate").textContent=state.open?"Recepción abierta":"Recepción cerrada";$("gate").className="tag"+(state.open?"":" closed");
 const percent=Math.round(state.step/(stages.length-1)*100);$("bar").style.width=percent+"%";$("bar").parentElement.setAttribute("aria-valuenow",String(percent));$("progressText").textContent=state.step+" de 15 pasos";$("branchText").textContent="Retiro "+branch+" · "+clp(price());
 $("branch").value=branch;$("branch").disabled=state.step!==0;
 $("roles").replaceChildren(...Object.entries(roles).map(([key,label])=>{const b=button(label,()=>{role=key;feedback="";render()});b.setAttribute("aria-pressed",String(role===key));return b}));
 $("instructions").textContent=state.held?"Incidencia: ensaya con un caso nuevo. No se permiten transiciones posteriores.":state.step===15?"Ensayo finalizado. No se ha realizado ningún pedido real.":role===required?"Puedes ejecutar el paso que corresponde a este perfil.":"El siguiente paso corresponde a "+roles[required]+". Cambia de perfil o prueba una acción fuera de orden.";
 const facts={admin:"Permite o pausa nuevos ingresos. Una incidencia individual detiene el pedido.",patient:"Caso TEST-001 · receta y patrones dibujados ficticios. Sin datos personales.",reviewer:"Lectura de receta ficticia, cotización, evidencia de ambos patrones y aceptación documentada. No es aprobación clínica.",cashier:"Abono simulado: "+clp(price())+" exactos. Una captura de comprobante no confirma ingreso.",lab:"Lote TEST. Liberación después de revisión, abono y cotejo de originales.",qa:"Control independiente del técnico de fabricación.",dispatch:"Retiro en "+branch+". Documento y certificado de muestra, NO DTE; no se promete reembolso."};
 $("facts").textContent=facts[role];
 const actions=$("actions");actions.replaceChildren();
 if(!closed&&role===required)actions.append(button(s[3],advance,"primary"));
 if(!closed&&role!==required)actions.append(button("Intentar avanzar sin autorización",()=>wrongAttempt("skip"),"danger"));
 if(role==="admin"){if(state.step>=1)actions.append(button(state.open?"Pausar nuevos ingresos":"Reabrir recepción",gate));if(!closed&&state.step>=5)actions.append(button("Inmovilizar por incidencia",hold,"danger"));}
 if(!closed&&role===required){
  if(state.step===6)actions.append(button("Probar evidencia incompleta",()=>wrongAttempt("evidence"),"danger"));
  if(state.step===8)actions.append(button("Probar solo comprobante",()=>wrongAttempt("receipt"),"danger"),button("Probar abono parcial",()=>wrongAttempt("amount"),"danger"));
  if(state.step===9)actions.append(button("Probar originales modificados",()=>wrongAttempt("release"),"danger"));
  if(state.step===11)actions.append(button("Registrar QA no conforme",failQA,"danger"));
  if(state.step===12)actions.append(button("Probar referencia de pago distinta",()=>wrongAttempt("docs"),"danger"));
 }
 if(actions.childElementCount===0)actions.append(el("p","No hay acciones pendientes para este perfil."));
 $("feedback").textContent=feedback;$("feedback").className=bad?"bad":"";
 $("steps").replaceChildren(...stages.slice(0,-1).map((stage,i)=>{const li=el("li","",i<state.step?"done":i===state.step&&!state.held?"now":"");li.append(el("span",i<state.step?"✓":i===state.step&&!state.held?"●":"○"),el("div",stage[2]));return li}));
 $("events").replaceChildren(...(state.events.length?state.events.map(e=>el("div",e.role+" · "+e.message,"event")):[el("p","Todavía no hay acciones registradas.","muted")]));
}
$("branch").addEventListener("change",()=>{if(state.step===0){branch=$("branch").value==="Iquique"?"Iquique":"Arica";render()}});
$("reset").addEventListener("click",()=>{if(confirm("¿Reiniciar el caso ficticio y borrar su registro de práctica?"))reset()});
reset();

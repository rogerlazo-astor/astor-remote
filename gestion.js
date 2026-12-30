(() => {
"use strict";
const $=id=>document.getElementById(id),cfg=window.ASTOR_CLOUD_CONFIG;
const login=$("signin"), form=$("leadForm"), dashboard=$("dashboard"), status=$("status");
const {stageChoices,latestCatalog,filterCatalog,prepareReferencePayload}=window.ASTOR_GESTION;
const fmt=n=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(n||0);
const modeLabels={unknown:"Por definir",prescription:"Con orden médica","remote-eval":"Sin orden médica"};
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Santiago"}).format(new Date());
let token=null,expires=0,rows=[],active=null,timer=null,epoch=0,catalogRows=[],rxGeneration=0;
function message(s,error=false){status.textContent=s;status.classList.toggle("error",error);}
function clearSession(s="Sesión cerrada."){epoch++;token=null;expires=0;rows=[];active=null;catalogRows=[];rxGeneration++;clearTimeout(timer);form.reset();$("rxForm").reset();clearRx();$("catalogRows").replaceChildren();$("catalogCount").textContent="";$("catalogBody").hidden=true;$("catalogSearch").value="";$("catalogSite").value="";$("rows").replaceChildren();["total","due","paid"].forEach(x=>$(x).textContent="0");$("revenue").textContent="$0";dashboard.hidden=true;$("login").hidden=false;$("logout").hidden=true;login.reset();message(s);}
function touch(){if(!token)return;clearTimeout(timer);timer=setTimeout(()=>clearSession("Sesión cerrada por inactividad. Ingresa nuevamente."),15*60*1000);}
document.addEventListener("pointerdown",touch);document.addEventListener("keydown",touch);
async function request(path,{method="GET",body,auth=true,prefer}={}){
 if(!cfg?.supabaseUrl||!cfg?.publishableKey)throw Error("Configuración no disponible.");
 if(auth&&(!token||Date.now()>=expires)){clearSession("Sesión vencida. Ingresa nuevamente.");throw Error("Sesión vencida.");}
 const headers={"apikey":cfg.publishableKey,"Content-Type":"application/json"};if(auth)headers.Authorization="Bearer "+token;if(prefer)headers.Prefer=prefer;
 const r=await fetch(cfg.supabaseUrl+path,{method,headers,cache:"no-store",...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!r.ok){if(auth&&r.status===401)clearSession("Sesión vencida. Ingresa nuevamente.");throw Error(auth?"No se pudo realizar la operación. Revisa los datos y permisos.":"No se pudo iniciar sesión. Verifica tus credenciales.");}
 const response=await r.text();return response?JSON.parse(response):null;
}
login.addEventListener("submit",async e=>{
 e.preventDefault();const b=login.querySelector("button"),email=login.elements.email.value.trim(),password=login.elements.password.value;b.disabled=true;login.elements.password.value="";message("Verificando acceso...");
 try{
  const data=await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password},auth:false});
  if(!data?.access_token||!data?.user?.id)throw Error("No se recibió una sesión válida.");
  token=data.access_token;expires=Date.now()+Math.max(0,Number(data.expires_in||3600)-30)*1000;
  const profile=await request("/rest/v1/astor_profiles?select=role&user_id=eq."+encodeURIComponent(data.user.id));
  if(!Array.isArray(profile)||!["staff","admin"].includes(profile[0]?.role)){clearSession("Esta cuenta no está autorizada para la gestión comercial.");return;}
  $("login").hidden=true;dashboard.hidden=false;$("logout").hidden=false;touch();edit(null);await load();message("Acceso autorizado.");
 }catch(err){clearSession(err.message);}finally{b.disabled=false;}
});
$("logout").addEventListener("click",async()=>{const t=token;clearSession();if(t)try{await fetch(cfg.supabaseUrl+"/auth/v1/logout?scope=local",{method:"POST",headers:{apikey:cfg.publishableKey,Authorization:"Bearer "+t}});}catch{}});
const fields=["contact_name","phone","city","source","care_path","next_contact","stage","quote_amount","paid_amount","paid_at","payment_ref"];
function edit(row){
 active=row;form.reset();$("editorTitle").textContent=row?"Actualizar consulta":"Nueva consulta";$("cancel").hidden=!row;
 fields.forEach(k=>{if(k!=="stage"&&row&&row[k]!=null)form.elements[k].value=row[k];});
 form.elements.care_path.disabled=["Cotizado","Pago confirmado","Cerrado","No concretado"].includes(row?.stage);
 chooseStages(row?.stage||"Nueva consulta");
}
function chooseStages(preferred){
 const current=active?.stage||"Nueva consulta",choices=stageChoices(current,form.elements.care_path.value,Boolean(active));
 $("stage").replaceChildren(...choices.map(x=>{const o=document.createElement("option");o.value=x;o.textContent=x;return o;}));
 $("stage").value=choices.includes(preferred)?preferred:current;toggle();
}
$("carePath").addEventListener("change",()=>chooseStages($("stage").value));
function toggle(){
 const s=$("stage").value,paid=["Pago confirmado","Cerrado"].includes(s),locked=["Pago confirmado","Cerrado"].includes(active?.stage);
 $("quoteBox").hidden=!["Cotizado","Pago confirmado","Cerrado"].includes(s);
 $("paymentBox").hidden=!paid;$("verifiedBox").hidden=!paid||locked;
 form.elements.quote_amount.required=!$("quoteBox").hidden;form.elements.quote_amount.disabled=locked;
 ["paid_amount","paid_at","payment_ref"].forEach(k=>{form.elements[k].required=paid;form.elements[k].disabled=locked;});
 form.elements.verified.required=paid&&!locked;
 if(!locked)form.elements.verified.checked=false;
}
$("stage").addEventListener("change",toggle);$("cancel").addEventListener("click",()=>edit(null));
async function load(){const version=epoch;const result=await request("/rest/v1/astor_remote_leads?select=*&order=created_at.desc&limit=500");if(epoch!==version||!token)return;rows=Array.isArray(result)?result:[];render();}
function due(r){return r.next_contact&&r.next_contact<=today()&&!["Cerrado","No concretado"].includes(r.stage);}
function el(tag,value,cls){let x=document.createElement(tag);x.textContent=value;if(cls)x.className=cls;return x;}
function render(){
 const paid=rows.filter(r=>["Pago confirmado","Cerrado"].includes(r.stage));$("total").textContent=rows.length;$("due").textContent=rows.filter(due).length;$("paid").textContent=paid.length;$("revenue").textContent=fmt(paid.reduce((s,r)=>s+(r.paid_amount||0),0));$("scope").textContent=rows.length===500?"Mostrando 500 consultas más recientes":"Consultas cargadas: "+rows.length;
 const f=$("filter").value, q=$("search").value.toLowerCase().trim(),filtered=rows.filter(r=>(f==="Todos"||(f==="Seguimiento pendiente"?due(r):r.stage===f))&&[r.contact_name,r.phone,r.city].join(" ").toLowerCase().includes(q)).sort((a,b)=>String(a.next_contact||"9999").localeCompare(String(b.next_contact||"9999")));
 const container=$("rows");container.replaceChildren();if(!filtered.length)container.append(el("p","No hay consultas en este filtro.","muted"));
 for(const r of filtered){const item=el("article","",due(r)?"lead overdue":"lead");item.append(el("h3",r.contact_name),el("p",r.phone+" · "+r.city),el("span",r.stage,"stage"),el("p",(modeLabels[r.care_path]||modeLabels.unknown)+" · "+r.source+" · "+(r.next_contact?"Próximo contacto "+r.next_contact:"Sin próximo contacto")),el("p",r.paid_amount?"Pago conciliado: "+fmt(r.paid_amount):r.quote_amount?"Cotizado: "+fmt(r.quote_amount):"Sin cotización"));const b=el("button","Abrir y actualizar");b.type="button";b.addEventListener("click",()=>{edit(r);$("editorTitle").scrollIntoView({behavior:"smooth",block:"start"});});item.append(b);container.append(item);}
}
$("filter").addEventListener("change",render);$("search").addEventListener("input",render);$("reload").addEventListener("click",async()=>{try{await load();message("Consultas actualizadas.");}catch(e){message(e.message,true);}});
form.addEventListener("submit",async e=>{
 e.preventDefault();if(!token)return;
 const v=k=>form.elements[k].value.trim(),s=v("stage"),quoted=["Cotizado","Pago confirmado","Cerrado"].includes(s),paid=["Pago confirmado","Cerrado"].includes(s),locked=["Pago confirmado","Cerrado"].includes(active?.stage);
 const body={contact_name:v("contact_name"),phone:v("phone"),city:v("city"),source:v("source"),care_path:v("care_path"),next_contact:v("next_contact")||null,stage:s};
 if(!/^\+?[0-9() .-]{7,25}$/.test(body.phone)||body.phone.replace(/\D/g,"").length<7||body.phone.replace(/\D/g,"").length>15){message("Revisa el teléfono.",true);return;}
 if(active){body.version=active.version;body.quote_amount=quoted?Number(v("quote_amount")):null;}
 if(paid){if(!locked&&(!form.elements.verified.checked||Number(v("paid_amount"))!==Number(v("quote_amount")))){message("Confirma el monto exacto y la conciliación del pago.",true);return;}body.paid_amount=Number(v("paid_amount"));body.paid_at=v("paid_at");body.payment_ref=v("payment_ref");}
 const b=$("save");b.disabled=true;message("Guardando...");
 try{const path="/rest/v1/astor_remote_leads"+(active?"?id=eq."+encodeURIComponent(active.id)+"&version=eq."+encodeURIComponent(active.version):"");const saved=await request(path,{method:active?"PATCH":"POST",body,prefer:"return=representation"});if(!Array.isArray(saved)||!saved.length){message("La consulta cambió en otro dispositivo. Actualiza antes de volver a editar.",true);await load();return;}edit(null);await load();message("Consulta guardada correctamente.");}catch(err){message(err.message,true);}finally{b.disabled=false;}
});

// Internal server-side prescription lookup. No patient identifiers, uploads or writes.
const rxForm=$("rxForm"),rxResult=$("rxResult");
function clearRx(){
 rxGeneration++;rxResult.hidden=true;rxResult.replaceChildren();rxResult.classList.remove("review");
 const lift=$("rxKind").value==="heel_lift_only";$("rxHeightLabel").hidden=!lift;$("rxHeight").disabled=!lift;$("rxHeight").required=lift;
 if(!lift)$("rxHeight").value="";
}
function rxChanged(e){if(e.target.id!=="rxConfirmed")$("rxConfirmed").checked=false;clearRx();}
rxForm.addEventListener("input",rxChanged);
rxForm.addEventListener("change",rxChanged);
rxForm.addEventListener("reset",()=>queueMicrotask(clearRx));
function showReference(result){
 rxResult.replaceChildren();rxResult.hidden=false;
 if(result?.status==="reference"&&Number.isSafeInteger(result.amountCLP)&&result.amountCLP>0&&result.customerReady===false&&result.paymentAuthorized===false){
  rxResult.classList.remove("review");rxResult.append(el("h3",result.productName||"Referencia encontrada"),el("strong",fmt(result.amountCLP)),el("p","SKU "+result.sku+" · "+result.catalogVersion),el("small","Precio de referencia del "+result.sourceDate+" · No incluye despacho en esta consulta. Impuestos y vigencia por confirmar."));
 }else{
  rxResult.classList.add("review");rxResult.append(el("h3","Requiere revisión"),el("p",result?.status==="review"&&typeof result.reason==="string"?result.reason:"No hay una referencia válida disponible."));
 }
}
rxForm.addEventListener("submit",async e=>{
 e.preventDefault();if(!token)return;clearRx();
 const version=epoch,generation=rxGeneration,button=$("rxCalculate");button.disabled=true;
 try{
  const v=prepareReferencePayload({site:$("rxSite").value,kind:$("rxKind").value,side:$("rxSide").value,height:$("rxHeight").value,confirmed:$("rxConfirmed").checked});
  const result=await request("/rest/v1/rpc/astor_prescription_reference",{method:"POST",body:{p_rx:v}});
  if(token&&epoch===version&&rxGeneration===generation)showReference(result);
 }catch(error){if(token&&epoch===version&&rxGeneration===generation)showReference({status:"review",reason:error.message});}
 finally{button.disabled=false;}
});
// Reference lookup: values originate only from the authenticated ASTOR table.
// No client-side price is authoritative, and never copy a reference into a final quote automatically.
function renderCatalog(){
 const site=$("catalogSite").value, text=$("catalogSearch").value.trim().toLowerCase();
 const filtered=filterCatalog(catalogRows,site,text);
 $("catalogCount").textContent=filtered.length+" referencias · "+(catalogRows[0]?.catalog_version||"sin versión")+" · Solo consulta interna";
 const box=$("catalogRows");box.replaceChildren();
 if(!filtered.length){box.append(el("p","No hay referencias para este filtro.","muted"));return;}
 for(const r of filtered){
  const item=el("article","","catalog-row"),info=el("div",""),price=el("div","","price");
  info.append(el("b",r.name),el("small","SKU "+r.sku+" · "+(r.site==="national"?"Nacional":r.site==="arica"?"Arica":r.site==="iquique"?"Iquique":"Sede por confirmar")+" · "+r.reference_date));
  price.append(el("strong",r.price_clp>0?fmt(r.price_clp):"Por confirmar"),el("small","Referencia no publicada"));
  item.append(info,price);box.append(item);
 }
}
$("catalogLoad").addEventListener("click",async()=>{
 const b=$("catalogLoad"),version=epoch;b.disabled=true;
 try{
  const data=await request("/rest/v1/astor_catalog_reference?select=catalog_version,sku,name,item_group,site,variant,price_clp,reference_date&order=reference_date.desc,name.asc&limit=500");
  if(epoch!==version||!token)return;
  catalogRows=latestCatalog(data);$("catalogBody").hidden=false;renderCatalog();
 }catch(e){if(epoch===version)message(e.message,true);}finally{b.disabled=false;}
});
$("catalogSite").addEventListener("change",renderCatalog);
$("catalogSearch").addEventListener("input",renderCatalog);
})();

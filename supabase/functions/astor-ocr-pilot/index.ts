import { FIXTURES } from './fixtures.mjs';
import { MODEL,buildRequest,decodeResponse } from './ocr.mjs';
const origin='https://rogerlazo-astor.github.io';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sites=['arica','iquique','national'];
Deno.serve(async req=>{
 const allowed=req.headers.get('origin')===origin;
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',...(allowed?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}:{})};
 const reply=(status:number,result:object)=>new Response(JSON.stringify(result),{status,headers});
 const err=(status:number,reason:string)=>reply(status,{status:'error',reason,customerReady:false,paymentAuthorized:false});
 if(req.method==='OPTIONS')return new Response(null,{status:allowed?204:403,headers});
 if(req.method!=='POST')return err(405,'Método no permitido.');
 if(req.headers.get('origin')&&!allowed)return err(403,'Origen no permitido.');
 try{
  const url=Deno.env.get('SUPABASE_URL');
  let key=Deno.env.get('SUPABASE_ANON_KEY')||Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  try{key=JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default||key;}catch{}
  const authorization=req.headers.get('Authorization');
  if(!url||!key)return err(503,'Servicio interno no configurado.');
  if(!authorization?.startsWith('Bearer '))return err(401,'Inicia sesión.');
  const h={apikey:key,Authorization:authorization,'Content-Type':'application/json'};
  const call=(path:string,init:RequestInit={})=>fetch(url+path,{...init,headers:{...h,...init.headers},signal:AbortSignal.timeout(10000)});
  const userResponse=await call('/auth/v1/user');
  if(!userResponse.ok)return err(401,'Sesión no válida.');
  const user=await userResponse.json();
  if(!uuid.test(user?.id)||user.is_anonymous===true)return err(403,'Acceso restringido.');
  const staff=await call('/rest/v1/rpc/astor_is_staff',{method:'POST',body:'{}'});
  if(!staff.ok||await staff.json()!==true)return err(403,'Acceso exclusivo del equipo ASTOR.');
  const bodyText=await req.text();
  if(bodyText.length>1024)return err(400,'Solicitud inválida.');
  let body;try{body=JSON.parse(bodyText);}catch{return err(400,'Solicitud inválida.');}
  if(!body||typeof body!=='object'||Array.isArray(body))return err(400,'Solicitud inválida.');
  let fixtureId:string,site:string;
  if(Object.keys(body).length===2&&typeof body.fixture==='string'&&Object.hasOwn(FIXTURES,body.fixture)&&sites.includes(body.site)){
   fixtureId=body.fixture;site=body.site;
  }else if(Object.keys(body).length===1&&typeof body.requestId==='string'&&uuid.test(body.requestId)){
   const rowResponse=await call('/rest/v1/astor_rx_requests?select=id,owner_id,reviewer_id,site,extension,status,consent_version&id=eq.'+body.requestId);
   if(!rowResponse.ok)return err(403,'Orden no disponible.');
   const rows=await rowResponse.json(),row=rows?.[0];
   if(rows?.length!==1||row.reviewer_id!==user.id||row.status!=='submitted'||row.consent_version!=='synthetic-pilot-v1'||!uuid.test(row.owner_id)||!sites.includes(row.site)||!['png','pdf','jpg'].includes(row.extension))return err(403,'Orden no disponible.');
   const file=await call('/storage/v1/object/authenticated/astor-rx-pilot/'+row.owner_id+'/'+row.id+'/orden.'+row.extension);
   if(!file.ok)return err(403,'Documento no disponible.');
   const bytes=await file.arrayBuffer();
   if(bytes.byteLength>10485760)return err(400,'Documento no permitido.');
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
   fixtureId=Object.keys(FIXTURES).find(id=>FIXTURES[id].sha256===hash)||'';
   if(!fixtureId)return err(400,'El piloto solo reconoce los cuatro documentos ficticios oficiales. No se envió el archivo a OpenAI.');
   site=row.site;
  }else return err(400,'Solo se admiten ejemplos oficiales del piloto.');
  const upstreamKey=Deno.env.get('OPENAI_API_KEY');
  if(!upstreamKey)return err(503,'Falta configurar OPENAI_API_KEY en los secretos de Supabase.');
  // Reserve before the API call. Duplicate attempts cannot exceed the two unique slots.
  let reserved=false;
  for(const slot of [1,2]){
   const q=await call('/rest/v1/astor_ocr_pilot_attempts',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({fixture_id:fixtureId,slot})});
   if(q.ok){reserved=true;break;}
   if(q.status!==409)return err(503,'No se pudo reservar la prueba; no se llamó a OpenAI.');
  }
  if(!reserved)return err(429,'Se alcanzó el límite de dos intentos para este ejemplo.');
  // Only synthetic bundled bytes are sent, never downloaded patient files.
  const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+upstreamKey,'Content-Type':'application/json'},body:JSON.stringify(buildRequest(FIXTURES[fixtureId])),signal:AbortSignal.timeout(35000)});
  if(!response.ok)return err(502,response.status===401?'OpenAI rechazó la clave; revisa su vigencia.':response.status===429?'OpenAI informó un límite de uso o crédito.':'OpenAI no completó la lectura. Revisa configuración y modelo.');
  return reply(200,{...decodeResponse(await response.json(),site),source:'openai',model:MODEL,fixture:fixtureId});
 }catch{return err(503,'No se pudo completar la prueba; no se reintentará automáticamente.');}
});

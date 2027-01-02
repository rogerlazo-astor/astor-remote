// Web/Deno runtime. No dependencies, external APIs, data logging or hosted production project.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const max=10*1024*1024,protectedRefs=new Set(['aimtrvetnzlomcnddumf','euuzsojkinbwcvtpwoau','kqevyqimwnbylrixpjga']);
function claims(token){try{const b=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');return JSON.parse(atob(b.padEnd(Math.ceil(b.length/4)*4,'=')));}catch{return null;}}
function exactOrigin(value){try{const u=new URL(value);return !u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/'&&u.origin===value?u:null;}catch{return null;}}
export function readConfig(get){
 const mode=get('ASTOR_VERIFIER_MODE'),front=exactOrigin(get('ASTOR_VERIFIER_ORIGIN')),api=exactOrigin(get('SUPABASE_URL'));
 const anon=get('SUPABASE_ANON_KEY'),service=get('SUPABASE_SERVICE_ROLE_KEY');
 if(!front||!api||typeof anon!=='string'||typeof service!=='string'||anon===service||claims(anon)?.role!=='anon'||claims(service)?.role!=='service_role')return null;
 if(mode==='synthetic-local'){
  if(front.origin!=='http://127.0.0.1:4173'||!['http://kong:8000','http://127.0.0.1:54321','http://localhost:54321'].includes(api.origin)
  &&!/^http:\/\/supabase_kong_[a-z0-9_-]+:8000$/.test(api.origin))return null;
 }else if(mode==='synthetic-staging'){
  const ref=get('ASTOR_VERIFIER_PROJECT_REF');
  if(!/^[a-z0-9]{20}$/.test(ref||'')||protectedRefs.has(ref)||api.origin!=='https://'+ref+'.supabase.co'||front.protocol!=='https:')return null;
 }else return null;
 return {api:api.origin,front:front.origin,anon,service};
}
async function boundedBody(body,limit){
 if(!body)throw Error('body');const reader=body.getReader();let n=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit)throw Error('limit');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 if(!n)throw Error('empty');const out=new Uint8Array(n);let at=0;for(const chunk of chunks){out.set(chunk,at);at+=chunk.byteLength;}return out;
}
class HttpError extends Error{constructor(status){super('Request rejected');this.status=status;}}
export function createHandler(cfg,fetcher=fetch){
 let active=0;
 const baseHeaders={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
 function response(status,allowed,body={verified:false}){return new Response(status===204?null:JSON.stringify(body),{status,headers:{...baseHeaders,...allowed?{'Access-Control-Allow-Origin':cfg.front,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Max-Age':'300'}:{}}});}
 async function req(path,key,token,body){
  const u=new URL(path,cfg.api);if(u.origin!==cfg.api)throw new HttpError(403);
  const r=await fetcher(u,{method:body?'POST':'GET',headers:{apikey:key,Authorization:'Bearer '+token,...body?{'Content-Type':'application/json'}:{}},body:body?JSON.stringify(body):undefined,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw new HttpError(r.status===429?429:403);}return r;
 }
 return async request=>{
  if(!cfg)return response(503,false);
  const allowed=request.headers.get('Origin')===cfg.front;if(!allowed)return response(403,false);
  if(request.method==='OPTIONS')return response(204,true);
  if(request.method!=='POST'||!request.headers.get('Content-Type')?.startsWith('application/json'))return response(400,true);
  const auth=request.headers.get('Authorization')||'';if(!/^Bearer [A-Za-z0-9._-]{20,8192}$/.test(auth))return response(401,true);
  if(active>=4)return response(429,true);active++;
  try{
   const token=auth.slice(7),body=JSON.parse(new TextDecoder().decode(await boundedBody(request.body,2048)));
   if(!body||Object.keys(body).sort().join(',')!=='evidenceId,orderId,phase,version'||typeof body.orderId!=='string'||typeof body.evidenceId!=='string'||!uuid.test(body.orderId)||!uuid.test(body.evidenceId)||!Number.isSafeInteger(body.version)||body.version<1||!['review','release'].includes(body.phase))throw new HttpError(400);
   // GoTrue validates the token. Claims are parsed ONLY AFTER successful Auth validation.
   const me=await (await req('/auth/v1/user',cfg.anon,token)).json(),c=claims(token);
   if(!uuid.test(me.id)||me.is_anonymous===true||c?.sub!==me.id||c.role!=='authenticated'||c.is_anonymous===true||!uuid.test(c.session_id))throw new HttpError(403);
   const p={p_id:body.orderId,p_version:body.version,p_evidence:body.evidenceId,p_actor:me.id,p_phase:body.phase,p_session:c.session_id};
   const rpc=(kind,data)=>req('/rest/v1/rpc/astor_verifier_pilot_'+kind,cfg.service,cfg.service,data);
   const spec=await (await rpc('reserve',p)).json();
   if(spec.orderId!==p.p_id||spec.evidenceId!==p.p_evidence||spec.version!==p.p_version||spec.phase!==p.p_phase||!spec.fingerprint||!uuid.test(spec.attemptId))throw new HttpError(403);
   const digests={};
   for(const side of ['left','right']){
    const path=spec[side+'Path'];if(!['jpg','png'].some(ext=>path===p.p_id+'/'+p.p_evidence+'/'+side+'.'+ext))throw new HttpError(403);
    const r=await req('/storage/v1/object/authenticated/astor-measure-pilot/'+path,cfg.anon,token);
    const bytes=await boundedBody(r.body,max);
    const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
    if(digest!==spec[side+'Sha'])throw new HttpError(403);digests[side]=digest;
   }
   const verified=await (await rpc('confirm',{...p,p_attempt:spec.attemptId,p_fingerprint:spec.fingerprint,p_left_sha:digests.left,p_right_sha:digests.right})).json();
   if(verified?.verified!==true||verified.phase!==p.p_phase||verified.version!==p.p_version)throw new HttpError(403);
   return response(200,true,{verified:true,phase:p.p_phase,version:p.p_version});
  }catch(e){return response(e instanceof HttpError?e.status:403,true);}finally{active--;}
 };
}

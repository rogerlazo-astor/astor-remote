// Trusted localhost test adapter. No hosted URL, production key, or deployed endpoint.
// In production the owner must deploy a separately reviewed private service.
import {createHash} from 'node:crypto';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const max=10*1024*1024;
export function createVerifier({origin,anon,service,fetcher=fetch}) {
 if(origin!=='http://127.0.0.1:54321'&&origin!=='http://localhost:54321')throw Error('Solo Supabase local');
 if(!anon||!service||anon===service)throw Error('Faltan claves locales');
 async function req(path,key,token,body){
  const url=new URL(path,origin);
  if(url.origin!==origin)throw Error('Origen inesperado');
  const res=await fetcher(url,{method:body?'POST':'GET',headers:{apikey:key,Authorization:'Bearer '+token,...body?{'Content-Type':'application/json'}:{}},body:body?JSON.stringify(body):undefined,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error('No autorizado o original no disponible');
  return res;
 }
 const rpc=(name,p)=>req('/rest/v1/rpc/astor_trusted_pilot_'+name,service,service,p);
 return async function verify(token,body){
  if(typeof token!=='string'||token.length>8192||token.split('.').length!==3||!body||Object.keys(body).sort().join(',')!=='evidenceId,orderId,phase,version'
   ||!uuid.test(body.orderId)||!uuid.test(body.evidenceId)||!Number.isSafeInteger(body.version)||body.version<1||!['review','release'].includes(body.phase))throw Error('Solicitud inválida');
  const me=await (await req('/auth/v1/user',anon,token)).json();
  if(!uuid.test(me.id)||me.is_anonymous===true)throw Error('Sesión inválida');
  const p={p_id:body.orderId,p_version:body.version,p_evidence:body.evidenceId,p_actor:me.id,p_phase:body.phase};
  const spec=await (await rpc('prepare',p)).json();
  if(spec.orderId!==p.p_id||spec.evidenceId!==p.p_evidence||spec.version!==p.p_version||spec.phase!==p.p_phase||!spec.fingerprint)throw Error('Versión inválida');
  const digests={};
  for(const side of ['left','right']){
   const path=spec[side+'Path'];
   if(!['jpg','png'].some(ext=>path===body.orderId+'/'+body.evidenceId+'/'+side+'.'+ext))throw Error('Ruta inesperada');
   const res=await req('/storage/v1/object/authenticated/astor-measure-pilot/'+path,anon,token);
   const reader=res.body?.getReader();if(!reader)throw Error('No se recibió original');
   const hash=createHash('sha256');let size=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw Error('Archivo supera límite');hash.update(value);}}finally{await reader.cancel().catch(()=>{});}
   if(!size)throw Error('Archivo vacío');
   const digest=hash.digest('hex');if(digest!==spec[side+'Sha'])throw Error('Hash de original no coincide');digests[side]=digest;
  }
  return (await rpc('confirm',{...p,p_fingerprint:spec.fingerprint,p_left_sha:digests.left,p_right_sha:digests.right})).json();
 };
}

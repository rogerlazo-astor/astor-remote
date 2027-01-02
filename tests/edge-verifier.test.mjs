import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createHandler,readConfig} from '../supabase/staging/functions/astor-trusted-verify/handler.mjs';
const prefix='12345678-1234-1234-1234-',id=prefix+'123456789012',e=prefix+'123456789013',actor=prefix+'123456789014',sid=prefix+'123456789015',attempt=prefix+'123456789016';
const jwt=p=>'eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify(p)).toString('base64url')+'.signature';
const front='http://127.0.0.1:4173',api='http://kong:8000',anon=jwt({role:'anon'}),service=jwt({role:'service_role'}),token=jwt({role:'authenticated',sub:actor,session_id:sid}),body={orderId:id,evidenceId:e,version:3,phase:'review'};
const env={ASTOR_VERIFIER_MODE:'synthetic-local',ASTOR_VERIFIER_ORIGIN:front,SUPABASE_URL:api,SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service};
const config=(override={})=>readConfig(k=>({...env,...override})[k]);
const sha=x=>createHash('sha256').update(x).digest('hex'),left=Buffer.from('test-left'),right=Buffer.from('test-right');
function fixture({badHash=false,quota=false,badPath=false,invalidSession=false,missing=false}={}){
 const calls=[];
 const fetcher=async(url,opt)=>{
  calls.push({path:url.pathname,token:opt.headers.Authorization,body:opt.body&&JSON.parse(opt.body)});
  assert.equal(url.origin,api);assert.equal(opt.redirect,'error');
  if(url.pathname==='/auth/v1/user')return invalidSession?new Response('',{status:401}):Response.json({id:actor,is_anonymous:false});
  if(url.pathname.endsWith('reserve'))return quota?new Response('',{status:429}):Response.json({orderId:id,evidenceId:e,version:3,phase:'review',attemptId:attempt,fingerprint:{test:true},leftPath:badPath?'https://else.invalid/':id+'/'+e+'/left.png',rightPath:id+'/'+e+'/right.png',leftSha:sha(left),rightSha:sha(right)});
  if(url.pathname.endsWith('confirm'))return Response.json({verified:true,phase:'review',version:3});
  if(missing)return new Response('',{status:404});
  return new Response(url.pathname.endsWith('left.png')&&!badHash?left:right);
 };
 return {calls,handler:createHandler(config(),fetcher)};
}
function request(data=body,origin=front,t=token,method='POST'){
 return new Request('http://edge.local/functions/v1/astor-trusted-verify',{method,headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+t},...method==='POST'?{body:JSON.stringify(data)}:{}});
}
test('configuration defaults closed, rejects protected hosts and invalid origins',()=>{
 assert.ok(config());assert.equal(config({ASTOR_VERIFIER_MODE:undefined}),null);assert.equal(config({ASTOR_VERIFIER_ORIGIN:'http://0.0.0.0:4173'}),null);
 assert.equal(config({SUPABASE_URL:'https://aimtrvetnzlomcnddumf.supabase.co',ASTOR_VERIFIER_MODE:'synthetic-staging',ASTOR_VERIFIER_PROJECT_REF:'aimtrvetnzlomcnddumf',ASTOR_VERIFIER_ORIGIN:'https://dummy.invalid'}),null);
 assert.equal(config({SUPABASE_SERVICE_ROLE_KEY:anon}),null);assert.equal(config({SUPABASE_URL:'http://other.invalid'}),null);
});
test('Edge authenticates, reserves and hashes bytes; returns minimal response',async()=>{
 const {handler,calls}=fixture(),r=await handler(request());assert.equal(r.status,200);assert.deepEqual(await r.json(),{verified:true,phase:'review',version:3});
 assert.equal(r.headers.get('Access-Control-Allow-Origin'),front);assert.equal(calls.length,5);assert.equal(calls[1].body.p_session,sid);assert.equal(calls[1].body.p_actor,actor);
 assert.ok(calls.slice(2,4).every(c=>c.token==='Bearer '+token));assert.equal(calls[4].body.p_attempt,attempt);assert.equal(calls[4].body.p_left_sha,sha(left));
});
test('CORS exact, server disabled, oversized and unknown input denied',async()=>{
 const {handler,calls}=fixture();assert.equal((await handler(request(body,front,token,'OPTIONS'))).status,204);
 const wrong=await handler(request(body,'https://other.invalid'));assert.equal(wrong.status,403);assert.equal(wrong.headers.get('Access-Control-Allow-Origin'),null);
 assert.equal((await createHandler(null)(request())).status,503);assert.notEqual((await handler(request({...body,actor}))).status,200);
 assert.notEqual((await handler(request({...body,extra:'a'.repeat(3000)}))).status,200);assert.equal(calls.length,0);
});
for(const [name,opts,status] of [['invalid session',{invalidSession:true},403],['quota exhausted',{quota:true},429],['hash mismatch',{badHash:true},403],['bad route',{badPath:true},403],['missing',{missing:true},403]]){
 test('Edge rejects '+name,async()=>{const {handler,calls}=fixture(opts);assert.equal((await handler(request())).status,status);assert.ok(!calls.some(c=>c.path.endsWith('confirm')));});
}

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createVerifier} from './full-stack/trusted-verifier.mjs';
const id='12345678-1234-1234-1234-123456789012',e='12345678-1234-1234-1234-123456789013',actor='12345678-1234-1234-1234-123456789014';
const left=Buffer.from('left-pattern'),right=Buffer.from('right-pattern'),sha=x=>createHash('sha256').update(x).digest('hex');
const input={orderId:id,version:3,evidenceId:e,phase:'review'};
function fixture({user=actor,anon=false,wrong=false,missing=false,oversized=false,pathOverride,version=3}={}){
 const calls=[];
 const spec={orderId:id,evidenceId:e,version,phase:'review',leftPath:pathOverride||id+'/'+e+'/left.png',rightPath:id+'/'+e+'/right.png',leftSha:sha(left),rightSha:sha(right),fingerprint:{fixture:true}};
 const fetcher=async(u,opts)=>{
  calls.push({path:u.pathname,method:opts.method,token:opts.headers.Authorization,body:opts.body&&JSON.parse(opts.body)});
  assert.equal(u.origin,'http://127.0.0.1:54321');assert.equal(opts.redirect,'error');
  if(u.pathname==='/auth/v1/user')return Response.json({id:user,is_anonymous:anon});
  if(u.pathname.endsWith('prepare'))return Response.json(spec);
  if(u.pathname.endsWith('confirm'))return Response.json({verified:true});
  if(missing)return new Response('',{status:404});
  if(oversized)return new Response(new Uint8Array(10*1024*1024+1));
  return new Response(u.pathname.endsWith('left.png')?(wrong?right:left):right);
 };
 return {calls,verify:createVerifier({origin:'http://127.0.0.1:54321',anon:'local-anon',service:'local-service',fetcher})};
}
test('trusted gate verifies GoTrue, server paths, exact bytes and sends service-only proof',async()=>{
 const {verify,calls}=fixture();assert.equal((await verify('fake.jwt.sig',input)).verified,true);
 assert.equal(calls.length,5);assert.equal(calls[0].token,'Bearer fake.jwt.sig');
 assert.equal(calls[1].token,'Bearer local-service');assert.equal(calls[1].body.p_actor,actor);
 assert.ok(calls.slice(2,4).every(x=>x.token==='Bearer fake.jwt.sig'));
 assert.equal(calls[4].body.p_left_sha,sha(left));assert.equal(calls[4].body.p_right_sha,sha(right));
});
for(const [name,opts] of [['wrong bytes',{wrong:true}],['missing bytes',{missing:true}],['large bytes',{oversized:true}],['invalid path',{pathOverride:'https://other.example/file'}],['stale version',{version:2}],['anonymous account',{anon:true}]]){
 test('trusted gate denies '+name,async()=>{const {verify,calls}=fixture(opts);await assert.rejects(verify('fake.jwt.sig',input));assert.ok(!calls.some(c=>c.path.endsWith('confirm')));});
}
test('trusted gate rejects additional actor or hash fields and remote host',async()=>{
 const {verify,calls}=fixture();await assert.rejects(verify('fake.jwt.sig',{...input,p_actor:actor}));assert.equal(calls.length,0);
 assert.throws(()=>createVerifier({origin:'https://example.supabase.co',anon:'a',service:'b'}));
});

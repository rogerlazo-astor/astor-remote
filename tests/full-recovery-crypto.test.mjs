import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {seal,openSealed} from './full-stack/full-recovery-bundle.mjs';
test('archive encrypted and authenticated with unique nonce',()=>{
 const key=randomBytes(32),plain=Buffer.from('TEST-PHANTOM-RECORD'),a=seal(plain,key),b=seal(plain,key);
 assert(!a.includes(plain));assert.notDeepEqual(a,b);assert.deepEqual(openSealed(a,key),plain);assert.deepEqual(openSealed(b,key),plain);
});
test('modified archives, wrong key, truncation and invalid key fail closed',()=>{
 const key=randomBytes(32),blob=seal(Buffer.from('TEST-PHANTOM-RECORD'),key);
 for(const index of [0,12,blob.length-1]){const x=Buffer.from(blob);x[index]^=1;assert.throws(()=>openSealed(x,key));}
 assert.throws(()=>openSealed(blob,randomBytes(32)));assert.throws(()=>openSealed(blob.subarray(0,-1),key));assert.throws(()=>openSealed(blob,randomBytes(16)));
});

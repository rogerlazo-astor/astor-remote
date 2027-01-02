// Whole synthetic application dataset, not a portable dump of hosted Supabase or production.
import assert from 'node:assert/strict';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {hash,migrationFiles} from './recovery-bundle.mjs';
const root=new URL('../../',import.meta.url);
const mode='astor-synthetic-full-pilot-v1',aad=Buffer.from(mode),limit=32*1024*1024;
const schemaHash=()=>hash(Buffer.concat(['tests/full-stack/bootstrap.sql',...migrationFiles].map(f=>readFileSync(new URL(f,root)))));
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const safeRef=/^TEST-[A-Z0-9][A-Z0-9_-]{1,79}$/;
const buckets=['astor-intake-pilot','astor-measure-pilot','astor-rx-pilot'];
export const tableNames=[
 'auth.users','auth.identities','public.astor_profiles','public.astor_cases','public.astor_case_files',
 'public.astor_intake_members','public.astor_intake_cases','astor_intake_private.events',
 'public.astor_remote_leads','public.astor_catalog_reference','public.astor_quote_price_approvals',
 'public.astor_rx_requests','astor_intake_private.rx_events','astor_order_private.operators',
 'astor_order_private.orders','astor_order_private.measure_evidence','astor_order_private.events',
 'astor_order_private.pilot_admission_control','astor_order_private.pilot_admissions','astor_order_private.pilot_admission_events'
];
const quota='astor_order_private.verifier_attempts';
const qi=x=>'"'+x.replace(/"/g,'""')+'"';
const qt=t=>t.split('.').map(qi).join('.');
const sortRows=a=>a.map(x=>JSON.stringify(x)).sort();
const equalRows=(a,b)=>assert.equal(hash(JSON.stringify(sortRows(a))),hash(JSON.stringify(sortRows(b))),'Restored row-set digest mismatch');
const readRows=async(db,t)=>(await db.query('select to_jsonb(t) row from '+qt(t)+' t order by to_jsonb(t)::text')).rows.map(r=>r.row);
async function inventory(db){
 const names=(await db.query("select schemaname||'.'||tablename as t from pg_tables where schemaname in ('astor_order_private','astor_intake_private') or (schemaname='public' and tablename like 'astor_%') order by 1")).rows.map(r=>r.t);
 assert.deepEqual(names,[...tableNames.filter(t=>!t.startsWith('auth.')),quota].sort(),'Unknown or missing pilot table: stop rather than omit it');
 const b=(await db.query('select id,public,file_size_limit,allowed_mime_types from storage.buckets order by id')).rows;assert.deepEqual(b.map(x=>x.id),buckets);assert(b.every(x=>x.public===false));
 return b;
}
const files=async db=>(await db.query('select bucket_id as bucket,name as path from storage.objects order by 1,2')).rows;
export function seal(plain,key){
 assert(Buffer.isBuffer(key)&&key.length===32&&Buffer.isBuffer(plain)&&plain.length<=limit);
 const nonce=randomBytes(12),c=createCipheriv('aes-256-gcm',key,nonce);c.setAAD(aad);
 return Buffer.concat([nonce,c.update(plain),c.final(),c.getAuthTag()]);
}
export function openSealed(blob,key){
 assert(Buffer.isBuffer(key)&&key.length===32&&blob.length>=28&&blob.length<=limit+28);
 const d=createDecipheriv('aes-256-gcm',key,blob.subarray(0,12));d.setAAD(aad);d.setAuthTag(blob.subarray(-16));
 return Buffer.concat([d.update(blob.subarray(12,-16)),d.final()]);
}
function validate(payload){
 assert.equal(payload.mode,mode);assert.equal(payload.schemaHash,schemaHash());
 const g=payload.groups;assert.deepEqual(Object.keys(g).sort(),tableNames.slice().sort());assert(Object.values(g).every(Array.isArray));
 const users=Object.values(payload.users);assert(users.length===10&&new Set(users).size===users.length&&users.every(x=>uuid.test(x)));
 assert.equal(g['auth.users'].length,users.length);
 const userRows=g['auth.users'];assert(userRows.every(u=>users.includes(u.id)&&/^astor-ci-[a-z0-9]+@example\.com$/.test(u.email)&&!u.is_anonymous));
 for(const [role,id] of Object.entries(payload.users))assert(userRows.some(u=>u.id===id&&u.email==='astor-ci-'+role+'@example.com'));
 assert(g['auth.identities'].every(i=>users.includes(i.user_id)&&i.provider==='email'));
 assert(g['public.astor_cases'].length===0&&g['public.astor_case_files'].length===0,'Historical stubs must remain empty');
 assert(g['public.astor_intake_cases'].every(r=>r.details?.fixture==='TEST-LEGACY')&&g['public.astor_remote_leads'].every(r=>r.contact_name==='TEST-LEAD'&&r.phone==='000000000'));
 assert(g['public.astor_catalog_reference'].every(r=>r.catalog_version==='TEST-LIST'&&safeRef.test(r.sku)&&r.origin==='fixture'&&!r.published));
 assert(g['public.astor_quote_price_approvals'].every(r=>r.catalog_version==='TEST-LIST'&&safeRef.test(r.sku)));
 assert(g['public.astor_rx_requests'].every(r=>r.consent_version==='synthetic-pilot-v1'));
 assert(g['astor_order_private.orders'].every(o=>safeRef.test(o.quote?.sku)&&o.quote.catalogVersion==='TEST-LIST'&&(!o.documents||o.documents.mode==='synthetic_not_dte')));
 assert.equal(g['astor_order_private.pilot_admission_control'].length,1);assert.equal(g['astor_order_private.pilot_admission_control'][0].accepting,false);
 assert.equal(Number(g['astor_order_private.pilot_admission_control'][0].version),g['astor_order_private.pilot_admission_events'].length+1);
 assert.deepEqual(payload.buckets.map(b=>b.id),buckets);assert(payload.buckets.every(b=>!b.public));
 const known=new Map(),rx=g['public.astor_rx_requests'],orders=g['astor_order_private.orders'];
 for(const r of rx)known.set('astor-rx-pilot/'+r.owner_id+'/'+r.id+'/orden.'+r.extension,null);
 for(const e of g['astor_order_private.measure_evidence'])for(const side of ['left','right'])known.set('astor-measure-pilot/'+e.order_id+'/'+e.id+'/'+side+'.'+e[side+'_ext'],e[side+'_sha']);
 for(const r of g['public.astor_intake_cases'])known.set('astor-intake-pilot/'+r.owner_id+'/'+r.id+'/prescription.png',null);
 const seen=new Set();
 for(const f of payload.objects){const k=f.bucket+'/'+f.path,parts=f.path.split('/');assert(known.has(k)&&!seen.has(k)&&parts.length===3&&uuid.test(parts[0])&&uuid.test(parts[1])&&/^[A-Za-z0-9_.-]+$/.test(parts[2]));seen.add(k);
  assert(['image/png','image/jpeg','application/pdf'].includes(f.mime));const bytes=Buffer.from(f.data,'base64');assert(bytes.length===f.size&&bytes.length>0&&hash(bytes)===f.sha256);if(known.get(k))assert.equal(f.sha256,known.get(k));
 }
 for(const r of rx.filter(r=>r.status!=='draft'))assert(seen.has('astor-rx-pilot/'+r.owner_id+'/'+r.id+'/orden.'+r.extension));
 for(const e of g['astor_order_private.measure_evidence'].filter(e=>['submitted','verified'].includes(e.state)))for(const side of ['left','right'])assert(seen.has('astor-measure-pilot/'+e.order_id+'/'+e.id+'/'+side+'.'+e[side+'_ext']));
 assert(orders.length>=3&&orders.some(o=>o.status==='held')&&orders.some(o=>o.status==='delivered'));
 assert(g['public.astor_remote_leads'].length===1&&g['public.astor_intake_cases'].length===1);
 for(const b of buckets)assert(payload.objects.some(x=>x.bucket===b),'Each private test bucket must be exercised');
 return payload;
}
export async function exportFull({db,users,req,service,archive,keyPath}){
 assert.equal(process.env.ASTOR_LOCAL_TEST_ACK,'isolated-synthetic');
 const key=readFileSync(keyPath);const g={},b=await inventory(db);
 // The caller has stopped test browser activity and paused intake. Read consistent domain rows.
 await db.query('begin isolation level repeatable read read only');
 try{
  for(const table of tableNames)g[table]=await readRows(db,table);
  const before=await files(db),objects=[];
  for(const f of before){assert(buckets.includes(f.bucket));const r=await req('/storage/v1/object/authenticated/'+f.bucket+'/'+f.path,{key:service,token:service});assert(r.ok&&r.bytes.length>0);
   const mime=f.path.endsWith('.png')?'image/png':/\.jpe?g$/.test(f.path)?'image/jpeg':'application/pdf';
   objects.push({...f,mime,size:r.bytes.length,sha256:hash(r.bytes),data:r.bytes.toString('base64')});
  }
  const quotaCount=(await db.query('select count(*)::int n from '+qt(quota))).rows[0].n;
  await db.query('commit');
  // Fresh snapshot comparison: no concurrent application or Storage mutations allowed.
  for(const t of tableNames)equalRows(g[t],await readRows(db,t));
  assert.deepEqual(before,await files(db));for(const f of objects){const r=await req('/storage/v1/object/authenticated/'+f.bucket+'/'+f.path,{key:service,token:service});assert(r.ok&&hash(r.bytes)===f.sha256);}
  const p=validate({mode,schemaHash:schemaHash(),users,groups:g,buckets:b,objects,excludedQuotaCount:quotaCount});
  const raw=Buffer.from(JSON.stringify(p)),enc=seal(raw,key);
  writeFileSync(archive,enc,{flag:'wx',mode:0o600});assert.equal(hash(openSealed(enc,key)),hash(raw),'Archive round-trip mismatch');
  const tampered=Buffer.from(enc);tampered[15]^=1;assert.throws(()=>openSealed(tampered,key));assert.throws(()=>openSealed(enc,randomBytes(32)));
  console.log('FULL BACKUP PASS: encrypted synthetic snapshot, '+tableNames.length+' tables, '+Object.values(g).flat().length+' rows, '+objects.length+' private objects; tamper/wrong key rejected; no session tokens included.');
 }catch(e){await db.query('rollback').catch(()=>{});throw e}
}
export function loadFull(archive,keyPath){assert.equal(process.env.ASTOR_LOCAL_TEST_ACK,'isolated-synthetic');const p=JSON.parse(openSealed(readFileSync(archive),readFileSync(keyPath)).toString('utf8'));return validate(p);}
async function verifyFKs(db){
 // Re-check every FK for restored application/Auth tables after temporarily disabling triggers.
 const fks=(await db.query(`select c.conname, n.nspname||'.'||r.relname src, f.nspname||'.'||rr.relname dst,
 array_agg(a.attname::text order by k.ord) src_cols,array_agg(b.attname::text order by k.ord) dst_cols
 from pg_constraint c join pg_class r on r.oid=c.conrelid join pg_namespace n on n.oid=r.relnamespace
 join pg_class rr on rr.oid=c.confrelid join pg_namespace f on f.oid=rr.relnamespace
 cross join lateral unnest(c.conkey,c.confkey) with ordinality as k(s,d,ord)
 join pg_attribute a on a.attrelid=r.oid and a.attnum=k.s
 join pg_attribute b on b.attrelid=rr.oid and b.attnum=k.d
 where c.contype='f' and n.nspname||'.'||r.relname=any($1::text[]) group by c.oid,c.conname,n.nspname,r.relname,f.nspname,rr.relname`,[tableNames])).rows;
 assert(fks.length>=20);
 for(const f of fks){
  const cols=f.src_cols.map(c=>'s.'+qi(c)),dst=f.dst_cols.map(c=>'d.'+qi(c));
  const invalid=(await db.query('select count(*)::int n from '+qt(f.src)+' s where '+cols.map(c=>c+' is not null').join(' and ')+' and not exists (select 1 from '+qt(f.dst)+' d where '+cols.map((c,i)=>c+'='+dst[i]).join(' and ')+')')).rows[0].n;
  assert.equal(invalid,0,'Foreign-key relationship missing after restore');
 }
 return fks.length;
}
export async function restoreFullRows(db,p){
 validate(p);assert.deepEqual(await inventory(db),p.buckets);
 for(const t of tableNames){const existing=await readRows(db,t);if(t.endsWith('.pilot_admission_control'))assert(existing.length===1&&!existing[0].accepting&&Number(existing[0].version)===1);else assert.equal(existing.length,0,'Nonempty target: restore refused');}
 assert.equal((await files(db)).length,0);assert.equal((await db.query('select count(*)::int n from auth.sessions')).rows[0].n,0);
 await db.query('begin');
 try{
  await db.query('set local session_replication_role=replica');
  await db.query('delete from astor_order_private.pilot_admission_control where singleton');
  for(const t of tableNames){const rows=p.groups[t];if(!rows.length)continue;
   const columns=(await db.query("select attname from pg_attribute where attrelid=$1::regclass and attnum>0 and not attisdropped and attgenerated='' order by attnum",[t])).rows.map(r=>qi(r.attname)),list=columns.join(',');
   await db.query('insert into '+qt(t)+' ('+list+') overriding system value select '+list+' from jsonb_populate_recordset(null::'+qt(t)+',$1::jsonb)',[JSON.stringify(rows)]);
  }
  const fkCount=await verifyFKs(db);
  for(const t of ['astor_intake_private.events','astor_intake_private.rx_events','astor_order_private.events']){
   await db.query("select setval(pg_get_serial_sequence($1,'id'),coalesce((select max(id) from "+qt(t)+"),1),(select count(*)>0 from "+qt(t)+"))",[t]);
  }
  for(const t of tableNames)equalRows(p.groups[t],await readRows(db,t));
  await db.query('commit');console.log('FULL RECOVERY PASS: '+tableNames.length+' exact domain/Auth tables and '+fkCount+' foreign key constraints rechecked; original audit sequence restored; closed by default.');
 }catch(e){await db.query('rollback');throw e}
}
export const storageInventory=files;

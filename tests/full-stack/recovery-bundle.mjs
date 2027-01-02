// Export ONLY one synthetic case from the disposable loopback stack. Never log credentials or bundle content.
// DB rows and Storage bytes are deliberately separate. This is a selected-case recovery rehearsal, not a full DB backup.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),packet=require('../../order-document.rules.js').packet;
export const hash=x=>createHash('sha256').update(x).digest('hex');
export const migrationFiles=['supabase/migrations/20261230_remote_intake_pilot.sql','supabase/migrations/20261230_intake_file_policy_fix.sql','supabase/migrations/20261230_early_prescription_pilot.sql','supabase/migrations/20261230_commercial_leads.sql','supabase/migrations/20261230_catalog_reference_and_routes.sql','supabase/migrations/20261230_prescription_reference_quote.sql','supabase/staging/astor_quote_pilot.sql','supabase/staging/astor_order_pilot.sql','supabase/staging/astor_order_interface_pilot.sql','supabase/staging/astor_measure_evidence_pilot.sql','supabase/staging/astor_trusted_evidence_pilot.sql','supabase/staging/astor_admission_pilot.sql','supabase/staging/astor_verifier_limits_pilot.sql'];
export async function exportCase({db,orderId,users,req,service,dir}){
 assert(dir&&users.patient&&users.patient2&&users.reviewer&&users.dispatch);
 mkdirSync(dir,{recursive:true,mode:0o700});
 const rows=async(sql,p=[])=> (await db.query(sql,p)).rows.map(x=>x.row);
 const ids=Object.values(users);
 const order=(await rows('select to_jsonb(o) row from astor_order_private.orders o where id=$1',[orderId]))[0];
 assert(order?.status==='docs_ready'&&order.quote.sku.startsWith('TEST-')&&order.documents.mode==='synthetic_not_dte');
 const e=(await rows('select to_jsonb(e) row from astor_order_private.measure_evidence e where id=$1',[order.measure_evidence_id]))[0];
 const rx=(await rows('select to_jsonb(r) row from public.astor_rx_requests r where id=$1',[order.rx_id]))[0];
 assert(e?.state==='verified'&&rx?.consent_version==='synthetic-pilot-v1');
 const groups={
 'auth.users':await rows('select to_jsonb(u) row from auth.users u where id=any($1::uuid[])',[ids]),
 'auth.identities':await rows('select to_jsonb(i) row from auth.identities i where user_id=any($1::uuid[])',[ids]),
 'public.astor_profiles':await rows('select to_jsonb(p) row from public.astor_profiles p where user_id=any($1::uuid[])',[ids]),
 'public.astor_intake_members':await rows('select to_jsonb(m) row from public.astor_intake_members m where user_id=any($1::uuid[])',[ids]),
 'public.astor_catalog_reference':await rows("select to_jsonb(c) row from public.astor_catalog_reference c where catalog_version='TEST-LIST' and sku=$1",[order.quote.sku]),
 'public.astor_quote_price_approvals':await rows("select to_jsonb(c) row from public.astor_quote_price_approvals c where catalog_version='TEST-LIST' and sku=$1",[order.quote.sku]),
 'public.astor_rx_requests':[rx],
 'astor_intake_private.rx_events':await rows('select to_jsonb(x) row from astor_intake_private.rx_events x where request_id=$1',[rx.id]),
 'astor_order_private.operators':await rows('select to_jsonb(o) row from astor_order_private.operators o where user_id=any($1::uuid[])',[ids]),
 'astor_order_private.orders':[order],
 'astor_order_private.measure_evidence':[e],
 'astor_order_private.events':await rows('select to_jsonb(x) row from astor_order_private.events x where order_id=$1',[order.id])
 };
 assert.equal(groups['auth.users'].length,ids.length);assert(groups['auth.users'].every(u=>/^astor-ci-[a-z0-9]+@example\.com$/.test(u.email)));
 const data=JSON.stringify(groups);writeFileSync(join(dir,'db-selected-case.json'),data,{mode:0o600});
 const objects=[{bucket:'astor-rx-pilot',path:rx.owner_id+'/'+rx.id+'/orden.'+rx.extension,name:'receta.'+rx.extension},
  {bucket:'astor-measure-pilot',path:order.id+'/'+e.id+'/left.'+e.left_ext,name:'izquierdo.'+e.left_ext,expected:e.left_sha},
  {bucket:'astor-measure-pilot',path:order.id+'/'+e.id+'/right.'+e.right_ext,name:'derecho.'+e.right_ext,expected:e.right_sha}];
 for(const obj of objects){const r=await req('/storage/v1/object/authenticated/'+obj.bucket+'/'+obj.path,{key:service,token:service});assert(r.ok&&r.bytes.length>0);obj.sha256=hash(r.bytes);if(obj.expected)assert.equal(obj.sha256,obj.expected);obj.size=r.bytes.length;writeFileSync(join(dir,obj.name),r.bytes,{mode:0o600});}
 const sample=packet(order);assert(sample.ok);const doc=JSON.stringify(sample);writeFileSync(join(dir,'certificado-muestra.json'),doc,{mode:0o600});
 const manifest={mode:'synthetic-local-selected-case',orderId:order.id,evidenceId:e.id,rxId:rx.id,users,dbSha:hash(data),document:{name:'certificado-muestra.json',sha256:hash(doc)},objects};
 writeFileSync(join(dir,'manifest.json'),JSON.stringify(manifest),{mode:0o600});
 console.log('BACKUP LOCAL: una orden, evidencia, autorización, evento y documento; metadata y tres bytes separados.');
}
export function loadBundle(dir){
 const m=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));assert.equal(m.mode,'synthetic-local-selected-case');
 const b=readFileSync(join(dir,'db-selected-case.json'));assert.equal(hash(b),m.dbSha);
 const groups=JSON.parse(b.toString('utf8'));
 assert(groups['auth.users'].every(u=>/^astor-ci-[a-z0-9]+@example\.com$/.test(u.email)));
 for(const o of m.objects){assert(/^(receta|izquierdo|derecho)[.](png|jpg)$/.test(o.name));const bytes=readFileSync(join(dir,o.name));assert.equal(hash(bytes),o.sha256);assert.equal(bytes.length,o.size);}
 assert.equal(hash(readFileSync(join(dir,m.document.name))),m.document.sha256);
 return {manifest:m,groups};
}
const ordered=['auth.users','auth.identities','public.astor_profiles','public.astor_intake_members','public.astor_catalog_reference','public.astor_quote_price_approvals','public.astor_rx_requests','astor_intake_private.rx_events','astor_order_private.operators','astor_order_private.orders','astor_order_private.measure_evidence','astor_order_private.events'];
export async function restoreRows(db,groups){
 // This function is called only after the caller validates a new disposable local target.
 assert.deepEqual(Object.keys(groups).sort(),ordered.slice().sort());
 await db.query('begin');
 try{
  // Restore authoritative synthetic snapshot while FKs/triggers are suspended for the mutually referring order/evidence.
  // Re-enable immediately on commit and verify all critical relationships, Auth and code paths after restoration.
  await db.query('set local session_replication_role=replica');
  for(const t of ordered){
   const rows=groups[t];assert(Array.isArray(rows));if(!rows.length)continue;
   const cols=(await db.query("select attname from pg_attribute where attrelid=$1::regclass and attnum>0 and not attisdropped and attgenerated='' order by attnum",[t])).rows.map(r=>'"'+r.attname.replace(/"/g,'""')+'"');
   const list=cols.join(',');
   await db.query('insert into '+t+' ('+list+') overriding system value select '+list+' from jsonb_populate_recordset(null::'+t+',$1::jsonb)',[JSON.stringify(rows)]);
  }
  for(const t of ['astor_intake_private.rx_events','astor_order_private.events']){
   await db.query("select setval(pg_get_serial_sequence($1,'id'),coalesce((select max(id) from "+t+"),1),true)",[t]);
  }
  await db.query('commit');
 }catch(e){await db.query('rollback');throw e}
}
export const readSample=order=>packet(order);

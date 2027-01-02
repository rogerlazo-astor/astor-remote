// Candidate only. Copy deliberately into a verified isolated Supabase workdir; never auto-deploy.
import {createHandler,readConfig} from './handler.mjs';
const config=readConfig((name:string)=>Deno.env.get(name));
// Local test diagnostic only: no secrets, URLs, actor IDs or request content.
if(Deno.env.get('ASTOR_VERIFIER_MODE')==='synthetic-local'){
 const u=Deno.env.get('SUPABASE_URL')||'';
 console.log('ASTOR_SYNTHETIC_DIAG',JSON.stringify({configured:Boolean(config),hasAnon:Boolean(Deno.env.get('SUPABASE_ANON_KEY')),hasService:Boolean(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')),originMatches:Deno.env.get('ASTOR_VERIFIER_ORIGIN')==='http://127.0.0.1:4173',localApiShape:u.startsWith('http://kong:8000')||u.startsWith('http://supabase_kong_')||u.startsWith('http://127.0.0.1:54321')}));
}
Deno.serve(createHandler(config));

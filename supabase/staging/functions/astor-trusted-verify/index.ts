// Candidate only. Copy deliberately into a verified isolated Supabase workdir; never auto-deploy.
import {createHandler,readConfig} from './handler.mjs';
const config=readConfig((name:string)=>Deno.env.get(name));
Deno.serve(createHandler(config));

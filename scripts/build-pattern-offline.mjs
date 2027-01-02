import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');
const scripts=[read('measurement.rules.js'),read('pruebas/patron-offline.js')];
if(scripts.some(s=>/<\/script/i.test(s)))throw Error('Unexpected closing tag');
const hashes=scripts.map(s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'").join(' ');
const result=read('pruebas/patron-offline.template.html').replace('__SCRIPT_HASHES__',hashes).replace('__MEASUREMENT_RULES__',()=>scripts[0]).replace('__TOOL_JS__',()=>scripts[1]);
const destination=new URL('pruebas/patron-fisico-offline.html',root);
if(process.argv.includes('--check')){if(readFileSync(destination,'utf8')!==result)throw Error('Offline artifact out of date');console.log('Offline artifact reproducible');}
else writeFileSync(destination,result);

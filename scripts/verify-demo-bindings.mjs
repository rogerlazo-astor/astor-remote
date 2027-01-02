import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [id,network]=process.argv.slice(2);
assert(/^astor-demo-[a-f0-9]{16}$/.test(id)&&network===id+'-net','Unexpected project/network');
const containers=JSON.parse(readFileSync(0,'utf8'));
assert(Array.isArray(containers)&&containers.length>=5,'Unexpected local stack');
const ports=new Set();
for(const c of containers){
 assert(c.Name.endsWith('_'+id)||c.Name.endsWith('-'+id),'Foreign container in demo network');
 assert(Object.keys(c.NetworkSettings.Networks).length===1&&c.NetworkSettings.Networks[network],'Unexpected network attachment');
 assert(!c.HostConfig.Privileged&&c.HostConfig.NetworkMode!=='host','Unsafe container');
 for(const bindings of Object.values(c.NetworkSettings.Ports||{})){
  for(const p of bindings||[]){assert(['127.0.0.1','::1'].includes(p.HostIp),'Non-loopback published port');ports.add(p.HostPort);}
 }
}
assert(ports.has('54321')&&ports.has('54322'),'Missing local API or database mapping');
console.log('PASS actual Docker port bindings: loopback only, dedicated network.');

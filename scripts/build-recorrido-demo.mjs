import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
const root=new URL("../",import.meta.url);
const read=name=>readFileSync(new URL(name,root));
const source=read("pruebas/recorrido-demo.js").toString();
if(/<\/script/i.test(source))throw Error("Closing script tag");
const output=read("pruebas/recorrido-demo.template.html").toString().replace("__HASH__","'sha256-"+createHash("sha256").update(source).digest("base64")+"'").replace("__LOGO__",read("assets/lbm-logo.jpg").toString("base64")).replace("__JS__",()=>source);
const path=new URL("pruebas/recorrido-demo.html",root);
if(process.argv.includes("--check")){if(readFileSync(path,"utf8")!==output)throw Error("Outdated demo");console.log("Demo reproducible");}else writeFileSync(path,output);

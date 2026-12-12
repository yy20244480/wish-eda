import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash}from 'node:crypto';
const demo=path.resolve(process.argv[2]||'out/demo-1796897499030');
const report=JSON.parse(await fs.readFile(path.join(demo,'demo-report.json'),'utf8'));
if(!report.passed||report.cases.length!==5||report.cases.some(c=>!c.passed))throw new Error('只能打包完整通过的真实演示');
const root=path.resolve('submission');await fs.mkdir(root,{recursive:true});
function scrub(value){if(typeof value==='string')return value.replaceAll(process.cwd(),'${WORKSPACE}').replaceAll(process.cwd().replaceAll('\\','/'),'${WORKSPACE}').replaceAll('D:\\JLC','${EDA_PROJECT_ROOT}');if(Array.isArray(value))return value.map(scrub);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,scrub(v)]));return value;}
const summary={recorded_at:report.finished_at,prepared_at:new Date().toISOString(),model:'Qwen2.5-1.5B-Instruct Q4_K_M, llama.cpp b13132, alias wish-local',cases:[]};
for(const c of report.cases){
 const folder=path.join(root,'evidence',c.name);await fs.mkdir(folder,{recursive:true});
 await fs.writeFile(path.join(folder,'case.json'),JSON.stringify(scrub(c),null,2));
 if(c.job.result){
  const source=c.job.result.revisionDir;
  const evidence=JSON.parse(await fs.readFile(path.join(source,'report.json'),'utf8'));
  if(evidence.status!=='passed'||!evidence.model.live||!evidence.schematicCheck.passed||evidence.pcbCheck.drc.state!=='passed'||!evidence.manufacturingValidation.passed)throw new Error('证据检查未通过: '+c.name);
  await fs.cp(path.join(source,'artifacts'),path.join(folder,'artifacts'),{recursive:true,force:false,errorOnExist:true});
  await fs.cp(path.join(source,'native'),path.join(folder,'native'),{recursive:true,force:false,errorOnExist:true});
  await fs.writeFile(path.join(folder,'report.json'),JSON.stringify(scrub(evidence),null,2));
  await fs.copyFile(path.join(source,'plan.json'),path.join(folder,'plan.json'));
  summary.cases.push({name:c.name,passed:true,model_live:true,schematic_passed:true,pcb_passed:true,netlist_verified:evidence.netlistValidation.passed,pcb_nets_verified:evidence.pcbNetValidation.passed,manufacturing_verified:true});
 }else summary.cases.push({name:c.name,passed:true,expected_rejection:true,reason:c.job.error});
 const screenshot=path.join(demo,c.name+'.png');await fs.copyFile(screenshot,path.join(folder,'workbench.png'));
}
await fs.mkdir(path.join(root,'video'),{recursive:true});
for(const name of ['Wish-EDA-demo.webm','Wish-EDA-demo-2x.mp4','Wish-EDA-demo-2x.mp4.json']){try{await fs.copyFile(path.join(demo,name),path.join(root,'video',name));}catch(e){if(e.code!=='ENOENT')throw e;}}
await fs.writeFile(path.join(root,'acceptance-summary.json'),JSON.stringify(summary,null,2));
const manifest={created_at:new Date().toISOString(),files:{}};
async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isDirectory())await walk(file);else if(e.name!=='manifest.json'){const data=await fs.readFile(file);manifest.files[path.relative(root,file).replaceAll('\\','/')]={bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')};}}}
await walk(root);await fs.writeFile(path.join(root,'manifest.json'),JSON.stringify(manifest,null,2));
console.log('Prepared',Object.keys(manifest.files).length,'verified files:',root);

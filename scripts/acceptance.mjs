import fs from 'node:fs/promises';
import path from 'node:path';
import {runDesign,readState}from '../src/agent.mjs';
if(!process.env.EDA_LLM_CONFIG&&!process.env.EDA_LLM_BASE_URL)process.env.EDA_LLM_CONFIG=path.resolve('config/model.local.json');
const selection=process.argv[2]||'all';const root=path.resolve('out/acceptance-'+Date.now());await fs.mkdir(root,{recursive:true});
const prompts={led:'做一块5V、最大电流5mA的红色LED指示板，板框40×30毫米，锁定板宽和板高。',divider:'做一块5V输入电阻分压板，上下电阻均为10kΩ，板框40×30毫米，锁定板宽和板高。',rc:'做一块3.3V信号RC低通滤波板，电阻1kΩ、电容100nF，板框40×30毫米，锁定板宽和板高。'};
const result={started_at:new Date().toISOString(),cases:[]};
try{
 for(const name of ['led','divider','rc']){if(selection!=='all'&&selection!==name)continue;const dir=path.join(root,name);console.log('真实模型与 EDA 案例:',name);const output=await runDesign(dir,undefined,{text:prompts[name]});result.cases.push({name,passed:true,...output});
  if(name==='led'){
   const before=await readState(dir);const changed=await runDesign(dir,undefined,{text:'供电改成3.3V，保持其他要求不变。'});const after=await readState(dir);if(after.spec.supply_v!==3.3||after.revision!==before.revision+1)throw new Error('增量改版结果不符');result.cases.push({name:'incremental',passed:true,...changed});
   const stateFile=path.join(dir,'agent-state.json');
   const original=await fs.readFile(stateFile);let rejected=false;try{await runDesign(dir,undefined,{text:'把板宽改成50毫米。'});}catch(e){if(!e.message.includes('锁定约束冲突'))throw e;rejected=true;}
   if(!rejected||!(await fs.readFile(stateFile)).equals(original))throw new Error('锁定冲突未被安全拒绝');result.cases.push({name:'locked-conflict',passed:true});
  }
 }
 if(!result.cases.length)throw new Error('案例可选 all、led、divider、rc');result.passed=true;
}catch(e){result.passed=false;result.error=e.message;process.exitCode=1;console.error(e.message);}
finally{result.finished_at=new Date().toISOString();await fs.writeFile(path.join(root,'acceptance.json'),JSON.stringify(result,null,2));console.log('验收记录:',root);}

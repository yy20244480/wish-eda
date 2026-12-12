import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID,createHash } from 'node:crypto';
import { JlcClient } from './jlc-client.mjs';
import { validateCircuit,compileCircuit } from './circuit.mjs';
import { interpretCircuit } from './agent-model.mjs';
import {expectedPinNets,validatePcbNets,validateNetlist}from './topology.mjs';
import {inspectManufacturing}from './manufacturing.mjs';
const json=v=>JSON.stringify(v,null,2)+'\n';
const hash=v=>createHash('sha256').update(v).digest('hex');
export async function readState(root){return JSON.parse(await fs.readFile(path.join(root,'agent-state.json'),'utf8'));}
async function files(dir){let list=[];for(const e of await fs.readdir(dir,{withFileTypes:true})){if(e.name.endsWith('.lock'))continue;const f=path.join(dir,e.name);if(e.isDirectory())list.push(...await files(f));else list.push(f);}return list;}
async function fingerprint(dir){const out={};for(const f of (await files(dir)).sort())out[path.relative(dir,f).replaceAll('\\','/')]=hash(await fs.readFile(f));return out;}
async function extract(result,folder){if(!result.files)return result;await fs.mkdir(folder,{recursive:true});for(const file of result.files){if(path.basename(file.name)!==file.name)throw new Error('不安全的导出文件名');const bytes=Buffer.from(file.b64,'base64');if(bytes.length!==file.size)throw new Error('导出文件长度不一致');await fs.writeFile(path.join(folder,file.name),bytes);delete file.b64;}return result;}
async function withProjectLock(root,fn){await fs.mkdir(root,{recursive:true});const lock=path.join(root,'.agent.lock');let f;try{f=await fs.open(lock,'wx');}catch(e){if(e.code==='EEXIST')throw new Error('项目正在执行，请等待已有任务完成');throw e;}try{return await fn();}finally{await f.close();await fs.unlink(lock);}}
export async function runDesign(root,input,{text,env=process.env,progress=console.log}={}){
  root=path.resolve(root);
  return withProjectLock(root,async()=>{
    let previous;try{previous=await readState(root);}catch(e){if(e.code!=='ENOENT')throw e;}
    let proposal;
    try{proposal=text?await interpretCircuit(text,previous?.spec,{env}):{spec:validateCircuit(input,previous?.spec),patch:input,evidence:{live:false,kind:'structured-input'}};}
    catch(e){if(e.evidence){const dir=path.join(root,'rejected');await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,Date.now()+'.json'),json({error:e.message,evidence:e.evidence}));}throw e;}
    const {spec,evidence}=proposal;const plan=compileCircuit(spec);
    if(previous&&(spec.width_mm!==previous.spec.width_mm||spec.height_mm!==previous.spec.height_mm))throw new Error('当前版只支持在现有板框内增量修改，尺寸变化请新建工程');
    const number=(previous?.revision||0)+1;const revisionDir=path.join(root,'revisions',String(number).padStart(4,'0')+'-'+Date.now());await fs.mkdir(revisionDir,{recursive:true});
    const client=new JlcClient({evidenceDir:path.join(revisionDir,'cli')});let session;
    const report={started_at:new Date().toISOString(),revision:number,spec,model:evidence,status:'running',steps:[]};
    const step=async(op,args={})=>{progress(op);const result=(await client.invoke(session,'scripts/agent/native.js',{op,projectName:report.projectName,...args})).value;return extract(result,path.join(revisionDir,'artifacts'));};
    try{
      session=(await client.command(['open','--headless','true'])).value.sessionId;if(!session)throw new Error('EDA 未返回会话');
      let nativeDir,projectFile;
      if(previous){
        const actual=await fingerprint(previous.nativeDir);if(JSON.stringify(actual)!==JSON.stringify(previous.nativeHashes))throw new Error('上个版本的工程文件已被外部编辑，停止自动修改');
        nativeDir=path.join(revisionDir,'native');await fs.cp(previous.nativeDir,nativeDir,{recursive:true,errorOnExist:true,force:false});
        projectFile=path.join(nativeDir,previous.projectFileName);report.projectName=previous.projectName;
        await client.command(['session','close','--session',session,'--destroy']);session=undefined;
        session=(await client.command(['open','--path',projectFile.replaceAll('\\','/'),'--headless','true'])).value.sessionId;
      }else{
        progress('创建原生工程');const p=(await client.invoke(session,'scripts/jlc/create-project.js',{friendlyName:'WishEDA '+spec.kind+' '+Date.now()})).value.project;
        if(!path.isAbsolute(p.teamUuid))throw new Error('未能确认本地工程根目录');
        nativeDir=path.resolve(p.teamUuid,p.friendlyName);projectFile=path.join(nativeDir,p.friendlyName+'.eprj3');report.projectName=p.friendlyName;
      }
      report.nativeDir=nativeDir;report.projectFile=projectFile;
      report.schematic=await step('schematic',{plan,update:Boolean(previous)});
      let schematicCheck;
      for(let attempt=0;attempt<3;attempt++){schematicCheck=await step('schematic-check');report.steps.push({stage:'schematic-check',attempt:attempt+1,passed:schematicCheck.passed,violations:schematicCheck.violations});if(schematicCheck.passed)break;await new Promise(r=>setTimeout(r,500));}
      report.schematicCheck=schematicCheck;if(!schematicCheck.passed)throw new Error('原理图规则检查未通过，详见 report.json');
      const expected=expectedPinNets(plan,report.schematic.records);report.netlistValidation=validateNetlist(expected,await fs.readFile(path.join(revisionDir,'artifacts/netlist.net'),'utf8'));
      report.pcb=await step('pcb',{plan,update:Boolean(previous)});
      report.pcbNetValidation=validatePcbNets(expected,report.pcb.placed);
      if(previous){
        const oldPlan=compileCircuit(previous.spec);report.identityChanges=[];report.positionToleranceMil=0.001;
        for(const old of previous.placed){
          const next=report.pcb.placed.find(c=>c.ref===old.ref);
          const beforePart=oldPlan.components.find(c=>c.ref===old.ref),afterPart=plan.components.find(c=>c.ref===old.ref);
          const changedPart=beforePart.partNumber!==afterPart.partNumber||beforePart.supplierId!==afterPart.supplierId;
          if(!next||(!changedPart&&next.id!==old.id)||Math.abs(next.x-old.x)>0.001||Math.abs(next.y-old.y)>0.001||next.rotation!==old.rotation)throw new Error('PCB 位置或未受影响元件标识保留验证失败: '+old.ref);
          if(next.id!==old.id)report.identityChanges.push({ref:old.ref,before:old.id,after:next.id,reason:'原生导入为替换器件重建 PCB 图元；位号、位置和原理图标识保留'});
        }
      }
      let pcbCheck=await step('pcb-check');
      if(pcbCheck.drc.state!=='passed'){
        const handle=await step('route');const deadline=Date.now()+120000;
        do{await new Promise(r=>setTimeout(r,1000));const status=await step('route-status',{jobId:handle.jobId});report.routeStatus=status;if(['succeeded','completed','failed','cancelled'].includes(status?.state)||['succeeded','completed','failed','cancelled'].includes(status?.status))break;}while(Date.now()<deadline);
        pcbCheck=await step('pcb-check');
      }
      report.pcbCheck=pcbCheck;if(pcbCheck.drc.state!=='passed'||pcbCheck.drc.totalCount!==0||pcbCheck.drc.failedItems!==0)throw new Error('PCB 规则检查未通过，制造导出被阻止');
      for(const before of report.pcb.placed){const after=pcbCheck.placed.find(p=>p.ref===before.ref);if(!after||after.id!==before.id||Math.abs(after.x-before.x)>.001||Math.abs(after.y-before.y)>.001||after.rotation!==before.rotation)throw new Error('布线阶段意外改变元件位置: '+before.ref);}
      report.export=await step('export');
      report.manufacturingValidation=await inspectManufacturing(path.join(revisionDir,'artifacts'),spec);
      // Close our own editor before taking the immutable native snapshot.
      await client.command(['session','close','--session',session,'--destroy']);session=undefined;
      if(!previous){const snapshot=path.join(revisionDir,'native');await fs.cp(nativeDir,snapshot,{recursive:true,errorOnExist:true,force:false});report.originalProjectFile=projectFile;nativeDir=snapshot;projectFile=path.join(snapshot,path.basename(projectFile));}
      const nativeHashes=await fingerprint(nativeDir);
      const state={schema:2,id:previous?.id||randomUUID(),revision:number,spec,projectName:report.projectName,projectFileName:path.basename(projectFile),projectFile,nativeDir,nativeHashes,placed:pcbCheck.placed,revisionDir};
      report.status='passed';report.engineering=plan.engineering;report.projectFile=projectFile;
      await fs.writeFile(path.join(revisionDir,'plan.json'),json(plan));await fs.writeFile(path.join(revisionDir,'report.json'),json(report));
      const temp=path.join(root,'agent-state.json.tmp');await fs.writeFile(temp,json(state));await fs.rename(temp,path.join(root,'agent-state.json'));
      return {status:'passed',root,revision:number,revisionDir,projectFile,model_live:evidence.live,engineering:plan.engineering};
    }catch(e){report.status='failed';report.error=e.message;throw Object.assign(new Error(e.message+'；记录: '+path.join(revisionDir,'report.json')),{report});}
    finally{if(session){try{await client.command(['session','close','--session',session,'--destroy']);}catch(e){report.cleanup_error=e.message;}}report.finished_at=new Date().toISOString();await fs.writeFile(path.join(revisionDir,'report.json'),json(report));}
  });
}

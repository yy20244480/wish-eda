import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {runDesign,readState}from './agent.mjs';
import {modelSettings}from './model.mjs';
import {JlcClient}from './jlc-client.mjs';
const root=path.resolve('out/app/projects');await fs.mkdir(root,{recursive:true});
const configFile=path.resolve('config/model.local.json');
if(!process.env.EDA_LLM_CONFIG)process.env.EDA_LLM_CONFIG=configFile;
try{await fs.access(configFile);}catch{await fs.copyFile('config/model.local.example.json',configFile);}
const token=randomUUID();const jobs=new Map();let busy=false;
const projectDir=id=>{if(!/^[a-zA-Z0-9-]{1,80}$/.test(id))throw new Error('项目标识无效');return path.join(root,id);};
const respond=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
async function body(req){let data='';for await(const c of req){data+=c;if(data.length>20000)throw new Error('请求过大');}return JSON.parse(data||'{}');}
async function projects(){const items=[];for(const id of await fs.readdir(root)){try{const s=await readState(projectDir(id));items.push({id,revision:s.revision,kind:s.spec.kind,spec:s.spec,projectName:s.projectName,revisionDir:path.basename(s.revisionDir)});}catch{}}return items.reverse();}
async function configured(){try{const s=await modelSettings();let online=false;try{const r=await fetch(new URL('models',s.url.href.replace('chat/completions','')),{headers:s.key?{Authorization:'Bearer '+s.key}:{},signal:AbortSignal.timeout(1500)});online=r.ok;}catch{}return {base_url:s.url.href.replace(/\/chat\/completions$/,''),model:s.model,keyConfigured:Boolean(s.key),online};}catch(e){return {online:false,error:e.message};}}
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(req.method!=='GET'){
   const supplied=Buffer.from(req.headers['x-wish-token']||'');const expected=Buffer.from(token);
   if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return respond(res,403,{error:'请从本机 Wish EDA 页面发起操作'});
   if(busy&&url.pathname!=='/api/jobs')return respond(res,409,{error:'工程执行中，请等待结束后再修改配置或打开工程'});
  }
  if(url.pathname==='/'&&req.method==='GET'){const html=(await fs.readFile('web/index.html','utf8')).replace('__WISH_TOKEN__',token);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(html);}
  if(url.pathname==='/api/status')return respond(res,200,{model:await configured(),projects:await projects(),busy});
  if(url.pathname==='/api/config'&&req.method==='POST'){
   const b=await body(req);if(typeof b.base_url!=='string'||typeof b.model!=='string')throw new Error('请填写接口地址和模型名称');
   if(b.apiKey)process.env.EDA_LLM_API_KEY=String(b.apiKey);
   const value={base_url:b.base_url,model:b.model,api_key_env:'EDA_LLM_API_KEY',parameters:{temperature:0,max_tokens:400}};
   // Validate using the same code path before persisting; restore old configuration on failure.
   const old=await fs.readFile(configFile);await fs.writeFile(configFile,JSON.stringify(value,null,2));try{await modelSettings();}catch(e){await fs.writeFile(configFile,old);throw e;}
   return respond(res,200,{saved:true,keyStored:'仅保存在当前服务进程内存，不写入配置文件'});
  }
  if(url.pathname==='/api/model/start'&&req.method==='POST'){
   const r=await promisify(execFile)('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.resolve('scripts/start-local-model.ps1')],{timeout:60000,windowsHide:true});return respond(res,200,{message:r.stdout.trim()});
  }
  if(url.pathname==='/api/jobs'&&req.method==='POST'){
   if(busy)return respond(res,409,{error:'已有工程正在执行，请等待完成'});
   const b=await body(req);if(typeof b.text!=='string'||!b.text.trim())throw new Error('请输入设计需求');
   const id=b.projectId||'board-'+Date.now()+'-'+randomUUID().slice(0,6);const dir=projectDir(id);const jobId=randomUUID();const job={id:jobId,projectId:id,status:'running',logs:[],started_at:new Date().toISOString()};jobs.set(jobId,job);busy=true;
   respond(res,202,{jobId,projectId:id});
   runDesign(dir,undefined,{text:b.text,progress:message=>job.logs.push({at:new Date().toISOString(),message})}).then(result=>{job.status='passed';job.result=result;},e=>{job.status='failed';job.error=e.message;}).finally(()=>{busy=false;job.finished_at=new Date().toISOString();});return;
  }
  if(url.pathname.startsWith('/api/jobs/')&&req.method==='GET'){const job=jobs.get(url.pathname.split('/').at(-1));return respond(res,job?200:404,job||{error:'运行记录不存在'});}
  if(url.pathname==='/api/open'&&req.method==='POST'){const b=await body(req);const state=await readState(projectDir(b.projectId));const client=new JlcClient({evidenceDir:path.join(state.revisionDir,'open-logs')});const result=await client.command(['open','--path',state.projectFile.replaceAll('\\','/'),'--headless','false']);return respond(res,200,{opened:true,sessionId:result.value.sessionId});}
  if(url.pathname.startsWith('/files/')&&req.method==='GET'){
   const pieces=decodeURIComponent(url.pathname).split('/').slice(2);const [id,revision,...names]=pieces;
   if(!revision||!/^\d{4}-\d+$/.test(revision))throw new Error('版本无效');
   const base=path.join(projectDir(id),'revisions',revision);const target=path.resolve(base,...names);const relative=path.relative(base,target);
   if(relative.startsWith('..')||path.isAbsolute(relative)||!/(\.png|\.json|\.csv|\.net|\.zip|\.epro2)$/i.test(target)||relative.startsWith('native'))throw new Error('文件不可访问');
   const data=await fs.readFile(target);const type=target.endsWith('.png')?'image/png':target.endsWith('.json')?'application/json':'application/octet-stream';res.writeHead(200,{'Content-Type':type,'X-Content-Type-Options':'nosniff'});return res.end(data);
  }
  return respond(res,404,{error:'路径不存在'});
 }catch(e){return respond(res,400,{error:e.message});}
});
const port=Number(process.env.WISH_PORT||3210);server.listen(port,'127.0.0.1',()=>console.log('Wish EDA 已启动：http://127.0.0.1:'+port));

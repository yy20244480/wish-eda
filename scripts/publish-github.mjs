import {spawnSync,spawn}from 'node:child_process';
import fs from 'node:fs/promises';
const account=process.argv[2];if(!account||!/^[A-Za-z0-9-]+$/.test(account))throw new Error('需要有效 GitHub 账号名');
const environment={...process.env,GCM_INTERACTIVE:'never',GIT_TERMINAL_PROMPT:'0',GIT_TRACE:'0',GIT_CURL_VERBOSE:'0',GCM_TRACE:'0'};
delete environment.GIT_CURL_VERBOSE;
delete environment.GIT_TRACE_CURL;
const credential=spawnSync('git',['credential-manager','get'],{input:`protocol=https\nhost=github.com\nusername=${account}\n\n`,encoding:'utf8',env:environment,windowsHide:true,timeout:15000});
if(credential.status!==0)throw new Error('尚未取得 GitHub 上传凭据，请完成 Git Credential Manager 授权');
const values=Object.fromEntries(credential.stdout.split(/\r?\n/).filter(l=>l.includes('=')).map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
if(!values.password)throw new Error('GitHub 登录凭据不完整');
async function api(route,options={}){return fetch('https://api.github.com'+route,{...options,headers:{Authorization:'Bearer '+values.password,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'Wish-EDA-publish','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(30000)});}
function git(args){const r=spawnSync('git',args,{encoding:'utf8',env:environment,windowsHide:true});if(r.status!==0)throw new Error('Git 操作失败: '+args[0]);return r.stdout.trim();}
const userResponse=await api('/user');if(!userResponse.ok)throw new Error('GitHub 账号验证失败 HTTP '+userResponse.status);const user=await userResponse.json();
if(user.login.toLowerCase()!==account.toLowerCase())throw new Error('GitHub 授权账号与目标账号不一致');
console.log('已验证 GitHub 账号:',user.login);
let remote=git(['remote']).split(/\r?\n/).includes('origin')?git(['remote','get-url','origin']):null;
let repository;
if(remote){
 const match=remote.match(/^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/);
 if(!match||match[1].toLowerCase()!==user.login.toLowerCase())throw new Error('已有远程仓库与当前账号不符，停止自动发布');
 const response=await api('/repos/'+match[1]+'/'+match[2]);if(!response.ok)throw new Error('远程仓库验证失败 HTTP '+response.status);repository=await response.json();
 if(repository.private||!repository.permissions?.push)throw new Error('远程仓库未公开或没有上传权限');
}else{
 let name='wish-eda';const existing=await api('/repos/'+user.login+'/'+name);
 if(existing.status!==404){if(!existing.ok)throw new Error('仓库名称查询失败 HTTP '+existing.status);name='wish-eda-'+Date.now();}
 const created=await api('/user/repos',{method:'POST',body:JSON.stringify({name,description:'Wish EDA：真实模型驱动嘉立创 EDA 原生工程生成、约束保留、增量改版与制造资料验证',private:false,auto_init:false,has_issues:true})});
 if(created.status!==201)throw new Error('创建公开仓库失败 HTTP '+created.status);
 repository=await created.json();remote=repository.clone_url;git(['remote','add','origin',remote]);console.log('已创建公开仓库:',repository.html_url);
}
await new Promise((resolve,reject)=>{const child=spawn('git',['push','-u','origin','HEAD:main'],{env:environment,stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(new Error('上传失败，退出码 '+code)));});
const local=git(['rev-parse','HEAD']),head=git(['ls-remote','--heads','origin','main']).split(/\s+/)[0];
if(local!==head)throw new Error('远程提交与本地提交不一致');
await fs.mkdir('out',{recursive:true});await fs.writeFile('out/github-publish.json',JSON.stringify({published_at:new Date().toISOString(),account:user.login,repository:repository.html_url,branch:'main',commit:local,verified:true},null,2));
console.log('已核对远程提交:',local);console.log('公开仓库:',repository.html_url);

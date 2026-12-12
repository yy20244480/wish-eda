import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire}from 'node:module';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('out/tools/browsers');
const require=createRequire(path.resolve('out/tools/playwright/package.json'));
const {chromium}=require('./index.js');
const dir=path.resolve('out/demo-'+Date.now());await fs.mkdir(dir,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--disable-background-networking','--no-first-run']});
const context=await browser.newContext({viewport:{width:1440,height:1000},recordVideo:{dir,size:{width:1440,height:1000}}});
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
const report={started_at:new Date().toISOString(),cases:[]};
async function submit(name,text,{projectId,expectFailure=false}={}){
 if(projectId!==undefined){await page.selectOption('#project',projectId);}
 await page.locator('#text').fill(text);console.log('执行真实界面案例:',name);
 const responsePromise=page.waitForResponse(r=>r.url().endsWith('/api/jobs')&&r.request().method()==='POST');await page.locator('#run').click();const response=await responsePromise;const created=await response.json();if(!response.ok())throw new Error(created.error);
 const deadline=Date.now()+240000;let job;
 do{await page.waitForTimeout(1000);job=await page.evaluate(async id=>await(await fetch('/api/jobs/'+id)).json(),created.jobId);if(job.status!=='running')break;}while(Date.now()<deadline);
 if(job.status!==(expectFailure?'failed':'passed'))throw new Error(name+': '+(job.error||'执行超时'));
 if(expectFailure&&!job.error.includes('锁定约束冲突'))throw new Error('失败原因不符: '+job.error);
 await page.waitForFunction(()=>!document.getElementById('run').disabled);await page.waitForTimeout(1000);
 await page.screenshot({path:path.join(dir,name+'.png'),fullPage:true});
 report.cases.push({name,passed:true,job});
 if(!expectFailure){await page.locator('#result').scrollIntoViewIfNeeded();await page.waitForTimeout(1500);await page.evaluate(()=>window.scrollTo(0,0));}
 return job;
}
try{
 await page.goto('http://127.0.0.1:3210');await page.waitForFunction(()=>document.getElementById('modelBadge').textContent.includes('模型已连接'));
 await page.screenshot({path:path.join(dir,'workbench.png'),fullPage:true});await page.waitForTimeout(2000);
 const led=await submit('01-led','做一块5V、最大电流5mA的红色LED指示板，板框40×30毫米，锁定板宽和板高。',{projectId:''});
 const changed=await submit('02-incremental','供电改成3.3V，保持其他要求不变。',{projectId:led.projectId});
 const stateFile=path.join(changed.result.root,'agent-state.json');const before=await fs.readFile(stateFile);
 await submit('03-conflict','把板宽改成50毫米。',{projectId:led.projectId,expectFailure:true});
 if(!(await fs.readFile(stateFile)).equals(before))throw new Error('冲突处理修改了已提交工程');
 await submit('04-divider','做一块5V输入的电阻分压板，上下电阻都用10kΩ，板框40×30毫米，锁定板宽和板高。',{projectId:''});
 await submit('05-rc','做一块3.3V信号的RC低通滤波板，电阻1kΩ，电容100nF，板框40×30毫米，锁定板宽和板高。',{projectId:''});
 if(errors.length)throw new Error('浏览器脚本错误: '+errors.join(';'));
 report.passed=true;console.log('全部真实模型与界面案例通过');
}catch(e){report.passed=false;report.error=e.message;process.exitCode=1;console.error(e.message);await page.screenshot({path:path.join(dir,'failure.png'),fullPage:true}).catch(()=>{});}
finally{const video=page.video();await context.close();if(video)await fs.copyFile(await video.path(),path.join(dir,'Wish-EDA-demo.webm'));await browser.close();report.finished_at=new Date().toISOString();await fs.writeFile(path.join(dir,'demo-report.json'),JSON.stringify(report,null,2));console.log('演示记录:',dir);}

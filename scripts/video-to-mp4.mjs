import http from 'node:http';
import fs from 'node:fs/promises';
import {createReadStream,createWriteStream}from 'node:fs';
import path from 'node:path';
import {pipeline}from 'node:stream/promises';
import {createRequire}from 'node:module';
const input=path.resolve(process.argv[2]||'');const output=path.resolve(process.argv[3]||path.join(path.dirname(input),'Wish-EDA-demo-2x.mp4'));
if(!input.endsWith('.webm'))throw new Error('请输入真实录制的 WebM 文件路径');await fs.access(input);
const require=createRequire(path.resolve('out/tools/playwright/package.json'));const {chromium}=require('./index.js');
let done;const finished=new Promise(resolve=>done=resolve);
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/video'){const stat=await fs.stat(input);res.writeHead(200,{'Content-Type':'video/webm','Content-Length':stat.size});createReadStream(input).pipe(res);return;}
  if(req.url==='/upload'&&req.method==='POST'){await pipeline(req,createWriteStream(output));res.writeHead(200);res.end('ok');done();return;}
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<video id="source" muted src="/video"></video><canvas id="canvas" width="1440" height="1000"></canvas>');return;}
  res.writeHead(404);res.end();
 }catch(e){res.writeHead(500);res.end(e.message);}
});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--autoplay-policy=no-user-gesture-required']});
try{
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
 const result=await page.evaluate(async()=>{
  const video=document.getElementById('source'),canvas=document.getElementById('canvas'),ctx=canvas.getContext('2d');
  if(video.readyState<2)await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(new Error('无法解码原始视频'));});
  const type='video/mp4;codecs=avc1.42E01E';if(!MediaRecorder.isTypeSupported(type))throw new Error('浏览器不支持 MP4 编码');
  const stream=canvas.captureStream(20),recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:2000000});const chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  let drawing=true;function frame(){if(!drawing)return;ctx.drawImage(video,0,0,canvas.width,canvas.height);requestAnimationFrame(frame);}frame();
  const stopped=new Promise(resolve=>recorder.onstop=resolve);recorder.start(1000);video.playbackRate=2;await video.play();await new Promise((resolve,reject)=>{video.onended=resolve;video.onerror=reject;});drawing=false;recorder.stop();await stopped;stream.getTracks().forEach(t=>t.stop());
  const blob=new Blob(chunks,{type:'video/mp4'});const response=await fetch('/upload',{method:'POST',body:blob});if(!response.ok)throw new Error('视频保存失败');return {source_duration_seconds:video.duration,playback_speed:2,bytes:blob.size,type};
 });
 await finished;await fs.writeFile(output+'.json',JSON.stringify({...result,source:path.basename(input),created_at:new Date().toISOString()},null,2));console.log('MP4 saved:',output,JSON.stringify(result));
}finally{await browser.close();server.close();}

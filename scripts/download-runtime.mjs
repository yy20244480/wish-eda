import fs from 'node:fs/promises';
import {createWriteStream,createReadStream} from 'node:fs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
const provenance=JSON.parse(await fs.readFile('out/local-model/provenance.json','utf8'));
const release=await (await fetch('https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/'+encodeURIComponent(provenance.runtime.release),{headers:{'User-Agent':'Wish-EDA'},signal:AbortSignal.timeout(60000)})).json();
const asset=release.assets.find(a=>/bin-win-cpu-x64\.zip$/.test(a.name));
const dir=path.resolve('out/local-model');await fs.mkdir(dir,{recursive:true});
const file=path.join(dir,asset.name);console.log('Runtime',asset.name,Math.round(asset.size/1048576)+' MB');
if(asset.digest!=='sha256:'+provenance.runtime.sha256)throw new Error('Runtime release metadata differs from pinned SHA256');
try{const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);if(h.digest('hex')===provenance.runtime.sha256){await fs.writeFile(path.join(dir,'runtime-provenance.json'),JSON.stringify({release:release.tag_name,source:asset.browser_download_url,sha256:provenance.runtime.sha256,archive:file},null,2));console.log('Runtime already verified');process.exit(0);}}catch(e){if(e.code!=='ENOENT')throw e;}
const count=12,size=Math.ceil(asset.size/count);
const results=await Promise.allSettled(Array.from({length:count},async(_,i)=>{
 const start=i*size,end=Math.min(asset.size-1,start+size-1);const chunk=file+'.chunk-'+i;
 try{if((await fs.stat(chunk)).size===end-start+1)return chunk;}catch{}
 let existing=0;try{existing=(await fs.stat(chunk)).size;}catch{}
 const r=await fetch(asset.browser_download_url,{headers:{Range:`bytes=${start+existing}-${end}`},signal:AbortSignal.timeout(180000)});
 if(r.status!==206)throw new Error('Runtime download requires HTTP range support, got '+r.status);
 await pipeline(Readable.fromWeb(r.body),createWriteStream(chunk,{flags:existing?'a':'w'}));
 if((await fs.stat(chunk)).size!==end-start+1)throw new Error('Runtime chunk length mismatch');
 console.log('Runtime chunk',i+1,'of',count,'complete');return chunk;
}));
for(const r of results)if(r.status==='rejected')throw r.reason;
const out=await fs.open(file+'.assembled','w');const h=createHash('sha256');
try{for(const r of results)for await(const buffer of createReadStream(r.value)){await out.write(buffer);h.update(buffer);}}finally{await out.close();}
const actual=h.digest('hex');if(asset.digest!=='sha256:'+actual)throw new Error('Runtime SHA256 mismatch');
await fs.rename(file+'.assembled',file);
await fs.writeFile(path.join(dir,'runtime-provenance.json'),JSON.stringify({release:release.tag_name,source:asset.browser_download_url,sha256:actual,archive:file},null,2));console.log('Runtime verified:',file);

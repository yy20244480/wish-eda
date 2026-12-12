import fs from 'node:fs/promises';
import { createWriteStream, createReadStream } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import {spawn}from 'node:child_process';
const root = path.resolve('out/local-model'); await fs.mkdir(root, { recursive: true });
async function get(url,headers={},timeout=120000) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Wish-EDA-local-model-setup',...headers }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`Download HTTP ${r.status}: ${new URL(url).hostname}`);
  return r;
}
async function sha256(file) { const h = createHash('sha256'); for await (const chunk of createReadStream(file)) h.update(chunk); return h.digest('hex'); }
async function download(url, file, expected) {
  try { if (expected && await sha256(file) === expected) { console.log('Already verified: ' + path.basename(file)); return; } } catch {}
  let offset=0;try{offset=(await fs.stat(file+'.part')).size;}catch{}
  const r = await get(url,offset?{Range:`bytes=${offset}-`}:{},3600000); if(r.status!==206)offset=0;
  let bytes = offset; let last = 0;
  const body = Readable.fromWeb(r.body); body.on('data', chunk => { bytes += chunk.length; if (Date.now() - last > 15000) { console.log(`${path.basename(file)} ${(bytes / 1048576).toFixed(0)} MB`); last = Date.now(); } });
  await pipeline(body, createWriteStream(file + '.part',{flags:offset?'a':'w'}));
  const actual = await sha256(file + '.part');
  if (expected && actual !== expected) throw new Error('SHA256 mismatch: ' + file);
  await fs.rename(file + '.part', file);
  console.log('Verified ' + path.basename(file) + ' SHA256=' + actual);
}
const release={tag_name:'b13132'};
const asset={name:'llama-b13132-bin-win-cpu-x64.zip',browser_download_url:'https://github.com/ggml-org/llama.cpp/releases/download/b13132/llama-b13132-bin-win-cpu-x64.zip',digest:'sha256:a6e7c6fc3473e09dd2af53cb6a1ee5db97278afa27e8e423d88098e698819938'};
const repo = 'Qwen/Qwen2.5-1.5B-Instruct-GGUF';
const listing = await (await get(`https://modelscope.cn/api/v1/models/${repo}/repo/files?Revision=master&Root=`)).json();
const item = listing.Data?.Files?.find(f => f.Path === 'qwen2.5-1.5b-instruct-q4_k_m.gguf');
// Independently pinned to the SHA256 published on Qwen's official Hugging Face file page.
const expectedModel = '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e';
if (item?.Sha256 !== expectedModel) throw new Error('Model metadata disagrees with pinned official SHA256');
const model = { path: item.Path };
const archive = path.join(root, asset.name); const modelFile = path.join(root, model.path);
await fs.writeFile(path.join(root,'provenance.json'),JSON.stringify({runtime:{release:release.tag_name,archive,source:asset.browser_download_url,sha256:asset.digest.slice(7)},model:{repository:repo,file:modelFile,sha256:expectedModel,license:'Apache-2.0'}},null,2));
const tasks=[];
if(!process.argv.includes('--model-only'))tasks.push(new Promise((resolve,reject)=>{const child=spawn(process.execPath,['--use-env-proxy','scripts/download-runtime.mjs'],{stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(new Error('Runtime download failed: '+code)));}));
if(!process.argv.includes('--runtime-only'))tasks.push(download(`https://modelscope.cn/models/${repo}/resolve/master/${model.path}`,modelFile,expectedModel));
const results=await Promise.allSettled(tasks);for(const result of results)if(result.status==='rejected')throw result.reason;
await fs.writeFile(path.join(root, 'provenance.json'), JSON.stringify({ fetched_at: new Date().toISOString(), runtime: { release: release.tag_name, archive, sha256: await sha256(archive).catch(()=>null), source: asset.browser_download_url }, model: { repository: repo, file: modelFile, sha256: await sha256(modelFile).catch(()=>null), license: 'Apache-2.0' } }, null, 2));
console.log('Downloaded local runtime and model. Extract the runtime archive before starting.');

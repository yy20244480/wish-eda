import fs from 'node:fs/promises';
import path from 'node:path';
import { init, change, load, readJson, json } from '../src/workflow.mjs';
import { check } from '../src/verify.mjs';

const root = path.resolve('out', `demo-${Date.now()}`);
console.log('结构化演示（不调用模型）：5V 创建 → 3.3V 变更 → 板框冲突拒绝 → KiCad 检查');
console.log(json(await init(root, await readJson('examples/led.json'))));
const before = await load(root);
console.log(json(await change(root, await readJson('examples/change.json'))));
const after = await load(root);
if (JSON.stringify(before.ids) !== JSON.stringify(after.ids)) throw new Error('元件标识未保留');
try { await change(root, { width_mm: 50 }); throw new Error('本应拒绝'); }
catch (e) { if (!e.message.includes('锁定约束冲突')) throw e; console.log(`预期拒绝：${e.message}`); }
const verification = await check(root);
console.log(json(verification));
await fs.writeFile(path.join(root, 'demo-summary.json'), json({ mode: 'structured-offline', ids_preserved: true, locked_change_rejected: true, verification_status: verification.status }));
console.log(`演示文件：${root}`);

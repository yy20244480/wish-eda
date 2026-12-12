import fs from 'node:fs/promises';
import path from 'node:path';
import { createDesign, changeDesign, hash, calculate } from './design.mjs';
import { artifacts } from './kicad.mjs';

export const json = value => JSON.stringify(value, null, 2) + '\n';
export async function readJson(file) { return JSON.parse(await fs.readFile(file, 'utf8')); }
export function revisionDir(root, d) {
  if (!Number.isSafeInteger(d.revision) || d.revision < 1) throw new Error('无效版本');
  return path.join(root, 'revisions', String(d.revision).padStart(4, '0'));
}
export async function load(root) {
  const d = await readJson(path.join(root, 'state.json'));
  const dir = revisionDir(root, d);
  if (!d.hashes || !Object.keys(d.hashes).length) throw new Error('缺少文件指纹');
  for (const [name, digest] of Object.entries(d.hashes)) {
    if (name.split('/').some(p => !p || p === '..' || p === '.') || name.includes('\\') || name.includes(':') || path.isAbsolute(name)) throw new Error('无效文件名');
    if (hash(await fs.readFile(path.join(dir, name))) !== digest) throw new Error(`检测到外部编辑: ${name}；v0.1 不支持合并手工编辑，请保留原文件`);
  }
  return d;
}
async function withLock(root, action) {
  await fs.mkdir(root, { recursive: true });
  const lock = path.join(root, '.workflow.lock');
  let handle;
  try { handle = await fs.open(lock, 'wx'); }
  catch (e) { if (e.code === 'EEXIST') throw new Error('工作流正在运行，或上次异常留下 .workflow.lock；确认无运行进程后可删除该文件'); throw e; }
  try { return await action(); }
  finally { await handle.close(); await fs.unlink(lock); }
}
async function save(root, d) {
  calculate(d.spec);
  const files = artifacts(d);
  d.hashes = Object.fromEntries(Object.entries(files).map(([name, data]) => [name, hash(data)]));
  const dir = revisionDir(root, d);
  await fs.mkdir(path.dirname(dir), { recursive: true });
  // Never overwrite an existing revision, even after a previous interrupted save.
  await fs.mkdir(dir);
  for (const [name, content] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), content, { flag: 'wx' });
  }
  await fs.writeFile(path.join(dir, 'revision.json'), json(d), { flag: 'wx' });
  const pending = path.join(root, 'state.json.tmp');
  await fs.writeFile(pending, json(d));
  await fs.rename(pending, path.join(root, 'state.json'));
  return { revision: d.revision, dir, changes: d.changes, calculation: calculate(d.spec) };
}
export async function init(root, spec, source = { kind: 'structured-input' }) {
  return withLock(root, async () => {
    try { await fs.access(path.join(root, 'state.json')); }
    catch (e) { if (e.code !== 'ENOENT') throw e; return save(root, { ...createDesign(spec), source }); }
    throw new Error('项目已经存在，请用 change 追加需求');
  });
}
export async function change(root, patch, source = { kind: 'structured-input' }, expectedRevision) {
  return withLock(root, async () => {
    const before = await load(root);
    if (expectedRevision !== undefined && before.revision !== expectedRevision) throw new Error('模型请求期间项目已变化，请重新提交需求');
    return save(root, { ...changeDesign(before, patch), source });
  });
}
export { withLock };

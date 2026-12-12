import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const exe = process.env.JLCEDA_CLI || 'lceda-pro';
const queries = [
  ['DMT_Project', 'createProject'], ['DMT_Project', 'waitForReady'],
  ['DMT_EditorControl', 'openDocument'], ['DMT_EditorControl', 'waitForDocumentReady'],
  ['SYS_FileSystem', 'getProjectsPaths'],
  ['SCH_SourcePrimitiveComponent', 'add'], ['SCH_SourcePrimitiveComponent', 'update'],
  ['SCH_Drc', 'check'], ['PCB_Drc', 'checkDetailed'],
  ['LIB_Device', 'search'], ['SCH_ManufactureData', 'getNetlistFile']
];
for (const [cls, method] of queries) {
  const args = ['doc', 'api', '--class-name', cls, '--method-name', method];
  const r = spawnSync(exe, args, { encoding: 'utf8', timeout: 20000, windowsHide: true });
  await fs.writeFile(path.resolve('out/jlc-discovery', `${cls}.${method}.json`), r.stdout || JSON.stringify({ error: r.error?.code, status: r.status }));
  console.log(cls + '.' + method, r.stdout || r.error?.message);
}

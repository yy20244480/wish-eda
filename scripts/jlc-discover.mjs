import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const executable = process.env.JLCEDA_CLI || 'lceda-pro';
const directory = path.resolve('out/jlc-discovery');
await fs.mkdir(directory, { recursive: true });
const queries = [
  ['doctor'], ['open', '--help'], ['invoke', '--help'], ['session', 'list'],
  ['doc', 'api', '--help'],
  ['doc', 'api', '--class-name', 'DMT_Project'],
  ['doc', 'api', '--class-name', 'SCH_SourcePrimitiveComponent'],
  ['doc', 'api', '--class-name', 'SCH_Drc'],
  ['doc', 'api', '--class-name', 'PCB_Drc']
];
for (const args of queries) {
  const r = spawnSync(executable, args, { encoding: 'utf8', timeout: 30000, windowsHide: true });
  const name = args.join('_').replaceAll('--', '') + '.json';
  await fs.writeFile(path.join(directory, name), JSON.stringify({ captured_at: new Date().toISOString(), args, exit_code: r.status, error: r.error?.code, stdout: r.stdout, stderr: r.stderr }, null, 2));
  console.log(args.join(' '), r.stdout?.slice(0, 16000) || r.error?.message || r.stderr);
}
console.log('Model configuration present:', Object.fromEntries(['EDA_LLM_BASE_URL', 'EDA_LLM_MODEL', 'EDA_LLM_API_KEY'].map(k => [k, Boolean(process.env[k])])));

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { load, revisionDir, json, withLock } from './workflow.mjs';
import { hash } from './design.mjs';

function run(executable, args) {
  const r = spawnSync(executable, args, { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
  return { code: r.status, error: r.error?.code, output: ((r.stdout ?? '') + (r.stderr ?? '')).slice(-12000) };
}
async function findCli() {
  if (process.env.KICAD_CLI) return process.env.KICAD_CLI;
  if (!run('kicad-cli', ['version']).error) return 'kicad-cli';
  if (process.platform === 'win32') {
    for (const version of ['10.0', '9.0', '8.0']) {
      const candidate = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'KiCad', version, 'bin', 'kicad-cli.exe');
      try { await fs.access(candidate); return candidate; } catch { /* continue discovery */ }
    }
  }
  return null;
}
// Public for report parsing tests; pass requires both process success and a valid empty report.
export function classify(result, report, kind) {
  if (result.error) return 'tool_error';
  if (result.code !== 0) return 'failed';
  if (!report) return 'invalid_report';
  let groups;
  if (kind === 'erc') {
    if (!Array.isArray(report.sheets) || !report.sheets.length || report.sheets.some(s => !Array.isArray(s.violations))) return 'invalid_report';
    groups = report.sheets.map(s => s.violations);
  } else {
    groups = [report.violations, report.unconnected_items, report.schematic_parity];
    if (groups.some(g => !Array.isArray(g))) return 'invalid_report';
  }
  return groups.every(g => g.length === 0) ? 'passed' : 'failed';
}
async function checkUnlocked(root) {
  const d = await load(root); const dir = revisionDir(root, d);
  // Separate run directories prevent an old report from satisfying a new check.
  const reportDir = path.join(dir, 'checks', `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  await fs.mkdir(reportDir, { recursive: true });
  const cli = await findCli();
  const result = { revision: d.revision, input_hashes: d.hashes, checked_at: new Date().toISOString(), status: 'blocked_missing_tool', checks: {}, report_dir: reportDir };
  if (cli) {
    result.tool = { executable: cli, version: run(cli, ['version']) };
    for (const [kind, section, extension] of [['erc', 'sch', 'kicad_sch'], ['drc', 'pcb', 'kicad_pcb']]) {
      const file = path.join(reportDir, `${kind}.json`);
      const execution = run(cli, [section, kind, '--format', 'json', '--severity-all', '--exit-code-violations', ...(kind === 'drc' ? ['--schematic-parity'] : []), '--output', file, path.join(dir, `board.${extension}`)]);
      let report;
      try { report = JSON.parse(await fs.readFile(file, 'utf8')); } catch { /* missing/malformed must fail */ }
      result.checks[kind] = { status: classify(execution, report, kind), execution, report: file };
    }
    // Check that the inputs did not change while KiCad was running.
    await load(root);
    result.status = Object.values(result.checks).every(c => c.status === 'passed') ? 'passed' : 'failed';
  }
  await fs.writeFile(path.join(reportDir, 'verification.json'), json(result));
  await fs.writeFile(path.join(dir, 'verification.json'), json(result));
  return result;
}
export async function check(root) { return withLock(root, () => checkUnlocked(root)); }
export async function exportManufacturing(root) {
  return withLock(root, async () => {
    const verification = await checkUnlocked(root);
    if (verification.status !== 'passed') throw new Error(`制造导出被阻止: ${verification.status}；详见 verification.json`);
    const d = await load(root); const dir = revisionDir(root, d);
    const destination = path.join(dir, 'manufacturing', `${Date.now()}`);
    await fs.mkdir(destination, { recursive: true });
    const cli = verification.tool.executable;
    for (const command of ['gerbers', 'drill']) {
      const execution = run(cli, ['pcb', 'export', command, '--output', destination + path.sep, path.join(dir, 'board.kicad_pcb')]);
      if (execution.code !== 0 || execution.error) throw new Error(`导出 ${command} 失败；目录中的文件不构成完整制造包`);
    }
    await load(root);
    const names = await fs.readdir(destination);
    if (!names.some(n => /\.gbr$/i.test(n)) || !names.some(n => /\.drl$/i.test(n))) throw new Error('导出结果缺少 Gerber 或钻孔文件');
    await fs.copyFile(path.join(dir, 'bom.csv'), path.join(destination, 'bom.csv'));
    const manifest = { revision: d.revision, verification, files: {} };
    for (const name of await fs.readdir(destination)) manifest.files[name] = hash(await fs.readFile(path.join(destination, name)));
    await fs.writeFile(path.join(destination, 'manifest.json'), json(manifest));
    return { status: 'exported', destination, note: 'Generic footprints and unsourced BOM still require engineering review.' };
  });
}

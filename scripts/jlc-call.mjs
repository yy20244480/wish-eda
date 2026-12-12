import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
const r = spawnSync(process.env.JLCEDA_CLI || 'lceda-pro', args, { encoding: 'utf8', timeout: 45000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
const record = { captured_at: new Date().toISOString(), args, exit_code: r.status, error: r.error?.code, stdout: r.stdout, stderr: r.stderr };
const dir = path.resolve('out/jlc-discovery'); await fs.mkdir(dir, { recursive: true });
await fs.writeFile(path.join(dir, `call-${Date.now()}.json`), JSON.stringify(record, null, 2));
try {
  const display = JSON.parse(r.stdout);
  if (display.value?.screenshot?.b64) {
    const png = path.join(dir, `schematic-${Date.now()}.png`);
    await fs.writeFile(png, Buffer.from(display.value.screenshot.b64, 'base64'));
    delete display.value.screenshot.b64; display.value.screenshot.saved_to = png;
  }
  console.log(JSON.stringify(display, null, 2));
} catch { console.log(r.stdout || r.error?.message || r.stderr); }
if (r.error || r.status !== 0) process.exitCode = 1;
else if (!args.includes('--help')) { try { if (JSON.parse(r.stdout).ok !== true) process.exitCode = 1; } catch { process.exitCode = 1; } }

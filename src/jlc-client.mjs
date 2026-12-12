import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
const execute = promisify(execFile);

export function decodeEnvelope(stdout) {
  let envelope;
  try { envelope = JSON.parse(stdout.trim()); } catch { throw new Error('嘉立创 CLI 未返回有效 JSON'); }
  if (envelope.ok !== true) throw new Error(`嘉立创 CLI 失败: ${envelope.error?.code || 'UNKNOWN'} ${envelope.error?.message || ''}`);
  if (envelope.value?.ok === false) throw new Error(`嘉立创业务操作失败: ${envelope.value.error?.code || 'UNKNOWN'} ${envelope.value.error?.message || ''}`);
  return envelope;
}
export class JlcClient {
  constructor({ executable = process.env.JLCEDA_CLI || 'lceda-pro', evidenceDir = 'out/jlc-evidence' } = {}) {
    this.executable = executable; this.evidenceDir = path.resolve(evidenceDir); this.sequence = 0;
  }
  async command(args) {
    const startedAt = new Date().toISOString();
    let stdout = '', stderr = '', failure;
    try { ({ stdout, stderr } = await execute(this.executable, args, { encoding: 'utf8', timeout: 45000, maxBuffer: 16 * 1024 * 1024, windowsHide: true })); }
    catch (e) { stdout = e.stdout || ''; stderr = e.stderr || ''; failure = e.code || e.message; }
    await fs.mkdir(this.evidenceDir, { recursive: true });
    const evidence = path.join(this.evidenceDir, `${Date.now()}-${++this.sequence}.json`);
    await fs.writeFile(evidence, JSON.stringify({ started_at: startedAt, ended_at: new Date().toISOString(), args, stdout, stderr, failure }, null, 2));
    if (failure) {
      let detail = String(failure);
      if (stdout.trim()) { try { decodeEnvelope(stdout); } catch (e) { detail = e.message; } }
      throw new Error(`嘉立创 CLI 执行失败: ${detail}；记录: ${evidence}。超时不代表编辑器内操作已取消，请检查工程后再重试。`);
    }
    return decodeEnvelope(stdout);
  }
  async invoke(sessionId, script, args = {}) {
    return this.command(['invoke', '--session', sessionId, '--code-file', path.resolve(script), '--args', JSON.stringify(args), '--timeout', '30000']);
  }
}

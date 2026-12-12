import fs from 'node:fs/promises';
import path from 'node:path';
import { JlcClient } from '../src/jlc-client.mjs';

const evidenceDir = path.resolve('out', `jlc-${Date.now()}`);
const client = new JlcClient({ evidenceDir });
let session;
const summary = { started_at: new Date().toISOString(), purpose: '真实嘉立创 EDA 接入测试，不是完整电路或比赛验收', cases: [] };
try {
  console.log('检查嘉立创 EDA 并创建独立隐藏会话……');
  summary.doctor = await client.command(['doctor']);
  session = (await client.command(['open', '--headless', 'true'])).value.sessionId;
  if (!session) throw new Error('没有获得会话 ID');
  summary.environment = (await client.invoke(session, 'scripts/jlc/environment.js')).value;
  const created = (await client.invoke(session, 'scripts/jlc/create-project.js')).value;
  const { projectId, project } = created;
  if (!projectId || !project.teamUuid || !path.isAbsolute(project.teamUuid)) throw new Error('无法确认本地工程目录，请人工核对返回的工程数据');
  const projectDirectory = path.resolve(project.teamUuid, project.friendlyName);
  const relative = path.relative(path.resolve(project.teamUuid), projectDirectory);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('工程路径越界');
  const projectFile = path.join(projectDirectory, project.friendlyName + '.eprj3');
  await fs.access(projectFile);
  summary.project_file = projectFile;
  summary.cases.push({ name: '创建原生工程，核对磁盘文件及单板结构', passed: true });
  console.log('放置真实库器件并修改位号，验证位置与标识……');
  const changed = (await client.invoke(session, 'scripts/jlc/exercise-component.js', { projectId })).value;
  summary.component = changed;
  summary.cases.push({ name: '源 API 放置与修改后回读，保留 ID 和位置', passed: true });
  // Verify persisted source through an independent editor session, not just save()'s return value.
  const sourceFile = path.join(projectDirectory, 'sch', changed.identity.schematicName, changed.identity.pageName + '.esch2');
  const deadline = Date.now() + 10000;
  let source;
  do {
    source = await fs.readFile(sourceFile, 'utf8');
    if (source.includes(changed.after.value.primitiveId) && source.includes('R_LED')) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  } while (Date.now() < deadline);
  if (!source.includes(changed.after.value.primitiveId) || !source.includes('R_LED')) throw new Error('磁盘源文件中未找到修改结果');
  await client.command(['session', 'close', '--session', session, '--destroy']); session = undefined;
  session = (await client.command(['open', '--path', projectFile.replaceAll('\\', '/'), '--headless', 'true'])).value.sessionId;
  if (!session) throw new Error('无法重开工程');
  console.log('重新打开工程，执行原理图检查并导出真实截图……');
  const inspection = (await client.invoke(session, 'scripts/jlc/inspect-and-check.js', { projectFriendlyName: project.friendlyName })).value;
  if (inspection.component.primitiveId !== changed.after.value.primitiveId) throw new Error('重开后器件 ID 不一致');
  const screenshot = path.join(evidenceDir, 'schematic.png');
  const bytes = Buffer.from(inspection.screenshot.b64, 'base64');
  if (bytes.length !== inspection.screenshot.size || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('截图不是有效 PNG');
  await fs.writeFile(screenshot, bytes);
  delete inspection.screenshot.b64;
  summary.inspection = inspection; summary.screenshot = screenshot;
  summary.cases.push({ name: '保存落盘与独立重开验证、真实规则检查及截图导出', passed: true });
  summary.integration_passed = true;
  console.log(`接入测试完成。工程: ${projectFile}\n截图: ${screenshot}\n原理图检查通过: ${inspection.schematic_check.passed}；该器件未连线，用于验证真实违规报告。`);
} catch (e) {
  summary.integration_passed = false; summary.error = e.message; process.exitCode = 1; console.error(e.message);
} finally {
  if (session) {
    try { await client.command(['session', 'close', '--session', session, '--destroy']); }
    catch (e) { summary.cleanup_error = e.message; process.exitCode = 1; }
  }
  await fs.mkdir(evidenceDir, { recursive: true });
  summary.finished_at = new Date().toISOString();
  await fs.writeFile(path.join(evidenceDir, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log(`运行记录: ${evidenceDir}`);
}

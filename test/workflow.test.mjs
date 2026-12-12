import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { calculate, validateSpec } from '../src/design.mjs';
import { init, change, load, revisionDir, readJson } from '../src/workflow.mjs';
import { interpret } from '../src/model.mjs';
import { check, exportManufacturing, classify } from '../src/verify.mjs';

async function workspace(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wish-eda-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
test('5V → 3.3V adjusts resistor and BOM, retains identities, board and previous revision', async t => {
  const root = await workspace(t);
  await init(root, { locked: ['width_mm', 'height_mm'] });
  const a = await load(root);
  const oldSchematic = await fs.readFile(path.join(revisionDir(root, a), 'board.kicad_sch'), 'utf8');
  await change(root, { supply_v: 3.3 });
  const b = await load(root);
  assert.deepEqual(b.ids, a.ids);
  assert.equal(b.spec.width_mm, 40);
  assert.equal(calculate(b.spec).resistance_ohm, 270);
  assert.equal(calculate(a.spec).resistance_ohm, 620);
  assert.equal(await fs.readFile(path.join(revisionDir(root, a), 'board.kicad_sch'), 'utf8'), oldSchematic);
  const boardA = await fs.readFile(path.join(revisionDir(root, a), 'board.kicad_pcb'), 'utf8');
  const boardB = await fs.readFile(path.join(revisionDir(root, b), 'board.kicad_pcb'), 'utf8');
  assert.equal(boardA.replace('620R', '270R'), boardB);
  assert.match(await fs.readFile(path.join(revisionDir(root, b), 'bom.csv'), 'utf8'), /270 ohm/);
  assert.deepEqual(b.changes, [{ field: 'supply_v', before: 5, after: 3.3 }]);
});
test('conflicting locks, out-of-range and unsupported changes leave project untouched', async t => {
  const root = await workspace(t); await init(root, { locked: ['width_mm'] });
  const before = await fs.readFile(path.join(root, 'state.json'), 'utf8');
  for (const patch of [{ width_mm: 60 }, { supply_v: 48 }, { supply_v: '3.3' }, { processor: 'ESP32' }, { locked: [] }, {}]) {
    await assert.rejects(change(root, patch));
    assert.equal(await fs.readFile(path.join(root, 'state.json'), 'utf8'), before);
  }
  assert.deepEqual(await fs.readdir(path.join(root, 'revisions')), ['0001']);
});
test('external manual edits are detected before creating any revision', async t => {
  const root = await workspace(t); await init(root, {}); const a = await load(root);
  await fs.appendFile(path.join(revisionDir(root, a), 'board.kicad_pcb'), '\n; manual edit');
  await assert.rejects(change(root, { supply_v: 3.3 }), /外部编辑/);
  assert.deepEqual(await fs.readdir(path.join(root, 'revisions')), ['0001']);
});
test('stale model proposal and simultaneous writers cannot overwrite a revision', async t => {
  const root = await workspace(t); await init(root, {});
  await change(root, { supply_v: 3.3 });
  await assert.rejects(change(root, { current_ma: 8 }, {}, 1), /项目已变化/);
  const results = await Promise.allSettled([change(root, { supply_v: 5 }), change(root, { current_ma: 10 })]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await load(root)).revision, 3);
});
test('E24 selection respects nominal requested current and 50% resistor derating across supported range', () => {
  for (const supply_v of [2.5, 3.3, 5, 9, 12]) for (const current_ma of [1, 5, 15]) {
    const c = calculate(validateSpec({ supply_v, current_ma }));
    assert.ok(c.nominal_current_ma <= current_ma + 1e-8);
    assert.ok(c.resistor_power_w * 2 <= c.resistor_rating_w);
  }
  for (const input of [{ supply_v: NaN }, { locked: ['missing'] }, JSON.parse('{"__proto__":{}}'), { constructor: 1 }]) assert.throws(() => validateSpec(input));
});
test('model adapter sends actual chat-completions request; rejects malformed and unsupported outputs', async () => {
  const env = { EDA_LLM_BASE_URL: 'https://example.test/v1', EDA_LLM_API_KEY: 'test-secret', EDA_LLM_MODEL: 'test-model' };
  const fetcher = async (url, options) => {
    assert.equal(url.href, 'https://example.test/v1/chat/completions');
    const body = JSON.parse(options.body); assert.equal(body.model, 'test-model');
    assert.equal(body.messages[1].content, '改成 3.3V');
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"supply_v":3.3}' } }] }) };
  };
  const result = await interpret('改成 3.3V', { spec: validateSpec({}) }, { env, fetcher });
  assert.deepEqual(result.value, { supply_v: 3.3 }); assert.equal(result.source.kind, 'llm');
  for (const content of ['not json', '{"command":"delete"}', '{"supply_v":"5"}', '{"error":"unsupported circuit"}']) {
    await assert.rejects(interpret('需求', undefined, { env, fetcher: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) }) }));
  }
  await assert.rejects(interpret('需求', undefined, { env: {} }), /需要/);
});
test('ERC/DRC classifier rejects violations, unconnected nets, parity mismatches and absent reports', () => {
  const ok = { code: 0 };
  const drc = { violations: [], unconnected_items: [], schematic_parity: [] };
  assert.equal(classify(ok, { sheets: [{ violations: [] }] }, 'erc'), 'passed');
  assert.equal(classify(ok, { sheets: [{ violations: [{ severity: 'error' }] }] }, 'erc'), 'failed');
  assert.equal(classify(ok, { sheets: [] }, 'erc'), 'invalid_report');
  assert.equal(classify(ok, drc, 'drc'), 'passed');
  for (const field of Object.keys(drc)) assert.equal(classify(ok, { ...drc, [field]: [{}] }, 'drc'), 'failed');
  assert.equal(classify(ok, undefined, 'erc'), 'invalid_report');
  assert.equal(classify({ code: 5 }, drc, 'drc'), 'failed');
  assert.equal(classify({ error: 'ENOENT' }, drc, 'drc'), 'tool_error');
});
test('unavailable KiCad never permits manufacturing export', async t => {
  const root = await workspace(t); await init(root, {});
  const old = process.env.KICAD_CLI; process.env.KICAD_CLI = path.join(root, 'not-installed.exe');
  t.after(() => { if (old === undefined) delete process.env.KICAD_CLI; else process.env.KICAD_CLI = old; });
  const result = await check(root);
  assert.equal(result.status, 'failed'); assert.equal(result.checks.erc.status, 'tool_error');
  await assert.rejects(exportManufacturing(root), /制造导出被阻止/);
  const d = await load(root);
  await assert.rejects(fs.access(path.join(revisionDir(root, d), 'manufacturing')));
  assert.equal((await readJson(path.join(revisionDir(root, d), 'verification.json'))).status, 'failed');
});
test('CLI records failures with a nonzero exit code', async t => {
  const root = await workspace(t);
  const result = spawnSync(process.execPath, ['src/cli.mjs', 'change', '--project', root, '--patch', 'examples/change.json'], { encoding: 'utf8' });
  assert.equal(result.status, 1); assert.match(result.stderr, /错误/);
});

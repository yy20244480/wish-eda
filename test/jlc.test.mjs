import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEnvelope } from '../src/jlc-client.mjs';
test('嘉立创顶层成功不能掩盖业务失败，日志和空输出不能被当作成功', () => {
  for (const text of ['', 'debug only', '{"ok":false,"error":{"code":"DENIED"}}', '{"ok":true,"value":{"ok":false,"error":{"code":"INVALID"}}}']) assert.throws(() => decodeEnvelope(text));
  assert.equal(decodeEnvelope('\r\n{"ok":true,"value":{"ok":true,"value":{"primitiveId":"123"}}}\n').value.value.primitiveId, '123');
});

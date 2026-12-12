import { createHash, randomUUID } from 'node:crypto';

export const DEFAULTS = { supply_v: 5, current_ma: 5, width_mm: 40, height_mm: 30, locked: [] };
export const FIELDS = ['supply_v', 'current_ma', 'width_mm', 'height_mm'];
export function validateSpec(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('需求必须是 JSON 对象');
  for (const k of Object.keys(input)) if (!Object.hasOwn(DEFAULTS, k)) throw new Error(`不支持的字段: ${k}`);
  const s = { ...DEFAULTS, ...input };
  for (const [key, min, max] of [['supply_v', 2.5, 12], ['current_ma', 1, 15], ['width_mm', 35, 100], ['height_mm', 25, 100]]) {
    if (typeof s[key] !== 'number' || !Number.isFinite(s[key]) || s[key] < min || s[key] > max) throw new Error(`${key} 必须在 ${min}..${max} 范围内`);
  }
  if (!Array.isArray(s.locked) || s.locked.some(k => !FIELDS.includes(k)) || new Set(s.locked).size !== s.locked.length) throw new Error('locked 必须是无重复的支持字段列表');
  return structuredClone(s);
}
export function validatePatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !Object.keys(patch).length) throw new Error('变更必须是非空 JSON 对象');
  for (const key of Object.keys(patch)) if (!FIELDS.includes(key)) throw new Error(`变更不支持字段: ${key}`);
  return patch;
}
export function calculate(s) {
  // Nominal 2.0 V red LED assumption; not a sourced part specification.
  const target = (s.supply_v - 2) / (s.current_ma / 1000);
  const e24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
  const choices = [-1, 0, 1, 2, 3].flatMap(n => e24.map(v => v * 10 ** n));
  const resistance = choices.find(v => v >= target - 1e-9);
  if (!resistance) throw new Error('无法选择限流电阻');
  const current = (s.supply_v - 2) / resistance;
  const power = current ** 2 * resistance;
  const rating = [0.25, 0.5, 1].find(v => v >= power * 2);
  if (!rating) throw new Error('电阻功率超出模板范围');
  return { led_vf_assumed: 2, resistance_ohm: resistance, nominal_current_ma: current * 1000, resistor_power_w: power, resistor_rating_w: rating };
}
export function createDesign(input) {
  return { schema: 1, id: randomUUID(), revision: 1, spec: validateSpec(input), ids: Object.fromEntries(['sheet', 'J1', 'R1', 'D1'].map(k => [k, randomUUID()])), changes: [] };
}
export function changeDesign(before, patch) {
  validatePatch(patch);
  for (const k of before.spec.locked) if (k in patch && patch[k] !== before.spec[k]) throw new Error(`锁定约束冲突: ${k}`);
  const spec = validateSpec({ ...before.spec, ...patch });
  const changes = Object.keys(patch).filter(k => spec[k] !== before.spec[k]).map(field => ({ field, before: before.spec[field], after: spec[field] }));
  if (!changes.length) throw new Error('没有实际变更');
  return { ...structuredClone(before), revision: before.revision + 1, spec, changes };
}
export const hash = text => createHash('sha256').update(text).digest('hex');
// Stable identifiers preserve identity across revisions, including wires and pads.
export function uid(d, name) {
  const h = hash(`${d.id}/${name}`).slice(0, 32).split(''); h[12] = '4'; h[16] = '8';
  const s = h.join(''); return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
export const q = value => JSON.stringify(String(value));
export const fmt = n => Number(n.toFixed(6));

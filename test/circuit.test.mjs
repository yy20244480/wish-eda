import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCircuit,compileCircuit}from '../src/circuit.mjs';
import {expectedPinNets,validateNetlist,validatePcbNets}from '../src/topology.mjs';
test('LED uses conservative current and power limits over supported supplies',()=>{
 for(const supply_v of [2.5,3.3,5,9,12])for(const current_ma of [1,5,10]){try{const p=compileCircuit(validateCircuit({kind:'led',supply_v,current_ma}));assert.ok(p.engineering.max_current_ma<=current_ma+1e-8);assert.ok(p.engineering.max_resistor_power_w<=.05);assert.ok(!p.components.find(c=>c.ref==='R1').partNumber.includes('-'));}catch(e){assert.match(e.message,/超出已验证/);}}
});
test('divider and RC calculations and physical pin topology',()=>{
 const divider=compileCircuit(validateCircuit({kind:'divider'}));assert.equal(divider.engineering.unloaded_output_v,2.5);assert.equal(divider.components.length,4);
 const rc=compileCircuit(validateCircuit({kind:'rc_lowpass'}));assert.ok(Math.abs(rc.engineering.cutoff_hz-1591.54943)<.001);assert.ok(rc.components.some(c=>c.ref==='C1'));
});
test('locked changes, unsupported modules, non-E24 values and unsafe power fail before EDA',()=>{
 const before=validateCircuit({});for(const input of [{width_mm:50},{locked:[]},{kind:'divider'},{current_ma:NaN},{unknown:1}])assert.throws(()=>validateCircuit(input,before));
 assert.throws(()=>validateCircuit({kind:'motor-driver'}));assert.throws(()=>validateCircuit({r_top_ohm:12345}));
 assert.throws(()=>compileCircuit(validateCircuit({kind:'led',supply_v:12,current_ma:10})),/功率/);
});
test('independent graph checks catch swapped LED polarity, shorts and missing PCB pads',()=>{
 const plan={components:[{ref:'D1',pinNets:{A:'LED_A',K:'GND'}}]};
 const expected=expectedPinNets(plan,[{ref:'D1',pins:[{pinNumber:'1',pinName:'A'},{pinNumber:'2',pinName:'K'}]}]);
 const text='PROTEL NETLIST 2.0\n(\nLED_A\nD1-1 LED-A Passive\n)\n(\nGND\nD1-2 LED-K Passive\n)\n';
 assert.equal(validateNetlist(expected,text).passed,true);
 assert.throws(()=>validateNetlist(expected,text.replace('D1-1 LED-A','D1-2 LED-A')));
 assert.equal(validatePcbNets(expected,[{ref:'D1',pads:[{number:'1',net:'LED_A'},{number:'2',net:'GND'}]}]).passed,true);
 assert.throws(()=>validatePcbNets(expected,[{ref:'D1',pads:[{number:'1',net:'GND'},{number:'2',net:'LED_A'}]}]));
 assert.throws(()=>validatePcbNets(expected,[{ref:'D1',pads:[{number:'1',net:'LED_A'}]}]));
});

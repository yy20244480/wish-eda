export function expectedPinNets(plan,records){
  const nets={};
  for(const c of plan.components){const record=records.find(r=>r.ref===c.ref);if(!record)throw new Error('缺少原理图器件: '+c.ref);
    for(const pin of record.pins){let key=pin.pinNumber;if(c.ref==='D1')key=/^(A|ANODE|\+)$/i.test(pin.pinName)?'A':/^(K|C|CATHODE|-)$/i.test(pin.pinName)?'K':null;
      const net=c.pinNets[key];if(!net)throw new Error('无法核对引脚极性或网络');nets[c.ref+'-'+pin.pinNumber]=net;}}
  return nets;
}
export function validatePcbNets(expected,placed){
  const actual={};for(const c of placed)for(const pad of c.pads){const key=c.ref+'-'+pad.number;if(key in actual&&actual[key]!==pad.net)throw new Error('同名焊盘网络冲突');actual[key]=pad.net;}
  for(const [pin,net]of Object.entries(expected))if(actual[pin]!==net)throw new Error('PCB 焊盘网络与设计不符: '+pin+' 应为 '+net+'，实际 '+actual[pin]);
  for(const pin of Object.keys(actual))if(!(pin in expected))throw new Error('PCB 多出未定义焊盘: '+pin);
  return {passed:true,pin_count:Object.keys(expected).length};
}
export function validateNetlist(expected,text){
  if(!text.startsWith('PROTEL NETLIST 2.0'))throw new Error('网表格式不符');const actual={};
  for(const block of text.matchAll(/^\(\r?\n([\s\S]*?)\r?\n\)/gm)){const [net,...pins]=block[1].split(/\r?\n/).map(s=>s.trim()).filter(Boolean);for(const line of pins){const pin=line.split(/\s+/)[0];if(pin in actual&&actual[pin]!==net)throw new Error('网表存在跨网络引脚');actual[pin]=net;}}
  for(const [pin,net]of Object.entries(expected))if(actual[pin]!==net)throw new Error('原理图网表与设计不符: '+pin+' 应为 '+net+'，实际 '+actual[pin]);
  if(Object.keys(actual).length!==Object.keys(expected).length)throw new Error('网表存在额外或缺失引脚');return {passed:true,pin_count:Object.keys(expected).length};
}

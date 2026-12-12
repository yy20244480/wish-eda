const E24 = [10,11,12,13,15,16,18,20,22,24,27,30,33,36,39,43,47,51,56,62,68,75,82,91];
export const circuitDefaults = { kind:'led', supply_v:5, current_ma:5, width_mm:40, height_mm:30, r_top_ohm:10000, r_bottom_ohm:10000, r_ohm:1000, c_nf:100, locked:['width_mm','height_mm'] };
const fields = Object.keys(circuitDefaults);
export function validateCircuit(input, old) {
  if (!input || typeof input!=='object' || Array.isArray(input)) throw new Error('设计规格必须为对象');
  for (const key of Object.keys(input)) if (!fields.includes(key)) throw new Error('不支持的设计字段: '+key);
  if (old) {
    if ('locked' in input) throw new Error('变更不能解除或改写已有锁定');
    if ('kind' in input && input.kind!==old.kind) throw new Error('现有工程不能变更电路类型，请新建工程');
    for (const k of old.locked) if (k in input && input[k]!==old[k]) throw new Error('锁定约束冲突: '+k);
  }
  const s={...circuitDefaults,...old,...input};
  if (!['led','divider','rc_lowpass'].includes(s.kind)) throw new Error('当前支持 LED 指示板、分压板和 RC 低通板，请选择支持的电路');
  for (const [k,min,max] of [['supply_v',2.5,12],['current_ma',1,10],['width_mm',35,100],['height_mm',25,100],['r_top_ohm',1000,100000],['r_bottom_ohm',1000,100000],['r_ohm',100,100000]]) {
    if(typeof s[k]!=='number'||!Number.isFinite(s[k])||s[k]<min||s[k]>max)throw new Error(`${k} 应为 ${min}..${max} 的数值`);
  }
  if(s.c_nf!==100)throw new Error('当前 RC 模块仅验证 100nF 电容');
  if(!Array.isArray(s.locked)||s.locked.some(k=>!fields.includes(k)||k==='locked')||new Set(s.locked).size!==s.locked.length)throw new Error('锁定字段无效');
  for(const k of ['r_top_ohm','r_bottom_ohm','r_ohm']) if(!isE24(s[k]))throw new Error(k+' 必须是 E24 标准值');
  if(old&&Object.keys(input).every(k=>JSON.stringify(s[k])===JSON.stringify(old[k])))throw new Error('没有实际变更');
  return s;
}
export function isE24(r){return E24.some(v=>[-1,0,1,2,3,4].some(p=>Math.abs(v*10**p-r)<1e-6));}
function resistor(r){const p=Math.floor(Math.log10(r))-2;return {partNumber:'0603WAF'+Math.round(r/10**p).toString().padStart(3,'0')+p+'T5E',resistance_ohm:r};}
export function compileCircuit(s) {
  const nets={}, components=[];
  const add=(ref,source,sch,pcb,pinNets)=>components.push({ref,...source,sch,pcb,pinNets});
  const connector=(ref,sch,pcb,pinNets)=>add(ref,{supplierId:'C124375'},sch,pcb,pinNets);
  const engineering={supply_v:s.supply_v,assumptions:['供电容差按 ±5%，电阻容差按 ±1%；未进行瞬态、温升或实物验证。','器件规格来自 EDA 库及其数据表引用；最终制造前需核对实际购买器件。']};
  connector('J1',[220,400],[6,15],{'1':s.kind==='rc_lowpass'?'IN':'VIN','2':'GND'});
  if(s.kind==='led'){
    const target=(s.supply_v*1.05-1.8)/(s.current_ma/1000)/0.99;
    const resistance=Array.from({length:5},(_,p)=>E24.map(v=>v*10**p)).flat().find(r=>r>=Math.max(100,target));
    const maxCurrent=(s.supply_v*1.05-1.8)/(resistance*0.99);
    const power=(s.supply_v*1.05-1.8)**2/(resistance*0.99);
    if(power>0.05||maxCurrent>0.01)throw new Error('超出已验证 LED 模块电阻功率或电流范围');
    add('R1',resistor(resistance),[480,400],[17,12],{'1':'VIN','2':'LED_A'});
    add('D1',{supplierId:'C2286'},[740,400],[27,12],{A:'LED_A',K:'GND'});
    Object.assign(engineering,{resistance_ohm:resistance,max_current_ma:maxCurrent*1000,nominal_current_ma:(s.supply_v-2.1)/resistance*1000,max_resistor_power_w:power,led_vf_range:[1.8,2.4],resistor_rating_w:0.1});
  }else{
    connector('J2',[900,400],[29,15],{'1':'OUT','2':'GND'});
    const resistance=s.kind==='divider'?s.r_top_ohm:s.r_ohm;
    add('R1',resistor(resistance),[460,300],[16,10],{'1':s.kind==='divider'?'VIN':'IN','2':'OUT'});
    if(s.kind==='divider'){
      add('R2',resistor(s.r_bottom_ohm),[700,550],[23,20],{'1':'OUT','2':'GND'});
      Object.assign(engineering,{unloaded_output_v:s.supply_v*s.r_bottom_ohm/(s.r_top_ohm+s.r_bottom_ohm),max_resistor_power_w:(s.supply_v*1.05)**2/((s.r_top_ohm+s.r_bottom_ohm)*0.99)**2*Math.max(s.r_top_ohm,s.r_bottom_ohm)*1.01});
      if(engineering.max_resistor_power_w>0.05)throw new Error('分压电阻功率超过降额范围');
    }else{
      add('C1',{supplierId:'C188621'},[700,550],[23,20],{'1':'OUT','2':'GND'});
      Object.assign(engineering,{cutoff_hz:1/(2*Math.PI*s.r_ohm*100e-9),capacitance_nf:100});
    }
  }
  for(const c of components)for(const [pin,net]of Object.entries(c.pinNets))(nets[net]??=[]).push(c.ref+'.'+pin);
  if(Object.values(nets).some(pins=>pins.length<2))throw new Error('电路存在孤立网络');
  return {spec:s,components,nets,engineering};
}

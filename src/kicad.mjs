import { calculate, uid, q, fmt } from './design.mjs';

const effects = '(effects (font (size 1.27 1.27)))';
const stroke = '(stroke (width 0) (type default))';
function library(name, reference, pins, drawing) {
  return `(symbol "Wish:${name}" (pin_names (offset 0.5)) (in_bom yes) (on_board yes)
    (property "Reference" "${reference}" (at 0 5.08 0) ${effects})
    (property "Value" "${name}" (at 0 -5.08 0) ${effects})
    (symbol "${name}_0_1" ${drawing})
    (symbol "${name}_1_1" ${pins.map(([number, label, x, angle]) => `(pin passive line (at ${x} 0 ${angle}) (length 2.54) (name "${label}" ${effects}) (number "${number}" ${effects}))`).join('\n')}))`;
}
const rect = '(rectangle (start -2.54 1.27) (end 2.54 -1.27) (stroke (width 0.254) (type default)) (fill (type none)))';
const libs = [
  library('Input', 'J', [[1, '+', -5.08, 0], [2, '-', 5.08, 180]], rect),
  library('R', 'R', [[1, '1', -5.08, 0], [2, '2', 5.08, 180]], rect),
  library('LED', 'D', [[2, 'A', -5.08, 0], [1, 'K', 5.08, 180]],
    '(polyline (pts (xy -2.54 2.54) (xy 2.54 0) (xy -2.54 -2.54) (xy -2.54 2.54)) (stroke (width 0.254) (type default)) (fill (type none))) (polyline (pts (xy 2.54 2.54) (xy 2.54 -2.54)) (stroke (width 0.254) (type default)) (fill (type none)))')
].join('\n');

export function schematic(d) {
  const c = calculate(d.spec);
  const items = [['J1', 'Input', 'DC input', 50.8, 50.8, ['VIN', 'GND'], [1, 2]], ['R1', 'R', `${c.resistance_ohm}R`, 101.6, 50.8, ['VIN', 'LED_A'], [1, 2]], ['D1', 'LED', 'Red LED (Vf assumed 2V)', 152.4, 50.8, ['LED_A', 'GND'], [2, 1]]];
  const symbols = items.map(([ref, name, value, x, y, nets, pins]) => {
    const symbol = `(symbol (lib_id "Wish:${name}") (at ${x} ${y} 0) (unit 1) (in_bom yes) (on_board yes) (dnp no) (uuid "${d.ids[ref]}")
      (property "Reference" "${ref}" (at ${x} ${y - 7.62} 0) ${effects})
      (property "Value" ${q(value)} (at ${x} ${y + 7.62} 0) ${effects})
      (property "Footprint" "Wish:${name}" (at ${x} ${y} 0) (effects (font (size 1.27 1.27)) hide))
      ${pins.map(n => `(pin "${n}" (uuid "${uid(d, `${ref}/pin/${n}`)}"))`).join('\n')}
      (instances (project "board" (path "/${d.ids.sheet}" (reference "${ref}") (unit 1)))))`;
    const connections = nets.map((net, i) => {
      const x0 = fmt(x + (i ? 5.08 : -5.08)); const x1 = fmt(x + (i ? 10.16 : -10.16));
      return `(wire (pts (xy ${x0} ${y}) (xy ${x1} ${y})) ${stroke} (uuid "${uid(d, `${ref}/wire/${i}`)}"))
        (label "${net}" (at ${x1} ${y} 0) ${effects} (uuid "${uid(d, `${ref}/label/${i}`)}"))`;
    }).join('\n');
    return symbol + '\n' + connections;
  }).join('\n');
  return `(kicad_sch (version 20231120) (generator "wish_eda") (uuid "${d.ids.sheet}") (paper "A4")
    (lib_symbols ${libs}) ${symbols}
    (sheet_instances (path "/" (page "1"))))\n`;
}

// Positions and topology intentionally fixed in v0.1. Units: mm, pad coordinates local.
const parts = [
  { ref: 'J1', name: 'Input', x: 6, y: 8, pins: [[1, 0, 0, 1, 'VIN'], [2, 0, 2.54, 3, 'GND']] },
  { ref: 'R1', name: 'R', x: 13, y: 8, pins: [[1, 0, 0, 1, 'VIN'], [2, 7.62, 0, 2, 'LED_A']] },
  { ref: 'D1', name: 'LED', x: 26, y: 8, pins: [[2, 0, 0, 2, 'LED_A'], [1, 2.54, 0, 3, 'GND']] }
];
function footprint(d, p, value, standalone = false) {
  const right = Math.max(...p.pins.map(pin => pin[1])) + 1.4;
  const bottom = Math.max(...p.pins.map(pin => pin[2])) + 1.4;
  return `(footprint "${standalone ? p.name : `Wish:${p.name}`}" ${standalone ? '(version 20240108) (generator "wish_eda")' : ''} (layer "F.Cu")
    ${standalone ? '' : `(uuid "${d.ids[p.ref]}") (at ${p.x} ${p.y}) (path "/${d.ids.sheet}/${d.ids[p.ref]}")`}
    (attr through_hole)
    (fp_text reference "${standalone ? 'REF**' : p.ref}" (at 0 -2) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
    (fp_text value ${q(standalone ? p.name : value)} (at 0 4.8) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))
    (fp_rect (start -1.4 -1.4) (end ${right} ${bottom}) (stroke (width 0.05) (type default)) (fill none) (layer "F.CrtYd"))
    ${p.pins.map(([n, x, y, net, label]) => `(pad "${n}" thru_hole ${n === 1 ? 'rect' : 'circle'} (at ${x} ${y}) (size 1.8 1.8) (drill 0.8) (layers "*.Cu" "*.Mask") ${standalone ? '' : `(net ${net} "${label}") (uuid "${uid(d, `${p.ref}/pad/${n}`)}")`})`).join('\n')})`;
}
export function pcb(d) {
  const c = calculate(d.spec);
  const values = { J1: 'DC input', R1: `${c.resistance_ohm}R`, D1: 'Red LED' };
  const footprints = parts.map(p => footprint(d, p, values[p.ref])).join('\n');
  const routes = [[1, 6, 8, 13, 8], [2, 20.62, 8, 26, 8], [3, 28.54, 8, 28.54, 18], [3, 28.54, 18, 6, 18], [3, 6, 18, 6, 10.54]];
  const segments = routes.map(([net, x1, y1, x2, y2], i) => `(segment (start ${x1} ${y1}) (end ${x2} ${y2}) (width 0.4) (layer "F.Cu") (net ${net}) (uuid "${uid(d, `track/${i}`)}"))`).join('\n');
  return `(kicad_pcb (version 20240108) (generator "wish_eda") (general (thickness 1.6)) (paper "A4")
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (36 "B.SilkS" user "b.silkscreen") (37 "F.SilkS" user "f.silkscreen") (38 "B.Mask" user) (39 "F.Mask" user) (44 "Edge.Cuts" user) (47 "F.CrtYd" user) (48 "B.Fab" user) (49 "F.Fab" user))
    (setup (pad_to_mask_clearance 0))
    (net 0 "") (net 1 "VIN") (net 2 "LED_A") (net 3 "GND")
    ${footprints} ${segments}
    (gr_rect (start 0 0) (end ${d.spec.width_mm} ${d.spec.height_mm}) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts") (uuid "${uid(d, 'outline')}")))\n`;
}
export function artifacts(d) {
  const c = calculate(d.spec);
  return {
    'wish.kicad_sym': `(kicad_symbol_lib (version 20231120) (generator "wish_eda") ${libs.replaceAll('"Wish:', '"')})\n`,
    'sym-lib-table': '(sym_lib_table (lib (name "Wish")(type "KiCad")(uri "${KIPRJMOD}/wish.kicad_sym")(options "")(descr "Wish EDA prototype symbols")))\n',
    'fp-lib-table': '(fp_lib_table (lib (name "Wish")(type "KiCad")(uri "${KIPRJMOD}/Wish.pretty")(options "")(descr "Wish EDA generic prototype footprints")))\n',
    ...Object.fromEntries(parts.map(p => [`Wish.pretty/${p.name}.kicad_mod`, footprint(d, p, p.name, true) + '\n'])),
    'board.kicad_sch': schematic(d), 'board.kicad_pcb': pcb(d),
    'board.kicad_pro': JSON.stringify({ meta: { filename: 'board.kicad_pro', version: 1 }, net_settings: { classes: [{ name: 'Default', clearance: 0.2, track_width: 0.4, via_diameter: 0.8, via_drill: 0.4 }], version: 3 } }, null, 2),
    'bom.csv': '\uFEFFReference,Value,Quantity,Footprint,Procurement status\n' + `J1,2-pin 2.54mm input,1,Wish:Input,unsourced\nR1,${c.resistance_ohm} ohm ${c.resistor_rating_w} W,1,Wish:R,unsourced\nD1,Red LED nominal Vf 2V,1,Wish:LED,unsourced\n`,
    'engineering.json': JSON.stringify({ ...c, assumptions: ['Nominal DC supply, no tolerance/transient analysis', 'Red LED Vf=2V is an assumption, not a datasheet limit', 'Generic through-hole footprints need validation against purchased parts', 'No part sourcing, simulation or hardware validation'], placement: parts, topology: { VIN: ['J1.1', 'R1.1'], LED_A: ['R1.2', 'D1.2'], GND: ['J1.2', 'D1.1'] } }, null, 2)
  };
}

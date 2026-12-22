// Ilustraciones de línea propias de Eco. El color sale de currentColor y --relleno.
const pajaro = `
<path class="r" d="M118 338C84 300 76 244 92 196C82 150 104 92 164 82C222 74 262 112 262 162C262 188 254 204 262 226C284 282 252 332 200 344C170 350 138 350 118 338Z"/>
<path d="M150 84C142 62 150 44 166 34C166 50 172 58 180 62C184 46 196 36 212 36C206 50 208 62 212 82"/>
<path class="r" d="M100 146C70 140 46 152 34 174C56 174 74 180 92 190"/>
<path class="r" d="M92 190C76 192 62 202 58 216C76 214 88 210 96 204"/>
<circle class="b" cx="140" cy="140" r="19"/><circle class="p" cx="134" cy="142" r="7"/>
<path d="M118 106C128 98 142 96 152 100"/>
<path d="M176 224C214 214 248 240 246 296C214 304 180 282 176 224Z"/><path d="M192 242C210 250 222 266 226 284M210 236C224 244 234 256 238 270"/>
<path d="M236 326C262 344 276 366 280 394M220 340C238 356 248 376 250 398"/>
<path d="M146 348L142 386M142 386L122 392M142 386L144 396M142 386L160 390M186 348L188 386M188 386L168 392M188 386L190 396M188 386L206 390"/>
<path d="M112 300C122 306 132 306 140 300M148 312C158 318 168 318 176 312M118 270C128 276 138 276 146 270"/>`;
export const loro = `<svg class="loro" viewBox="0 0 470 420" role="img" aria-label="Un pájaro con el pico abierto cuya silueta se repite como un eco">
<g class="e3" transform="translate(180)">${pajaro}</g><g class="e2" transform="translate(120)">${pajaro}</g><g class="e1" transform="translate(62)">${pajaro}</g><g>${pajaro}</g></svg>`;

const s = d => `<svg class="dibujo" viewBox="0 0 160 120" aria-hidden="true">${d}</svg>`;
const cara = (x, y) => `<circle class="p" cx="${x}" cy="${y}" r="3"/><circle class="p" cx="${x + 20}" cy="${y}" r="3"/><path d="M${x + 5} ${y + 9}Q${x + 10} ${y + 15} ${x + 15} ${y + 9}"/>`;
export const temas = {
  rutina: s(`<path class="b" d="M42 48H106V78Q106 102 82 102H66Q42 102 42 78Z"/><path d="M106 56Q128 54 126 70Q124 86 104 84M30 110H120M58 36Q52 28 58 20T58 6M76 36Q70 28 76 20T76 6M94 36Q88 28 94 20T94 6"/>${cara(64, 68)}`),
  trabajo: s(`<rect class="b" x="34" y="34" width="92" height="58" rx="7"/><path d="M62 34V22Q62 16 68 16H92Q98 16 98 22V34M34 52H126M74 48H86V57H74ZM56 92L50 112H40M104 92L112 112H122M126 60L144 48M34 60L18 74"/>${cara(70, 68)}`),
  alemania: s(`<path class="b" d="M36 108V52L80 14L124 52V108Z"/><path d="M26 60L80 12L134 60M104 32V16H114V41M50 58H68V76H50ZM59 58V76M50 67H68M92 108V72H110V108M16 108H144M72 34H88M80 28V40M40 90H84M56 90V108"/>`),
  ocio: s(`<path class="b" d="M44 100L66 42L90 78L104 58L130 100Z"/><circle class="b" cx="116" cy="30" r="15"/><path d="M18 100H146M116 8V3M94 30H89M138 30H144M132 14L136 10M100 14L96 10M57 66L66 62L74 68M107 28H115M117 28H125M107 28V32H115V28M117 28V32H125V28"/>`),
};
export const icono = {
  altavoz: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9H8L13 5V19L8 15H4ZM16 9Q18 12 16 15M19 6Q23 12 19 18"/></svg>',
  micro: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11Q5 18 12 18T19 11M12 18V22"/></svg>',
};

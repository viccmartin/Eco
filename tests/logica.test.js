import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../js/logica.js';

const guia = JSON.parse(readFileSync(new URL('../guia.json', import.meta.url), 'utf8'));
const HOY = '2026-12-30';
const base = { guia, propias: [], repasos: {}, inicio: HOY, modo: 'completa', hoy: HOY };

test('la guía está completa y sus ids no se repiten', () => {
  assert.equal(guia.unidades.length, 28);
  const ids = guia.unidades.flatMap(u => u.frases.map(f => f.id));
  assert.equal(ids.length, 280);
  assert.equal(new Set(ids).size, 280);
  for (const u of guia.unidades) { assert.ok(guia.temas[u.tema]); assert.equal(u.ideas.length, 3); assert.equal(u.vocabulario.length, 8); assert.ok(u.libros.length); for (const f of u.frases) assert.ok(f.de && f.es); }
  for (const c of Object.keys(guia.refuerzos)) assert.ok(L.CATEGORIAS[c]);
});
test('las fechas cruzan mes, año y cambio de hora', () => {
  assert.equal(L.sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(L.sumarDias('2026-03-28', 2), '2026-03-30');
  assert.equal(L.lunesDe('2026-12-27'), '2026-12-21');
  assert.equal(L.lunesDe('2026-12-21'), '2026-12-21');
});
test('los repasos siguen 1, 3, 7, 14 y 30 días', () => {
  let r, dia = HOY; const saltos = [];
  for (let i = 0; i < 6; i++) { r = L.calificar(r, 'bien', dia); saltos.push(Math.round((new Date(r.proximo) - new Date(dia)) / 864e5)); dia = r.proximo; }
  assert.deepEqual(saltos, [1, 3, 7, 14, 30, 30]);
  assert.ok(L.dominada(r));
  const f = L.calificar(r, 'fallo', dia);
  assert.equal(f.proximo, L.sumarDias(dia, 1));
  assert.ok(!L.dominada(f));
});
test('repetir el mismo día no sube de nivel', () => {
  const a = L.calificar(undefined, 'bien', HOY), b = L.calificar(a, 'bien', HOY);
  assert.equal(b.nivel, 1); assert.equal(b.proximo, a.proximo);
});
test('la racha aguanta hoy sin practicar y se corta con un hueco', () => {
  const s = d => ({ dia: d, segundos: 600 });
  const r = (...d) => L.racha(L.segundosPorDia(d.map(s)), HOY);
  assert.equal(r('2026-12-29', '2026-12-28'), 2);
  assert.equal(r(HOY, '2026-12-29'), 2);
  assert.equal(r('2026-12-28'), 0);
  assert.equal(L.racha({ [HOY]: 100 }, HOY), 0);
});
test('el plan mezcla frases nuevas y repasos pendientes', () => {
  const p = L.planDelDia(base);
  assert.equal(p.unidad.nivel, 'A2'); assert.equal(p.nuevas.length, 5); assert.equal(p.repaso.length, 5);
  const repasos = { 'ayer-1': { nivel: 1, proximo: '2026-12-01' }, 'ayer-2': { nivel: 1, proximo: '2027-01-05' } };
  assert.deepEqual(L.planDelDia({ ...base, repasos }).pendientes.map(f => f.id), ['ayer-1']);
  assert.equal(L.planDelDia({ ...base, propias: [{ id: 'p1', de: 'x', es: 'y' }] }).nuevas[0].id, 'p1');
});
test('sin nada pendiente sigue habiendo práctica', () => {
  const repasos = Object.fromEntries(guia.unidades.flatMap(u => u.frases).map(f => [f.id, { nivel: 5, proximo: '2027-02-01' }]));
  assert.ok(L.planDelDia({ ...base, repasos }).repaso.length > 0);
});
test('el tema del día es al azar, estable y no se repite en la ronda', () => {
  const t = d => L.temaDelDia(guia, HOY, L.sumarDias(HOY, d)).unidad.id;
  const ronda = r => Array.from({ length: 28 }, (_, i) => t(r * 28 + i));
  assert.equal(new Set(ronda(0)).size, 28);
  assert.deepEqual(ronda(0), ronda(0));
  assert.notDeepEqual(ronda(0), ronda(1));
  assert.notDeepEqual(ronda(0), guia.unidades.map(u => u.id));
  assert.equal(L.temaDelDia(guia, HOY, L.sumarDias(HOY, -1)), null);
  assert.equal(L.inicioCronograma([{ dia: '2026-12-24' }, { dia: '2026-12-22' }], HOY), '2026-12-22');
});
test('el mes se muestra en semanas completas', () => {
  const f = L.diasDelMes('2027-02');
  assert.equal(f.length, 28); assert.equal(f[0], '2027-02-01');
  const d = L.diasDelMes('2026-12');
  assert.equal(d.length, 35); assert.equal(d[0], '2026-11-30'); assert.equal(d.at(-1), '2027-01-03');
});
test('propone refuerzo por errores y una práctica B1 por semana', () => {
  const unidad = guia.unidades[0], e = [{ categoria: 'perfekt' }];
  const h = (n, x) => ({ creado: n, dia: '2026-12-28', tipo: 'unidad', errores: e, ...x });
  assert.equal(L.ideasDelDia({ guia, unidad, hablas: [], hoy: HOY })[0].tipo, 'unidad');
  assert.equal(L.ideasDelDia({ guia, unidad, hablas: [h(1), h(2), h(3)], hoy: HOY })[0].tipo, 'examen');
  assert.equal(L.ideasDelDia({ guia, unidad, hablas: [h(1), h(2), h(3, { tipo: 'examen' })], hoy: HOY })[0].id, 'refuerzo-perfekt');
});
test('compara sin exigir mayúsculas, puntuación ni ß', () => {
  assert.equal(L.comparar('Die Straße wird gerade repariert.', 'die strasse wird gerade repariert').nota, 'bien');
  const c = L.comparar('Ich bin zu Hause geblieben.', 'ich habe zu hause geblieben');
  assert.equal(c.nota, 'casi'); assert.deepEqual(c.palabras.filter(p => !p.ok).map(p => p.texto), ['bin']);
  assert.equal(L.comparar('Gute Besserung!', '').nota, 'fallo');
});
test('limpia respuestas inesperadas de la IA', () => {
  assert.throws(() => L.limpiarCorreccion({}));
  const c = L.limpiarCorreccion({ corregido: 'Hallo', errores: [{ original: 'a', categoria: 'constructor' }], frases: [{ de: 'x' }] });
  assert.equal(c.errores[0].categoria, 'otros'); assert.equal(c.frases.length, 0);
});

import * as L from './logica.js';
import { abrirAlmacen, voz, dictado, ia } from './plataforma.js';
import { loro, temas as dibujoTema, icono } from './dibujos.js';

const $ = s => document.querySelector(s);
const vista = $('#vista');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nuevoId = p => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Solo en local, para probar: ?rapido=60 acelera el reloj y ?hoy=2027-01-05 cambia el día.
const prueba = ['localhost', '127.0.0.1'].includes(location.hostname) ? new URLSearchParams(location.search) : new URLSearchParams();
const RAPIDO = Number(prueba.get('rapido')) || 1;
const hoy = () => /^\d{4}-\d\d-\d\d$/.test(prueba.get('hoy') || '') ? prueba.get('hoy') : L.fechaLocal();

let guia, almacen, S = null, fondo = null, modo = 'completa';
const ui = { tema: 'rutina', editando: null, generadas: null, generando: false, unidad: null, dia: null, mes: null };

// ---------- Datos ----------
const col = c => almacen.datos[c];
const lista = c => Object.entries(col(c)).map(([id, v]) => ({ ...v, id }));
const ajustes = () => col('ajustes').general || {};
const inicio = () => L.inicioCronograma(lista('sesiones'), hoy());
const temaDe = dia => L.temaDelDia(guia, inicio(), dia);
const datosPlan = () => ({ guia, propias: lista('propias'), repasos: col('repasos'), inicio: inicio(), modo, hoy: hoy() });
const ideasHoy = p => L.ideasDelDia({ guia, unidad: p.unidad, ronda: p.ronda, hablas: lista('hablas'), hoy: hoy() });
async function guardar(c, id, v) {
  try { await almacen.guardar(c, id, v); return true; }
  catch (e) { console.error(e); avisar(e?.code === 'quota_exceeded' ? 'No queda espacio para guardar. Borra frases que no uses.' : 'No se ha podido guardar. Revisa la conexión y vuelve a intentarlo.'); return false; }
}
let tToast;
function avisar(texto, accion) {
  const t = $('#toast');
  t.textContent = texto;
  if (accion) { const b = document.createElement('button'); b.textContent = accion.texto; b.onclick = () => { t.textContent = ''; accion.hacer(); }; t.append(b); }
  clearTimeout(tToast); tToast = setTimeout(() => { t.textContent = ''; }, accion ? 8000 : 5000);
}

// Lo escrito y no enviado sobrevive a una recarga.
let borradores = {};
try { borradores = JSON.parse(localStorage.getItem('eco-borradores') || '{}'); } catch { /* sin almacenamiento */ }
const volcarBorradores = () => { try { localStorage.setItem('eco-borradores', JSON.stringify(borradores)); } catch { /* sin almacenamiento */ } };
const olvidar = (...ids) => { ids.forEach(i => delete borradores[i]); volcarBorradores(); };
const anotar = (id, v) => { borradores[id] = v; volcarBorradores(); };
window.claude?.hot?.snapshot?.(() => ({ borradores }));

// ---------- Voz y dictado ----------
async function decir(texto, opciones) {
  if (!voz.disponible) return false;
  await dictado.parar();
  try { await voz.hablar(texto, opciones); return true; }
  catch (e) {
    if (!['interrupted', 'canceled', 'cancelled', 'stopped', 'viewer_stopped', 'replaced'].includes(e?.code))
      avisar(e?.code === 'rate_limited' ? 'La voz necesita un descanso. Prueba en un momento.' : 'No se ha podido reproducir la voz.');
    return false;
  }
}
const sinPermiso = 'El micrófono no tiene permiso. Puedes escribir la respuesta.';
function alternarDictado(boton) {
  if (dictado.activo) return dictado.parar();
  const campo = document.getElementById(boton.dataset.para);
  voz.parar();
  let base = campo.value;
  const pintar = p => { campo.value = (base + p).trimStart(); campo.dispatchEvent(new Event('input', { bubbles: true })); };
  dictado.iniciar({
    parcial: t => pintar(t && base && !/\s$/.test(base) && !/^\s/.test(t) ? ' ' + t : t),
    final: t => { base += (base && !/\s$/.test(base) && !/^\s/.test(t) ? ' ' : '') + t; pintar(''); },
    estado: (activo, motivo) => {
      boton.setAttribute('aria-pressed', activo);
      boton.querySelector('span').textContent = activo ? 'Parar' : 'Hablar';
      if (motivo === 'not_granted') avisar(sinPermiso);
      else if (motivo === 'unavailable') avisar('El dictado en alemán no está disponible aquí. Puedes escribir.');
    },
  }).catch(e => { if (!['stopped', 'not_granted', 'unavailable'].includes(e?.code)) avisar('No se ha podido abrir el micrófono. Vuelve a intentarlo.'); });
}
const botonMicro = para => dictado.disponible ? `<button class="micro" data-a="dictar" data-para="${para}" aria-pressed="false">${icono.micro}<span>Hablar</span></button>` : '';
const botonVoz = (texto, etiqueta = 'Escuchar', extra = '') => voz.disponible ? `<button class="suave" data-a="decir" data-t="${esc(texto)}" ${extra}>${icono.altavoz}${etiqueta}</button>` : '';

// ---------- Cronograma ----------
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const enTexto = (d, o) => { const t = new Date(d + 'T12:00').toLocaleDateString('es', o); return t[0].toUpperCase() + t.slice(1); };
const sumarMes = (mes, n) => { const [a, m] = mes.split('-').map(Number); return L.fechaLocal(new Date(a, m - 1 + n, 1, 12)).slice(0, 7); };
function retoSemana() {
  const lunes = L.lunesDe(hoy());
  const n = Math.round(Date.parse(lunes + 'T12:00Z') / 6048e5);
  return { lunes, texto: guia.retos[n % guia.retos.length], hecho: !!ajustes().retos?.[lunes] };
}
function vCronograma() {
  const h = hoy(), sel = ui.dia || h, mes = ui.mes || sel.slice(0, 7), porDia = L.segundosPorDia(lista('sesiones'));
  const dias = L.diasDelMes(mes), r = L.racha(porDia, h), reto = retoSemana();
  return `<section class="crono"><div class="calendario">
    <div class="cal-cab"><h1>${enTexto(mes + '-01', { month: 'long', year: 'numeric' })}</h1><span>${r ? plural(r, 'día seguido', 'días seguidos') : ''}</span>
      <button class="suave" data-a="mes" data-n="-1" aria-label="Mes anterior">←</button><button class="suave" data-a="a-hoy">Hoy</button><button class="suave" data-a="mes" data-n="1" aria-label="Mes siguiente">→</button></div>
    <div class="semana" aria-hidden="true">${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => `<span>${d}</span>`).join('')}</div>
    <div class="mes" style="grid-template-rows:repeat(${dias.length / 7},minmax(0,1fr))">${dias.map(d => { const t = temaDe(d), ok = L.diaCumplido(porDia, d);
      return `<button class="celda ${t ? t.unidad.tema : ''} ${d.slice(0, 7) === mes ? '' : 'fuera'} ${d < h ? 'pasado' : ''} ${d === h ? 'es-hoy' : ''}" data-a="dia" data-d="${d}" aria-pressed="${d === sel}" aria-label="${enTexto(d, { weekday: 'long', day: 'numeric', month: 'long' })}${t ? `: ${esc(t.unidad.titulo)}` : ''}${ok ? ', practicado' : ''}"><b>${Number(d.slice(8))}</b>${t ? `<span>${esc(t.unidad.titulo)}</span>` : ''}${ok ? '<i class="sello">Eco</i>' : ''}</button>`; }).join('')}</div>
    <div class="reto"><p><b>Reto de la semana</b> ${esc(reto.texto)}</p><button class="suave" data-a="reto" aria-pressed="${reto.hecho}">${reto.hecho ? 'Hecho' : 'Marcar hecho'}</button></div></div>
    <div class="dia" aria-live="polite">${vDia(sel, h, porDia)}</div></section>`;
}
function vDia(d, h, porDia) {
  const t = temaDe(d), fecha = enTexto(d, { weekday: 'long', day: 'numeric', month: 'long' }), min = Math.floor((porDia[d] || 0) / 60);
  if (!t) return `<p>${fecha}</p><h2>Aún no habías empezado</h2><button data-a="a-hoy">Ver lo de hoy</button>${loro}`;
  const u = t.unidad, cab = `<p>${fecha}, nivel ${u.nivel}</p><h2>${esc(u.titulo)}</h2><p>${esc(u.resumen)}</p>`;
  const linea = (b, n, x) => `<li><b>${b}</b><div><strong>${n}</strong><span>${x}</span></div></li>`;
  if (d !== h) {
    const hs = lista('hablas').filter(x => x.dia === d), toca = Object.values(col('repasos')).filter(x => x.proximo === d).length;
    return `${cab}<ul class="pasos">${d < h ? linea(min, 'Minutos practicados', min ? (L.diaCumplido(porDia, d) ? 'Sello conseguido' : `Faltaron minutos para el sello`) : 'Este día no practicaste') + linea(hs.length, 'Hablas libres', hs.length ? esc(hs[0].idea) : 'Ninguna guardada')
      : linea(toca, 'Repasos previstos', 'Según lo que has practicado hasta hoy')}${linea('', esc(u.gramatica), esc(u.explicacion))}${d > h ? linea('', 'Hablar libremente', esc(t.idea)) : ''}</ul><button data-a="a-hoy">Ver lo de hoy</button>${loro}`;
  }
  const p = L.planDelDia(datosPlan()), m = L.MODOS[modo].bloques.map(b => `${b / 60}′`), hecho = L.diaCumplido(porDia, h);
  return `${cab}<ul class="pasos">${linea(m[0], 'Escuchar y repetir', `${plural(p.escucha.length, 'frase', 'frases')}, ${plural(p.nuevas.length, 'nueva', 'nuevas')}`)}${linea(m[1], 'Recuperar de memoria', `${plural(p.repaso.length, 'frase', 'frases')} del español al alemán`)}${linea(m[2], 'Hablar libremente', esc(ideasHoy(p)[0].texto))}</ul>
    <fieldset class="modos"><legend class="oculto">Duración</legend><label><input type="radio" name="modo" value="completa" ${modo === 'completa' ? 'checked' : ''}><span>30 minutos</span></label><label><input type="radio" name="modo" value="corta" ${modo === 'corta' ? 'checked' : ''}><span>10 minutos</span></label></fieldset>
    <button data-a="empezar">${hecho ? 'Hacer otra sesión' : 'Empezar'}</button><p class="hoy-min">${hecho ? `Sello conseguido con ${min} min.` : `Con ${L.MINUTOS_DIA} minutos consigues el sello. Llevas ${min}.`}</p>${loro}`;
}

// ---------- Sesión ----------
const NOMBRES = ['Escuchar y repetir', 'Recuperar de memoria', 'Hablar libremente'];
function empezar() {
  const p = L.planDelDia(datosPlan());
  pararFondo();
  S = { id: `s-${Date.now()}`, dia: hoy(), modo, bloque: 0, segundos: 0, enBloque: 0, pausa: false, fin: false, plan: p, i: 0, reps: 0, vueltas: 0,
    cola: [], resto: [...p.repaso], grupo: 0, notas: {}, comprobado: null, dicho: '', ideas: ideasHoy(p), idea: 0, habla: null, cargando: false, error: '', guardado: 0, avisado: false };
  siguienteGrupo();
  document.body.classList.add('en-sesion');
  pintar(true);
  decir(p.escucha[0].de);
}
const guardarSesion = () => S.segundos >= 1 && guardar('sesiones', S.id, { dia: S.dia, modo: S.modo, segundos: Math.round(S.segundos), bloque: S.bloque, completa: S.fin });
const reloj = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let antes = Date.now();
setInterval(() => {
  const ahora = Date.now(), d = (ahora - antes) / 1000; antes = ahora;
  if (!S || S.fin || S.pausa || document.hidden || d > 5) return;
  S.segundos += d * RAPIDO; S.enBloque += d * RAPIDO;
  if (S.segundos - S.guardado >= 60 * RAPIDO) { S.guardado = S.segundos; guardarSesion(); }
  pintarReloj();
}, 1000);
function pintarReloj() {
  const t = $('#reloj'); if (!t) return;
  const total = L.MODOS[S.modo].bloques[S.bloque], queda = total - S.enBloque;
  t.textContent = queda > 0 ? reloj(queda) : `+${reloj(-queda)}`;
  $('#barra').style.width = `${Math.min(100, S.enBloque / total * 100)}%`;
  if (queda <= 0 && !S.avisado) { S.avisado = true; avisar('Tiempo del bloque cumplido. Pasa al siguiente cuando termines.'); $('[data-a=bloque]')?.classList.add('toca'); }
}
function cabeceraSesion() {
  return `<div class="sesion-cab"><div class="sc">
    <ol>${NOMBRES.map((n, i) => `<li class="${i === S.bloque ? 'aqui' : i < S.bloque ? 'hecho' : ''}" ${i === S.bloque ? 'aria-current="step"' : ''}>${n}</li>`).join('')}</ol>
    <span id="reloj" role="timer"></span><button class="suave" data-a="pausa">${S.pausa ? 'Seguir' : 'Pausa'}</button><button class="suave" data-a="salir">Salir</button></div>
    <div class="barra"><i id="barra"></i></div></div>`;
}
const pieSesion = () => S.bloque === 1 && !S.cola.length && !S.resto.length ? '' : `<div class="pie-sesion"><button class="linea ${S.avisado ? 'toca' : ''}" data-a="bloque">${S.bloque < 2 ? `Pasar a ${NOMBRES[S.bloque + 1].toLowerCase()}` : 'Terminar la sesión'}</button></div>`;

function vEscuchar() {
  const f = S.plan.escucha[S.i], n = S.plan.escucha.length;
  return `<section class="ficha"><p class="cuenta">Frase ${S.i + 1} de ${n}${S.vueltas ? `, vuelta ${S.vueltas + 1}` : ''}</p>
    <p class="es">${esc(f.es)}</p><h1 lang="de" class="de">${esc(f.de)}</h1>
    <div class="fila">${botonVoz(f.de)}${botonVoz(f.de, 'Lenta', 'data-v="0.7"')}${voz.disponible ? '<button class="suave" data-a="shadowing">Hablar a la vez, 3 veces</button>' : '<p class="nota">Aquí no hay voz en alemán. Lee la frase en voz alta.</p>'}</div>
    <div class="reps" aria-label="${S.reps} de 3 repeticiones">${[0, 1, 2].map(i => `<i class="${i < S.reps ? 'ok' : ''}"></i>`).join('')}</div>
    <div class="fila centro">${S.i || S.vueltas ? '<button class="suave" data-a="anterior">Anterior</button>' : ''}<button data-a="repetida">${S.reps < 2 ? 'La he repetido' : 'Última y siguiente'}</button></div></section>`;
}
function siguienteGrupo() { S.cola = S.resto.splice(0, 5); S.tamano = S.cola.length; S.grupo++; S.comprobado = null; S.dicho = ''; }
function vRecuperar() {
  const f = S.cola[0];
  if (!f) {
    const v = Object.values(S.notas), bien = v.filter(x => x === 'bien').length;
    return `<section class="ficha"><h1>${S.resto.length ? 'Grupo terminado' : 'Repasos al día'}</h1><p class="es">${bien} de ${v.length} a la primera.</p>
      <div class="fila centro">${S.resto.length ? '<button data-a="grupo">Siguiente grupo</button>' : '<button class="suave" data-a="otra-vuelta">Dar otra vuelta</button><button data-a="bloque">Pasar a hablar libremente</button>'}</div></section>`;
  }
  const c = S.comprobado;
  return `<section class="ficha"><p class="cuenta">Grupo ${S.grupo}: ${plural(S.cola.length, 'frase por acertar', 'frases por acertar')}</p>
    <p class="nota">Dilo en alemán, en voz alta</p><h1>${esc(f.es)}</h1>
    ${c ? `<p class="de modelo" lang="de">${c.palabras.map(p => S.dicho ? `<span class="${p.ok ? 'si' : 'no'}">${esc(p.texto)}</span>` : esc(p.texto)).join(' ')}</p>
      ${S.dicho ? `<p class="nota">Has dicho: <span lang="de">${esc(S.dicho)}</span></p>` : ''}
      <div class="fila">${botonVoz(f.de)}${botonVoz(f.de, 'Lenta', 'data-v="0.7"')}</div>
      <p class="nota">Repítela bien una vez y valora cómo te ha salido:</p>
      <div class="notas">${[['fallo', 'No me salió', 'Vuelve hoy y mañana'], ['casi', 'Casi', 'Vuelve mañana'], ['bien', 'Bien', 'Más adelante']].map(([k, t, d]) => `<button data-a="nota" data-n="${k}" class="${S.dicho && c.nota === k ? 'sugerida' : ''}"><b>${t}</b><small>${d}</small></button>`).join('')}</div>`
    : `<label class="oculto" for="dicho">Tu respuesta en alemán</label><div class="respuesta"><input id="dicho" lang="de" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${dictado.disponible ? 'Habla o escribe' : 'Escríbela o dila en voz alta'}">${botonMicro('dicho')}</div>
      <div class="fila centro">${botonVoz(f.es, 'Oír en español', 'data-l="es"')}<button data-a="comprobar">Comprobar</button></div>`}</section>`;
}
function vHablar() {
  const idea = S.ideas[S.idea], h = S.habla;
  if (h?.corregido) return `<section class="habla"><div class="columna"><h1>Tu texto, corregido</h1><p class="corregido" lang="de">${esc(h.corregido)}</p>${botonVoz(h.corregido.slice(0, 1900), 'Escuchar y repetir')}
      <p>${esc(h.comentario)}</p><details><summary>Ver lo que dijiste</summary><p lang="de">${esc(h.texto)}</p></details></div>
    <div class="columna"><h2>${h.errores.length ? 'En qué fijarte' : 'Sin errores importantes'}</h2>
      <ul class="errores">${h.errores.map(e => `<li><p lang="de"><s>${esc(e.original)}</s> <b>${esc(e.correcto)}</b></p><p>${esc(e.explicacion)}</p><small>${L.CATEGORIAS[e.categoria]}</small></li>`).join('')}</ul>
      ${h.frases.length ? `<h2>Guárdalas en tu isla</h2>${h.frasesGuardadas ? '<p>Guardadas. Aparecerán en tus próximos repasos.</p>' : `<ul class="elegir">${h.frases.map((f, i) => `<li><label><input type="checkbox" name="frase" value="${i}" checked><span><b lang="de">${esc(f.de)}</b>${esc(f.es)}</span></label></li>`).join('')}</ul><button data-a="guardar-frases">Guardar las marcadas</button>`}` : ''}
      ${h.pregunta ? `<h2>Sigue hablando</h2><p lang="de">${esc(h.pregunta)}</p><button class="suave" data-a="seguir">Responder</button>` : ''}</div></section>`;
  return `<section class="habla sola"><p class="cuenta">${esc(idea.etiqueta)}</p><h1>${esc(idea.texto)}</h1>
    <p class="nota">Habla sin guion y sin traducir mentalmente. Si te falta una palabra, dila en español y sigue.</p>${idea.tipo === 'unidad' ? `<details class="ayuda"><summary>Palabras que te pueden servir</summary>${palabras(S.plan.unidad)}</details>` : ''}
    <label class="oculto" for="libre">Lo que dices en alemán</label><textarea id="libre" data-b lang="de" rows="8" spellcheck="false" placeholder="${dictado.disponible ? 'Pulsa Hablar y tu voz se escribirá aquí' : 'Habla en voz alta y escribe aquí lo que has dicho'}" ${S.cargando ? 'readonly' : ''}>${esc(borradores.libre)}</textarea>
    ${S.error ? `<p class="error" role="alert">${esc(S.error)}</p>` : ''}
    <div class="fila">${S.cargando ? '<p role="status">Claude está leyendo tu texto. Puede tardar hasta un minuto.</p><button class="suave" data-a="cancelar">Cancelar</button>'
      : `${botonMicro('libre')}${ia.disponible ? '<button data-a="corregir">Corregir con Claude</button>' : '<button data-a="copiar-correccion">Copiar para pedir corrección</button>'}<button class="suave" data-a="solo-guardar">Guardar sin corregir</button><button class="suave" data-a="otra-idea">Otra idea</button>`}</div></section>`;
}
function vFin() {
  const v = Object.values(S.notas), porDia = L.segundosPorDia(lista('sesiones')), ok = L.diaCumplido(porDia, S.dia), r = L.racha(porDia, hoy());
  return `<section class="fin"><div><h1>${ok ? 'Sello conseguido' : 'Sesión guardada'}</h1>
    <p class="entrada">${Math.round(S.segundos / 60)} min de práctica${v.length ? `, ${v.filter(x => x === 'bien').length} de ${v.length} frases a la primera` : ''}${r ? ` y ${plural(r, 'día seguido', 'días seguidos')}` : ''}.${ok ? '' : ` Con ${L.MINUTOS_DIA} minutos en el día consigues el sello.`}</p>
    <p>Mañana te esperan los repasos. Mientras tanto, puedes escuchar tus frases de fondo.</p>
    <div class="fila"><button data-a="cerrar">Volver al cronograma</button><button class="claro" data-a="cerrar" data-ir="islas">Ir a mis islas</button></div></div>${loro}</section>`;
}
async function cambiarBloque() {
  await dictado.parar(); voz.parar();
  if (S.bloque === 2) { S.fin = true; if (S.segundos < 1) S.segundos = 1; await guardarSesion(); return pintar(true); }
  S.bloque++; S.enBloque = 0; S.avisado = false;
  guardarSesion(); pintar(true);
}
function cerrarSesion(ir = 'cronograma') {
  S = null; document.body.classList.remove('en-sesion');
  if (location.hash === `#${ir}`) pintar(true); else location.hash = ir;
}
function calificar(nota) {
  const f = S.cola.shift(); if (!f) return;
  // Solo la primera respuesta de la sesión cambia el calendario de repasos.
  if (!S.notas[f.id]) { S.notas[f.id] = nota; guardar('repasos', f.id, L.calificar(col('repasos')[f.id], nota, hoy())); }
  if (nota === 'fallo') S.cola.push(f);
  S.comprobado = null; S.dicho = ''; voz.parar(); pintar(); $('#dicho')?.focus();
}
function comprobar() {
  dictado.parar().then(() => {
    if (!S?.cola[0] || S.comprobado) return;
    S.dicho = $('#dicho')?.value.trim() || ''; S.comprobado = L.comparar(S.cola[0].de, S.dicho);
    pintar(); vista.querySelector('.sugerida, [data-n=casi]')?.focus(); decir(S.cola[0].de);
  });
}
async function registrarHabla() {
  await dictado.parar();
  const texto = $('#libre').value.trim(), idea = S.ideas[S.idea];
  if (texto.length < 20) { S.error = 'Di o escribe al menos un par de frases.'; pintar(); return null; }
  // Si se reintenta la corrección del mismo texto, no cuenta dos veces.
  if (S.habla?.texto !== texto) { S.habla = { id: nuevoId('h'), dia: hoy(), creado: Date.now(), tipo: idea.tipo, idea: idea.texto, unidad: idea.tipo === 'unidad' ? S.plan.unidad.id : null, texto }; if (!await guardarHabla()) return null; }
  S.error = '';
  return S.habla;
}
const guardarHabla = () => { const { id, ...v } = S.habla; return guardar('hablas', id, v); };
let control;
const errorIA = e => ({ rate_limited: 'Has llegado al límite de uso por ahora. Tu texto está guardado; prueba más tarde.', not_granted: 'Claude no tiene permiso en esta página. Tu texto está guardado.', refused: 'Claude no ha podido corregir este texto. Prueba a cambiarlo.', session_expired: 'Tu sesión de Claude ha caducado. Vuelve a entrar.', invalid_json: 'La respuesta ha llegado incompleta. Vuelve a intentarlo.' })[e?.code] || 'No se ha podido conectar con Claude. Vuelve a intentarlo.';
async function corregir() {
  const h = await registrarHabla(); if (!h) return;
  const sesion = S;
  control = new AbortController(); S.cargando = true; pintar();
  try {
    const c = L.limpiarCorreccion(await ia.json(L.promptCorreccion({ nivel: S.plan.unidad.nivel, idea: h.idea, texto: h.texto }), control.signal));
    Object.assign(h, c); if (S === sesion) { await guardarHabla(); olvidar('libre'); }
  } catch (e) { if (e?.code !== 'cancelled') sesion.error = errorIA(e); }
  sesion.cargando = false;
  if (S === sesion && S.bloque === 2 && !S.fin) pintar(!!h.corregido);
}

// ---------- Islas ----------
const frasesTema = t => [...lista('propias').filter(f => f.tema === t).sort((a, b) => b.creado - a.creado), ...guia.unidades.filter(u => u.tema === t).flatMap(u => u.frases.filter(f => col('repasos')[f.id]))];
const estadoFrase = f => { const r = col('repasos')[f.id]; return !r ? 'Nueva' : L.dominada(r) ? 'Dominada' : r.proximo <= hoy() ? 'Toca repasar' : 'Aprendiendo'; };
function vIslas() {
  const t = ui.tema, fs = frasesTema(t), ed = ui.editando && col('propias')[ui.editando];
  return `<section class="panel islas"><h1>Mis islas</h1>
    <div class="temas">${Object.entries(guia.temas).map(([k, n]) => `<button class="tema ${k}" data-a="tema" data-k="${k}" aria-pressed="${k === t}">${dibujoTema[k]}<span><b>${esc(n)}</b><small>${plural(frasesTema(k).length, 'frase', 'frases')}</small></span></button>`).join('')}</div>
    <div class="dos"><div class="rueda"><div class="titulo-fila"><h2>${esc(guia.temas[t])}</h2>${voz.disponible && fs.length ? `<button class="suave" data-a="fondo" id="b-fondo">${fondo ? 'Parar' : 'Escuchar de fondo'}</button>` : ''}</div>
      <p id="sonando" class="sonando" ${fondo ? '' : 'hidden'}></p>
      ${fs.length ? `<ul class="frases">${fs.map(f => `<li><div><b lang="de">${esc(f.de)}</b><span>${esc(f.es)}</span><small>${estadoFrase(f)}</small></div><div class="acciones">${botonVoz(f.de, '', `aria-label="Escuchar: ${esc(f.de)}"`)}${f.tema ? `<button class="suave" data-a="editar" data-id="${f.id}">Editar</button><button class="suave" data-a="borrar" data-id="${f.id}">Borrar</button>` : ''}</div></li>`).join('')}</ul>` : '<p class="vacio">Aún no hay frases aquí. Añade la primera o empieza una unidad de este tema.</p>'}</div>
    <aside class="rueda"><form id="f-frase"><h2>${ed ? 'Editar frase' : 'Añadir una frase'}</h2>
        <label for="n-es">En español</label><input id="n-es" data-b required maxlength="300" value="${esc(ed ? ed.es : borradores['n-es'])}">
        <label for="n-de">En alemán</label><input id="n-de" data-b lang="de" required maxlength="300" value="${esc(ed ? ed.de : borradores['n-de'])}">
        <div class="fila"><button>${ed ? 'Guardar cambios' : 'Añadir'}</button>${ed ? '<button type="button" class="suave" data-a="no-editar">Cancelar</button>' : ''}</div></form>
      ${ia.disponible ? `<form id="f-ia"><h2>Pedir ideas a Claude</h2><label for="detalle">Cuéntale algo de tu vida sobre este tema</label><textarea id="detalle" data-b rows="3" required maxlength="1500" placeholder="Por ejemplo: trabajo en una panadería y empiezo a las cinco">${esc(borradores.detalle)}</textarea>
        <button ${ui.generando ? 'disabled' : ''}>${ui.generando ? 'Preparando frases…' : 'Proponer 6 frases'}</button>
        ${ui.generadas ? `<ul class="elegir">${ui.generadas.map((f, i) => `<li><label><input type="checkbox" name="gen" value="${i}" checked><span><b lang="de">${esc(f.de)}</b>${esc(f.es)}</span></label></li>`).join('')}</ul><button type="button" data-a="guardar-gen">Guardar las marcadas</button>` : ''}</form>` : ''}</aside></div></section>`;
}
const crearFrase = (f, tema) => guardar('propias', nuevoId('p'), { de: f.de, es: f.es, tema, creado: Date.now() });
const marcadas = n => [...document.querySelectorAll(`input[name=${n}]:checked`)].map(x => Number(x.value));
function pararFondo() { if (!fondo) return; fondo.parar = true; fondo = null; voz.parar(); }
async function escucharFondo() {
  if (fondo) { pararFondo(); return pintar(); }
  const yo = fondo = { parar: false }, fs = frasesTema(ui.tema), espera = ms => new Promise(r => setTimeout(r, ms));
  pintar();
  for (let i = 0, fallos = 0; !yo.parar; i = (i + 1) % fs.length) {
    const s = $('#sonando'); if (s) { s.hidden = false; s.textContent = `${fs[i].de} ${fs[i].es}`; }
    for (const [t, o] of [[fs[i].de, {}], [fs[i].es, { idioma: 'es' }], [fs[i].de, { velocidad: 0.85 }]]) {
      if (yo.parar) return;
      if (await decir(t, o)) fallos = 0; else if (!yo.parar && ++fallos >= 2) { pararFondo(); return pintar(); }
      await espera(900);
    }
  }
}

// ---------- Guía ----------
const palabras = u => `<dl class="palabras">${u.vocabulario.map(w => `<div><dt lang="de">${esc(w.de)}</dt><dd>${esc(w.es)}</dd></div>`).join('')}</dl>`;
function vGuia() {
  const deHoy = temaDe(hoy()).unidad.id, hs = lista('hablas'), u = guia.unidades.find(x => x.id === (ui.unidad || deHoy)), e = L.estadoUnidad(u, col('repasos'), hs);
  const fila = x => { const y = L.estadoUnidad(x, col('repasos'), hs); return `<li><button class="unidad ${x.tema}" data-a="unidad" data-id="${x.id}" aria-pressed="${x === u}"><b>${esc(x.titulo)}</b><small>${x.id === deHoy ? 'Hoy' : y.completa ? 'Completa' : `${y.dominadas}/${x.frases.length}`}</small></button></li>`; };
  return `<section class="panel guia"><h1>De A2 a B1</h1><div class="niveles">${['A2', 'B1'].map(n => `<div class="rueda"><h2>${n}</h2><ul>${guia.unidades.filter(x => x.nivel === n).map(fila).join('')}</ul></div>`).join('')}</div>
    <div class="detalle rueda"><h2>${esc(u.titulo)}</h2><p class="nota">${e.dominadas} de ${u.frases.length} dominadas y ${Math.min(2, e.charlas)} de 2 hablas libres. Se completa con ${Math.ceil(u.frases.length * 0.8)} y 2.</p>
      <h3>${esc(u.gramatica)}</h3><p>${esc(u.explicacion)}</p><h3>Para hablar</h3><ul class="puntos">${u.ideas.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <h3>Palabras clave</h3>${palabras(u)}<h3>Frases</h3><ul class="frases">${u.frases.map(f => `<li><div><b lang="de">${esc(f.de)}</b><span>${esc(f.es)}</span></div>${botonVoz(f.de, '', `aria-label="Escuchar: ${esc(f.de)}"`)}</li>`).join('')}</ul><h3>En tus libros</h3><p>${u.libros.map(esc).join('. ')}.</p></div></section>`;
}

// ---------- Progreso ----------
function vProgreso() {
  const ss = lista('sesiones'), porDia = L.segundosPorDia(ss), rs = Object.values(col('repasos')), hs = lista('hablas').sort((a, b) => b.creado - a.creado);
  const dias = Array.from({ length: 14 }, (_, i) => L.sumarDias(hoy(), i - 13)), max = Math.max(30, ...dias.map(d => (porDia[d] || 0) / 60)), err = L.erroresFrecuentes(hs);
  const total = Math.round(ss.reduce((n, s) => n + s.segundos, 0) / 60);
  return `<section class="panel progreso"><h1>Progreso</h1>
    <dl class="cifras">${[[L.racha(porDia, hoy()), 'días seguidos'], [total, 'minutos en total'], [rs.length, 'frases practicadas'], [rs.filter(L.dominada).length, 'frases dominadas']].map(([n, t]) => `<div><dt>${t}</dt><dd>${n}</dd></div>`).join('')}</dl>
    <div class="grafico"><h2>Minutos por día, últimas dos semanas</h2>
    <ol class="barras">${dias.map(d => { const m = Math.round((porDia[d] || 0) / 60); return `<li><span class="v">${m || ''}</span><i style="height:${m / max * 100}%" class="${L.diaCumplido(porDia, d) ? 'ok' : ''}"></i><small>${Number(d.slice(8))}</small><span class="oculto">${m} minutos</span></li>`; }).join('')}</ol></div>
    <div class="dos"><div class="rueda"><h2>Tus hablas libres</h2>${hs.length ? hs.slice(0, 12).map(h => `<details class="charla"><summary><b>${esc(h.idea)}</b><small>${new Date(h.dia + 'T12:00').toLocaleDateString('es', { day: 'numeric', month: 'long' })}</small></summary><p lang="de">${esc(h.corregido || h.texto)}</p>${h.corregido ? `<p class="nota">Original: <span lang="de">${esc(h.texto)}</span></p>` : '<p class="nota">Sin corregir</p>'}</details>`).join('') : '<p class="vacio">Cuando hables libremente, tus textos y correcciones quedarán aquí.</p>'}</div>
    <aside class="rueda"><h2>Errores que se repiten</h2>${err.length ? `<ul class="rank">${err.map(([c, n]) => `<li><span>${L.CATEGORIAS[c] || 'Otros'}</span><i style="width:${n / err[0][1] * 100}%"></i><b>${n}</b></li>`).join('')}</ul>` : '<p>Aparecerán con tus primeras correcciones.</p>'}
      <h2>Copia de seguridad</h2><p>Copia todo tu progreso como texto o recupera una copia anterior.</p><div class="fila"><button class="suave" data-a="exportar">Copiar mi progreso</button></div>
      <details><summary>Recuperar una copia</summary><form id="f-importar"><label for="copia">Pega aquí el texto</label><textarea id="copia" rows="4" required></textarea><button>Recuperar</button></form></details></aside></div></section>`;
}
async function importar(texto) {
  let d; try { d = JSON.parse(texto); } catch { /* se avisa abajo */ }
  const cols = ['repasos', 'propias', 'sesiones', 'hablas', 'ajustes'], esObjeto = x => x && typeof x === 'object' && !Array.isArray(x);
  if (d?.app !== 'eco' || !esObjeto(d.datos)) return avisar('Ese texto no es una copia de Eco.');
  let n = 0;
  for (const c of cols) for (const [id, v] of Object.entries(esObjeto(d.datos[c]) ? d.datos[c] : {})) {
    if (!/^[\w-]{1,80}$/.test(id) || !esObjeto(v)) continue;
    if (!await guardar(c, id, v)) return;
    n++;
  }
  avisar(`Copia recuperada: ${plural(n, 'elemento', 'elementos')}.`); pintar();
}
async function copiar(texto, ok) {
  try { await navigator.clipboard.writeText(texto); avisar(ok); }
  catch { avisar('El navegador no ha permitido copiar.'); }
}

// ---------- Pintar y acciones ----------
const VISTAS = { cronograma: vCronograma, islas: vIslas, guia: vGuia, progreso: vProgreso };
const ruta = () => Object.hasOwn(VISTAS, location.hash.slice(1)) ? location.hash.slice(1) : 'cronograma';
function pintar(arriba) {
  const r = ruta();
  if (S) vista.innerHTML = S.fin ? vFin() : cabeceraSesion() + [vEscuchar, vRecuperar, vHablar][S.bloque]() + pieSesion();
  else {
    // Repintar no mueve lo que ya estabas leyendo.
    const y = arriba ? [] : [...vista.querySelectorAll('.rueda')].map(x => x.scrollTop);
    vista.innerHTML = VISTAS[r]();
    vista.querySelectorAll('.rueda').forEach((x, i) => { x.scrollTop = y[i] || 0; });
  }
  document.querySelectorAll('#cabecera nav a').forEach(a => a.hash === `#${r}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (S && !S.fin) pintarReloj();
  if (arriba) { vista.scrollTop = 0; vista.focus({ preventScroll: true }); }
}
const acciones = {
  empezar, dictar: alternarDictado, comprobar, corregir, fondo: escucharFondo,
  decir: b => decir(b.dataset.t, { velocidad: Number(b.dataset.v) || 1, idioma: b.dataset.l || 'de' }),
  async shadowing() { const f = S.plan.escucha[S.i], s = S; for (let k = 0; k < 3; k++) { if (S !== s || S.bloque || S.plan.escucha[S.i] !== f || !await decir(f.de, { velocidad: 0.8 })) return; } },
  repetida() { voz.parar(); if (++S.reps >= 3) { S.reps = 0; if (++S.i >= S.plan.escucha.length) { S.i = 0; S.vueltas++; } } pintar(); $('[data-a=repetida]').focus(); decir(S.plan.escucha[S.i].de); },
  anterior() { S.reps = 0; if (S.i) S.i--; else { S.i = S.plan.escucha.length - 1; S.vueltas--; } pintar(); decir(S.plan.escucha[S.i].de); },
  nota: b => calificar(b.dataset.n),
  grupo() { siguienteGrupo(); pintar(); $('#dicho')?.focus(); },
  'otra-vuelta'() { S.resto = [...S.plan.repaso]; S.grupo = 0; siguienteGrupo(); pintar(); },
  bloque: cambiarBloque,
  async pausa() { S.pausa = !S.pausa; if (S.pausa) { voz.parar(); await dictado.parar(); } const b = $('[data-a=pausa]'); if (b) b.textContent = S.pausa ? 'Seguir' : 'Pausa'; },
  async salir() { control?.abort(); voz.parar(); await dictado.parar(); await guardarSesion(); cerrarSesion(); avisar('Tu tiempo de hoy está guardado.'); },
  cerrar: b => cerrarSesion(b.dataset.ir),
  'otra-idea'() { S.idea = (S.idea + 1) % S.ideas.length; S.error = ''; dictado.parar(); pintar(); },
  cancelar: () => control?.abort(),
  async 'solo-guardar'() { const ok = await registrarHabla(); if (ok) { olvidar('libre'); S.habla = null; S.idea = (S.idea + 1) % S.ideas.length; pintar(); avisar('Texto guardado en tu progreso.'); } },
  async 'copiar-correccion'() { const h = await registrarHabla(); if (h) { pintar(); copiar(`Soy hispanohablante y aprendo alemán (${S.plan.unidad.nivel}). Corrige este texto conservando mis ideas, explícame en español los 3 errores principales y dame 3 frases útiles para memorizar.\n\nTema: ${h.idea}\n\n${h.texto}`, 'Copiado. Pégalo en una conversación con una IA.'); } },
  async 'guardar-frases'() { const n = marcadas('frase'), h = S.habla; for (const i of n) if (!await crearFrase(h.frases[i], S.plan.unidad.tema)) return; h.frasesGuardadas = true; await guardarHabla(); pintar(); },
  seguir() { S.ideas.push({ id: 'seguir', tipo: 'seguir', etiqueta: 'Sigue la conversación', texto: S.habla.pregunta }); S.idea = S.ideas.length - 1; S.habla = null; olvidar('libre'); pintar(true); },
  tema(b) { pararFondo(); ui.tema = b.dataset.k; ui.editando = ui.generadas = null; pintar(); },
  editar(b) { ui.editando = b.dataset.id; pintar(); $('#n-es').focus(); },
  'no-editar'() { ui.editando = null; olvidar('n-es', 'n-de'); pintar(); },
  async borrar(b) {
    const id = b.dataset.id, f = col('propias')[id], r = col('repasos')[id];
    try { await almacen.borrar('propias', id); if (r) await almacen.borrar('repasos', id); } catch { return avisar('No se ha podido borrar.'); }
    if (ui.editando === id) ui.editando = null;
    pintar(); avisar('Frase borrada.', { texto: 'Deshacer', async hacer() { await guardar('propias', id, f); if (r) await guardar('repasos', id, r); pintar(); } });
  },
  async 'guardar-gen'() { for (const i of marcadas('gen')) if (!await crearFrase(ui.generadas[i], ui.tema)) return; ui.generadas = null; olvidar('detalle'); pintar(); avisar('Frases añadidas a tu isla.'); },
  dia(b) { ui.dia = b.dataset.d; ui.mes = ui.dia.slice(0, 7); pintar(); $(`[data-d="${ui.dia}"]`)?.focus(); },
  mes(b) { ui.mes = sumarMes(ui.mes || (ui.dia || hoy()).slice(0, 7), Number(b.dataset.n)); pintar(); $(`[data-a=mes][data-n="${b.dataset.n}"]`).focus(); },
  'a-hoy'() { ui.dia = ui.mes = null; pintar(); $('.es-hoy').focus(); },
  unidad(b) { ui.unidad = b.dataset.id; pintar(); $('.detalle').scrollTop = 0; $(`[data-id="${ui.unidad}"]`).focus(); },
  async reto() { const { lunes, hecho } = retoSemana(); await guardar('ajustes', 'general', { ...ajustes(), retos: { ...ajustes().retos, [lunes]: !hecho } }); pintar(); },
  exportar: () => copiar(JSON.stringify({ app: 'eco', version: 1, datos: almacen.datos }), 'Copia lista. Pégala en un archivo de texto.'),
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) acciones[b.dataset.a](b); });
document.addEventListener('change', e => { if (e.target.name === 'modo') { modo = e.target.value; pintar(); $(`input[value=${modo}]`).focus(); } });
document.addEventListener('input', e => { if (e.target.matches('[data-b]') && !(ui.editando && e.target.id.startsWith('n-'))) anotar(e.target.id, e.target.value); });
document.addEventListener('keydown', e => {
  if (!S || S.fin || S.bloque !== 1) return;
  if (e.key === 'Enter' && e.target.id === 'dicho') { e.preventDefault(); comprobar(); }
  else if (S.comprobado && '123'.includes(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) calificar(['fallo', 'casi', 'bien'][e.key - 1]);
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'f-importar') return importar($('#copia').value);
  if (e.target.id === 'f-frase') {
    const f = { es: $('#n-es').value.trim(), de: $('#n-de').value.trim() }; if (!f.es || !f.de) return;
    const id = ui.editando;
    if (!(id ? await guardar('propias', id, { ...col('propias')[id], ...f }) : await crearFrase(f, ui.tema))) return;
    ui.editando = null; olvidar('n-es', 'n-de'); pintar(); $('#n-es').focus();
  }
  if (e.target.id === 'f-ia') {
    const detalle = $('#detalle').value.trim(), tema = ui.tema; if (!detalle) return;
    ui.generando = true; ui.generadas = null; pintar();
    try { const g = L.limpiarFrases(await ia.json(L.promptFrases({ tema: guia.temas[tema], detalle, nivel: temaDe(hoy()).unidad.nivel }))); if (!g.length) throw { code: 'invalid_json' }; if (ui.tema === tema) ui.generadas = g; }
    catch (x) { avisar(errorIA(x).replace(' Tu texto está guardado;', ' Vuelve y').replace(' Tu texto está guardado.', '')); }
    ui.generando = false; if (!S && ruta() === 'islas') pintar();
  }
});
addEventListener('hashchange', async () => {
  if (S) { control?.abort(); voz.parar(); await dictado.parar(); if (!S.fin) await guardarSesion(); S = null; document.body.classList.remove('en-sesion'); }
  pararFondo(); pintar(true);
});

async function arrancar(previo) {
  if (previo?.borradores) borradores = { ...borradores, ...previo.borradores };
  const lento = setTimeout(() => { vista.innerHTML = '<p class="cargando">Tu progreso tarda en llegar. Seguimos intentándolo; no cierres la página.</p>'; }, 10000);
  try {
    guia = await (await fetch('guia.json')).json();
    let listo = false;
    almacen = await abrirAlmacen(c => { if (listo && !S && !vista.contains(document.activeElement?.closest('input,textarea')) && ['cronograma', 'progreso'].includes(ruta())) pintar(); });
    listo = true;
  } catch (e) {
    console.error(e); clearTimeout(lento);
    vista.innerHTML = '<p class="cargando">No se ha podido abrir tu progreso. Recarga la página para intentarlo otra vez.</p>'; return;
  }
  clearTimeout(lento);
  if (almacen.tipo === 'memoria') { const a = $('#aviso-guardado'); a.hidden = false; a.textContent = 'Aquí no se puede guardar: el progreso de esta visita se perderá al cerrar.'; }
  pintar();
  // La voz, el dictado y Claude se suman en cuanto están listos.
  for (const x of [voz, dictado, ia]) x.preparar().then(() => { if (x.disponible && !document.activeElement?.matches('input,textarea')) pintar(); });
}
if (window.claude?.hot?.ready) window.claude.hot.ready(arrancar); else arrancar(window.claude?.hot?.data);

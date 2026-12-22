// Todo lo que depende de dónde se abre Eco: guardado, voz, dictado e IA.
// En Claude usa las capacidades de la página; fuera, las del navegador.

const enClaude = typeof window.claude?.use === 'function';
const usar = n => enClaude ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
const COLECCIONES = ['repasos', 'propias', 'sesiones', 'hablas', 'ajustes'];
const vacio = () => Object.fromEntries(COLECCIONES.map(c => [c, {}]));

// ---------- Guardado ----------
function almacenLocal() {
  const CLAVE = 'eco-v1';
  let datos = vacio(), ok = true;
  try { datos = { ...datos, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') }; } catch { ok = false; }
  const volcar = async () => localStorage.setItem(CLAVE, JSON.stringify(datos));
  return {
    tipo: ok ? 'navegador' : 'memoria', datos,
    guardar(c, id, v) { datos[c][id] = v; return volcar(); },
    borrar(c, id) { delete datos[c][id]; return volcar(); },
  };
}
function almacenMemoria() {
  const datos = vacio();
  return { tipo: 'memoria', datos, async guardar(c, id, v) { datos[c][id] = v; }, async borrar(c, id) { delete datos[c][id]; } };
}
async function almacenClaude(alCambiar) {
  const [db, user] = await Promise.all([usar('db'), usar('user')]);
  const uid = db && user ? await user.id() : null;
  if (!uid) return almacenMemoria();
  const datos = vacio(), cola = new Map();
  const ref = c => db.collection(`data/users/${uid}/lists/${c}`);
  await Promise.all(COLECCIONES.map(c => new Promise((listo, mal) => {
    ref(c).onSnapshot(s => {
      if (s.metadata.fromCache) return; // solo datos confirmados
      datos[c] = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
      listo(); alCambiar?.(c);
    }, mal);
  })));
  // Una escritura a la vez por documento.
  const encolar = (c, id, f) => {
    const k = `${c}/${id}`, p = (cola.get(k) || Promise.resolve()).catch(() => {}).then(f);
    cola.set(k, p);
    return p;
  };
  return {
    tipo: 'cuenta', datos,
    guardar(c, id, v) { datos[c] = { ...datos[c], [id]: v }; return encolar(c, id, () => ref(c).doc(id).set(v)); },
    borrar(c, id) { const { [id]: _, ...r } = datos[c]; datos[c] = r; return encolar(c, id, () => ref(c).doc(id).delete()); },
  };
}
export const abrirAlmacen = alCambiar => enClaude ? almacenClaude(alCambiar) : Promise.resolve(almacenLocal());

// ---------- Voz ----------
let tts = null;
export const voz = {
  disponible: false,
  async preparar() {
    if (enClaude) tts = await usar('tts');
    if (enClaude || !('speechSynthesis' in window)) { this.disponible = !!tts; return; }
    // Una voz de otro idioma leería mal el alemán: sin voz alemana, no se ofrece.
    const alemana = () => speechSynthesis.getVoices().some(v => v.lang.toLowerCase().startsWith('de'));
    for (let i = 0; i < 20 && !alemana(); i++) await new Promise(r => setTimeout(r, 100));
    this.disponible = alemana();
  },
  async hablar(texto, { velocidad = 1, idioma = 'de' } = {}) {
    if (!this.disponible) throw { code: 'unavailable' };
    if (tts) return tts.speak(texto, { rate: velocidad, language: idioma });
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = idioma === 'de' ? 'de-DE' : 'es-ES';
    u.rate = velocidad;
    u.voice = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(idioma)) || null;
    return new Promise((ok, mal) => { u.onend = ok; u.onerror = e => mal({ code: e.error }); speechSynthesis.speak(u); });
  },
  parar() { try { tts ? tts.stop() : window.speechSynthesis?.cancel(); } catch { /* ya estaba parada */ } },
};

// ---------- Dictado en alemán ----------
const Reconocedor = window.SpeechRecognition || window.webkitSpeechRecognition;
let dic = null, rec = null, oyente = null;
export const dictado = {
  disponible: false, activo: false,
  async preparar() {
    if (enClaude) {
      dic = await usar('dictation');
      dic?.onPartial(e => oyente?.parcial(e.text));
      dic?.onFinal(e => oyente?.final(e.text));
      dic?.onState(({ state, reason }) => { this.activo = state !== 'idle'; oyente?.estado(this.activo, reason); });
    }
    this.disponible = !!dic || (!enClaude && !!Reconocedor);
  },
  /** Llamar directamente desde el clic, sin await antes. */
  iniciar(o) {
    oyente = o;
    if (dic) return dic.start({ language: 'de' });
    if (!this.disponible) return Promise.reject({ code: 'unavailable' });
    rec = new Reconocedor();
    rec.lang = 'de-DE'; rec.continuous = true; rec.interimResults = true;
    let motivo;
    rec.onresult = e => {
      let p = '';
      for (let i = e.resultIndex; i < e.results.length; i++)
        e.results[i].isFinal ? o.final(e.results[i][0].transcript) : p += e.results[i][0].transcript;
      o.parcial(p);
    };
    rec.onerror = e => { motivo = e.error === 'not-allowed' ? 'not_granted' : e.error; };
    rec.onend = () => { this.activo = false; o.estado(false, motivo); };
    this.activo = true; o.estado(true);
    try { rec.start(); } catch { this.activo = false; return Promise.reject({ code: 'upstream_error' }); }
    return Promise.resolve();
  },
  async parar() {
    if (!this.activo) return;
    if (dic) return dic.stop();
    const r = rec;
    await new Promise(ok => { r.addEventListener('end', ok, { once: true }); r.stop(); setTimeout(ok, 1500); });
  },
};

// ---------- IA ----------
let sample = null;
export const ia = {
  disponible: false,
  async preparar() { sample = await usar('sample'); this.disponible = !!sample; },
  async json(prompt, signal) {
    try { return await sample.json(prompt, { signal, cache: false }); }
    catch (e) {
      if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled'].includes(e?.code)) this.disponible = false;
      throw e;
    }
  },
};

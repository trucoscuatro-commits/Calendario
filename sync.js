'use strict';

/* =========================================================
   Fase 2 · Conexión con Google Calendar a través de Apps Script
   - La URL y la clave se guardan solo en este dispositivo (localStorage).
   - Lo último descargado se guarda también, para abrir al instante y sin conexión.
   ========================================================= */

const Sync = (() => {
  const K_CONN = 'cal.conexion';
  const K_CACHE = 'cal.cache';
  const REFRESH_MS = 5 * 60 * 1000;   // actualiza cada 5 minutos
  const DIAS = 15;                    // días que se descargan (7 + 7 + margen)

  const read = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
  let conn = read(K_CONN);
  let status = { state: 'idle', ts: null, error: '' };
  let loading = false;

  const hhmm = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });

  /* ---------- Llamadas al script ---------- */

  async function call(accion, datos = {}, c = conn) {
    if (!c) throw new Error('Primero configura la conexión (⚙)');
    let res;
    try {
      // text/plain evita la comprobación CORS previa, que Apps Script no admite
      res = await fetch(c.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...datos, clave: c.clave, accion }),
      });
    } catch {
      throw new Error('No se pudo contactar con el script (¿sin internet, o la implementación no es "Cualquier usuario"?)');
    }
    let j;
    try { j = await res.json(); }
    catch { throw new Error('Respuesta inesperada: revisa que la URL sea la de /exec y que el acceso sea "Cualquier usuario"'); }
    if (!j.ok) throw new Error(j.error || 'Error desconocido');
    return j.data;
  }

  /* ---------- Conversión de datos ---------- */

  function fromServer(o) {
    const base = {
      id: o.id, type: o.tipo, title: o.titulo || '(sin título)',
      location: o.lugar || '', recurring: !!o.recurrente,
    };
    if (o.todoElDia) return { ...base, allDay: true, startKey: o.desde, endKey: o.hasta };
    return { ...base, allDay: false, start: new Date(o.inicio), end: new Date(o.fin) };
  }

  function apply(data) {
    Cal.setPlaces((data.lugares || []).map(l => ({ name: l.nombre, minutes: l.minutos })));
    Cal.setEvents((data.eventos || []).map(fromServer));
  }

  /* ---------- Carga ---------- */

  let again = false;
  async function refresh() {
    if (!conn) return;
    if (loading) { again = true; return; }   // se repetirá al terminar la carga en curso
    loading = true;
    setStatus('loading');
    try {
      const data = await call('cargar', { dias: DIAS });
      const ts = Date.now();
      localStorage.setItem(K_CACHE, JSON.stringify({ ts, data }));
      apply(data);
      setStatus('ok', ts);
    } catch (e) {
      setStatus('error', status.ts, e.message);
    } finally {
      loading = false;
      if (again) { again = false; refresh(); }
    }
  }

  /* ---------- Indicador de estado ---------- */

  function setStatus(state, ts = status.ts, error = '') {
    status = { state, ts, error };
    const b = document.getElementById('btn-sync');
    b.classList.toggle('err', state === 'error');
    b.classList.toggle('off', !conn);
    const when = ts ? hhmm.format(new Date(ts)) : '';
    if (!conn) { b.textContent = 'Conectar calendario'; b.title = 'Configurar la conexión con Google Calendar'; return; }
    if (state === 'loading') { b.textContent = 'Actualizando…'; return; }
    if (state === 'error') {
      b.textContent = when ? `⚠ Sin actualizar · datos de las ${when}` : '⚠ Error de conexión';
      b.title = error + '\n(toca para reintentar)';
      return;
    }
    b.textContent = when ? `✓ Actualizado ${when}` : '';
    b.title = 'Actualizar ahora';
  }

  /* ---------- Diálogo de conexión ---------- */

  const dlg = document.getElementById('dlg-conexion');
  const inUrl = document.getElementById('in-url');
  const inClave = document.getElementById('in-clave');
  const msg = document.getElementById('cfg-msg');

  function openDialog() {
    inUrl.value = conn ? conn.url : '';
    inClave.value = conn ? conn.clave : '';
    msg.textContent = '';
    msg.className = 'cfg-msg';
    document.getElementById('btn-desconectar').hidden = !conn;
    dlg.showModal();
  }

  document.getElementById('form-conexion').addEventListener('submit', async ev => {
    ev.preventDefault();
    const c = { url: inUrl.value.trim(), clave: inClave.value.trim() };
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+\/exec$/.test(c.url)) {
      msg.textContent = 'La URL debe empezar por https://script.google.com/ y terminar en /exec';
      msg.className = 'cfg-msg err';
      return;
    }
    if (!c.clave) { msg.textContent = 'Falta la clave'; msg.className = 'cfg-msg err'; return; }
    msg.textContent = 'Probando…';
    msg.className = 'cfg-msg';
    try {
      const r = await call('ping', {}, c);
      conn = c;
      localStorage.setItem(K_CONN, JSON.stringify(c));
      msg.textContent = '✓ Conectado: ' + r.calendarios.join(', ');
      msg.className = 'cfg-msg ok';
      setStatus('idle');
      refresh();
      setTimeout(() => dlg.close(), 900);
    } catch (e) {
      msg.textContent = e.message;
      msg.className = 'cfg-msg err';
    }
  });

  document.getElementById('btn-cancelar').addEventListener('click', () => dlg.close());

  document.getElementById('btn-desconectar').addEventListener('click', () => {
    if (!confirm('¿Quitar la conexión de este dispositivo? Tus eventos siguen en Google Calendar.')) return;
    conn = null;
    localStorage.removeItem(K_CONN);
    localStorage.removeItem(K_CACHE);
    Cal.setEvents([]);
    Cal.setPlaces([]);
    setStatus('idle', null);
    dlg.close();
  });

  document.getElementById('btn-cfg').addEventListener('click', openDialog);
  document.getElementById('btn-sync').addEventListener('click', () => (conn ? refresh() : openDialog()));

  /* ---------- Arranque ---------- */

  const cache = read(K_CACHE);
  if (conn && cache && cache.data) { apply(cache.data); status.ts = cache.ts; }
  setStatus('idle', status.ts);
  refresh();

  setInterval(refresh, REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && (!status.ts || Date.now() - status.ts > 60 * 1000)) refresh();
  });
  window.addEventListener('online', refresh);

  // Guarda la tabla de trayectos completa (lista de { name, minutes }) y la aplica al momento
  async function savePlaces(list) {
    const r = await call('guardarLugares', { lugares: list.map(p => ({ nombre: p.name, minutos: p.minutes })) });
    const lugares = r.lugares || [];
    Cal.setPlaces(lugares.map(l => ({ name: l.nombre, minutes: l.minutos })));
    const c = read(K_CACHE);
    if (c && c.data) { c.data.lugares = lugares; localStorage.setItem(K_CACHE, JSON.stringify(c)); }
    return lugares;
  }

  return { call, refresh, savePlaces, get connected() { return !!conn; } };
})();

window.Sync = Sync;

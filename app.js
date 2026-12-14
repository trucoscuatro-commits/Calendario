'use strict';

/* =========================================================
   Calendario personal · Fase 1: pantalla
   Todo se calcula en hora de Madrid, esté donde esté el dispositivo.
   ========================================================= */

const TZ = 'Europe/Madrid';
const H0 = 7, H1 = 22, SPAN = H1 - H0;   // franja visible 7:00–22:00
const PM = 14;                             // desde aquí, sombreado de tarde
const ORIGIN = 'Pacífico';                 // desde dónde sales

const TYPES = {
  examenes:     { nombre: 'Exámenes',     color: '#e03e3e' },
  uni:          { nombre: 'Uni',          color: '#3a6fd8' },
  particulares: { nombre: 'Particulares', color: '#8b5cf6' },
  deporte:      { nombre: 'Deporte',      color: '#f08c1a' },
  personal:     { nombre: 'Personal',     color: '#16a37f' },
};
// Lo que aparece en las tarjetas de la semana siguiente
const IMPORTANT_TYPES = ['examenes'];

const DIAS   = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_C = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES  = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
                'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const state = {
  events: [],   // se rellenará desde Google Calendar (fase 2)
  places: [],   // lugares habituales con minutos de trayecto (fase 4)
  now: new Date(),
};

/* ---------- Fechas en hora de Madrid ---------- */

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function madrid(date) {
  const o = {};
  for (const p of partsFmt.formatToParts(date)) o[p.type] = p.value;
  return {
    y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second,
    key: `${o.year}-${o.month}-${o.day}`,
  };
}
function keyParts(key) { const [y, m, d] = key.split('-').map(Number); return { y, m, d }; }
function keyUTC(key) { const { y, m, d } = keyParts(key); return Date.UTC(y, m - 1, d); }
function addDays(key, n) { return new Date(keyUTC(key) + n * 864e5).toISOString().slice(0, 10); }
function weekday(key) { return new Date(keyUTC(key)).getUTCDay(); }
function daysBetween(a, b) { return Math.round((keyUTC(b) - keyUTC(a)) / 864e5); }
function hourFloat(p) { return p.h + p.mi / 60 + p.s / 3600; }
function pct(h) { return Math.min(100, Math.max(0, (h - H0) / SPAN * 100)); }
function hhmm(date) { const p = madrid(date); return `${p.h}:${String(p.mi).padStart(2, '0')}`; }
function shortDay(key) { const p = keyParts(key); return `${DIAS_C[weekday(key)]} ${p.d} ${MESES_C[p.m - 1]}`; }

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function color(e) { return (TYPES[e.type] || TYPES.personal).color; }
function eventDayKey(e) { return e.allDay ? e.startKey : madrid(e.start).key; }

/* ---------- Trayectos ---------- */

// "Escuela " y "escuela" o "Pacífico" y "pacifico" cuentan como el mismo lugar
function normPlace(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function travelMinutes(location) {
  const l = normPlace(location);
  if (!l) return null;
  const p = state.places.find(x => normPlace(x.name) === l);
  return p ? p.minutes : null;
}

/* ---------- Cabecera ---------- */

function renderClock() {
  const p = madrid(state.now);
  document.getElementById('fecha').textContent =
    `${DIAS[weekday(p.key)]}, ${p.d} de ${MESES[p.m - 1]} de ${p.y}`;
  document.getElementById('hora').textContent = `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
}

function relative(ms) {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'ya';
  if (min < 60) return `en ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h >= 24) { const d = Math.round(h / 24); return `en ${d} día${d === 1 ? '' : 's'}`; }
  return m ? `en ${h} h ${String(m).padStart(2, '0')} min` : `en ${h} h`;
}

function dayWord(key) {
  const today = madrid(state.now).key;
  const n = daysBetween(today, key);
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  return shortDay(key);
}

function renderNext() {
  const now = state.now;
  const box = document.getElementById('next');
  const timed = state.events.filter(e => !e.allDay && e.end > now).sort((a, b) => a.start - b.start);
  const current = timed.find(e => e.start <= now);
  const next = timed.find(e => e.start > now);

  let html = '<div class="next-label">Lo próximo</div>';
  if (!next) {
    html += '<div class="next-empty">Nada pendiente por ahora</div>';
  } else {
    const key = madrid(next.start).key;
    html += `<div class="next-main"><span class="dot" style="--c:${color(next)}"></span>
      <b>${esc(next.title)}</b>
      <span class="meta">${dayWord(key)} · ${hhmm(next.start)}–${hhmm(next.end)}${next.location ? ' · ' + esc(next.location) : ''}</span></div>`;
    const travel = travelMinutes(next.location);
    if (travel != null) {
      const leave = new Date(next.start.getTime() - travel * 60000);
      const left = leave - now;
      html += `<div class="next-leave${left < 15 * 60000 ? ' urgent' : ''}">Sal a las <b>${hhmm(leave)}</b>
        · ${left <= 0 ? '¡sal ya!' : relative(left)} (${travel} min de trayecto)</div>`;
    } else {
      html += `<div class="next-leave">Empieza ${relative(next.start - now)}</div>`;
    }
  }
  if (current) html += `<div class="next-now">Ahora: ${esc(current.title)} hasta las ${hhmm(current.end)}</div>`;
  box.innerHTML = html;
}

/* ---------- Vista de 7 días ---------- */

// Reparte en carriles los eventos que se solapan
function layoutLanes(evs) {
  const out = [];
  let cluster = [], lanesEnd = [], clusterEnd = 0;
  const flush = () => { cluster.forEach(c => { c.lanes = lanesEnd.length; }); cluster = []; lanesEnd = []; };
  for (const e of evs) {
    if (cluster.length && e.start.getTime() >= clusterEnd) flush();
    let lane = lanesEnd.findIndex(t => t <= e.start.getTime());
    if (lane < 0) { lane = lanesEnd.length; lanesEnd.push(0); }
    lanesEnd[lane] = e.end.getTime();
    const item = { e, lane, lanes: 1 };
    cluster.push(item); out.push(item);
    clusterEnd = Math.max(clusterEnd, e.end.getTime());
  }
  flush();
  return out;
}

function renderWeek() {
  const now = state.now;
  const np = madrid(now);
  const today = np.key;
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));

  let html = '<div class="corner"></div>';
  days.forEach((k, i) => {
    const w = weekday(k), p = keyParts(k);
    const name = i === 0 ? 'hoy' : i === 1 ? 'mañana' : DIAS_C[w];
    html += `<div class="dh${i === 0 ? ' is-today' : ''}${w === 0 || w === 6 ? ' is-weekend' : ''}">
      <span class="dh-name">${name}</span><span class="dh-num">${p.d}</span></div>`;
  });

  // Eventos de día completo (solo si hay alguno)
  const allDay = days.map(k => state.events.filter(e => e.allDay && e.startKey <= k && e.endKey > k));
  if (allDay.some(a => a.length)) {
    html += '<div class="ad-label">todo el día</div>';
    allDay.forEach(list => {
      html += `<div class="ad-cell">${list.map(e =>
        `<div class="ev-ad" data-i="${state.events.indexOf(e)}" style="--c:${color(e)}" title="${esc(e.title)}">${esc(e.title)}</div>`).join('')}</div>`;
    });
  }

  // Columna de horas
  html += `<div class="hours"><div class="pm" style="top:${pct(PM)}%"></div>`;
  for (let h = H0; h <= H1; h++) html += `<span style="top:${(h - H0) / SPAN * 100}%">${h}:00</span>`;
  html += '</div>';

  // Columnas de días
  days.forEach((k, i) => {
    let col = `<div class="col${i === 0 ? ' is-today' : ''}"><div class="pm" style="top:${pct(PM)}%"></div>`;
    if (i === 0) {
      const n = pct(hourFloat(np));
      col += `<div class="past" style="height:${n}%"></div>`;
      if (n > 0 && n < 100) col += `<div class="now" style="top:${n}%"></div>`;
    }
    const evs = state.events
      .filter(e => !e.allDay && madrid(e.start).key === k)
      .sort((a, b) => a.start - b.start || b.end - a.end);

    for (const { e, lane, lanes } of layoutLanes(evs)) {
      const sp = madrid(e.start), ep = madrid(e.end);
      const s = hourFloat(sp);
      const en = ep.key !== k ? 24 : hourFloat(ep);
      const top = pct(s);
      const height = Math.max(pct(en) - top, 100 / SPAN / 2.2);
      const done = e.end <= now;
      const short = en - s < 0.9;
      const meta = `${hhmm(e.start)}–${hhmm(e.end)}${e.location ? ' · ' + esc(e.location) : ''}`;
      const pos = `left:calc(${lane / lanes * 100}% + 2px);width:calc(${100 / lanes}% - 4px)`;

      // Franja rayada del trayecto: desde la hora de salida hasta el inicio
      const travel = travelMinutes(e.location);
      if (travel > 0 && !done) {
        const leave = new Date(e.start.getTime() - travel * 60000);
        const tTop = pct(s - travel / 60);
        if (top - tTop > 0) {
          col += `<div class="travel" style="--c:${color(e)};top:${tTop}%;height:${top - tTop}%;${pos}"
            title="Trayecto de ${travel} min · sal a las ${hhmm(leave)}"><span>sal ${hhmm(leave)}</span></div>`;
        }
      }
      col += `<div class="ev${done ? ' done' : ''}${short ? ' short' : ''}" data-i="${state.events.indexOf(e)}"
        style="--c:${color(e)};top:${top}%;height:${height}%;${pos}"
        title="${esc(e.title)} · ${meta}">
        <div class="ev-t">${done ? '<span class="ck">✓</span>' : ''}${esc(e.title)}</div>
        <div class="ev-m">${meta}</div></div>`;
    }
    col += '</div>';
    html += col;
  });

  document.getElementById('week').innerHTML = html;
}

/* ---------- Semana siguiente: solo lo importante ---------- */

function renderLater() {
  const today = madrid(state.now).key;
  let html = '';
  for (let i = 7; i < 14; i++) {
    const k = addDays(today, i);
    const w = weekday(k), p = keyParts(k);
    const imp = state.events
      .filter(e => IMPORTANT_TYPES.includes(e.type) && eventDayKey(e) === k)
      .sort((a, b) => (a.start || 0) - (b.start || 0));
    html += `<div class="card${w === 0 || w === 6 ? ' is-weekend' : ''}">
      <div class="card-h"><span class="d">${DIAS[w]}</span><span class="n">${p.d} ${MESES_C[p.m - 1]}</span></div>
      ${imp.length ? imp.map(e => `<div class="imp" data-i="${state.events.indexOf(e)}" style="--c:${color(e)}"><b>${esc(e.title)}</b>
        <small>${e.allDay ? 'todo el día' : hhmm(e.start) + '–' + hhmm(e.end)}${e.location ? ' · ' + esc(e.location) : ''}</small></div>`).join('')
        : '<span class="empty">·</span>'}
    </div>`;
  }
  document.getElementById('later').innerHTML = html;
}

/* ---------- Cuenta atrás de exámenes ---------- */

function renderCountdown() {
  const now = state.now;
  const today = madrid(now).key;
  const exams = state.events
    .filter(e => e.type === 'examenes' && (e.allDay ? e.endKey > today : e.end > now))
    .sort((a, b) => eventDayKey(a).localeCompare(eventDayKey(b)) || (a.start || 0) - (b.start || 0));

  const el = document.getElementById('countdown');
  if (!exams.length) { el.innerHTML = '<li class="none">No hay exámenes próximos</li>'; return; }

  el.innerHTML = exams.map(e => {
    const k = eventDayKey(e);
    const n = Math.max(0, daysBetween(today, k));
    const num = n === 0 ? '¡Hoy!' : n;
    const unit = n === 0 ? '' : n === 1 ? 'día' : 'días';
    return `<li data-i="${state.events.indexOf(e)}" class="${n === 0 ? 'today soon' : n <= 7 ? 'soon' : ''}">
      <div class="cd-n"><b>${num}</b><span>${unit}</span></div>
      <div class="cd-t"><b>${esc(e.title)}</b><small>${shortDay(k)}${e.allDay ? '' : ' · ' + hhmm(e.start)}</small></div></li>`;
  }).join('');
}

/* ---------- Bucle principal ---------- */

function renderAll() {
  state.now = new Date();
  renderClock();
  renderNext();
  renderWeek();
  renderLater();
  renderCountdown();
}

let lastMinute = -1;
function tick() {
  const now = new Date();
  const m = Math.floor(now.getTime() / 60000);
  if (m !== lastMinute) { lastMinute = m; renderAll(); }
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// Tocar un evento abre el editor (editor.js)
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-i]');
  if (!el || !window.Editor) return;
  const e = state.events[+el.dataset.i];
  if (e) Editor.open(e);
});

// Al volver a la app (p. ej. tras bloquear el iPad) se redibuja al momento
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastMinute = -1; tick(); } });

/* Punto de entrada para las siguientes fases.
   Formato de evento:
   { id, type: 'examenes'|'uni'|'particulares'|'deporte'|'personal', title,
     start: Date, end: Date, location, allDay: false }
   o de día completo: { ..., allDay: true, startKey: 'AAAA-MM-DD', endKey: 'AAAA-MM-DD' (exclusivo) } */
window.Cal = {
  setEvents(list) { state.events = list; renderAll(); },
  setPlaces(list) { state.places = list; renderAll(); },
  TYPES,
};

renderAll();
setInterval(tick, 1000);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

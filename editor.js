'use strict';

/* =========================================================
   Fase 3 · Añadir, editar y borrar eventos
   Usa las utilidades de app.js (madrid, addDays, TYPES, travelMinutes…)
   y Sync.call de sync.js.
   ========================================================= */

const Editor = (() => {
  const $ = id => document.getElementById(id);
  const dlg = $('dlg-evento');
  const pad = n => String(n).padStart(2, '0');

  // Botones rápidos: tipo, título y duración por defecto
  const PRESETS = {
    particular: { tipo: 'particulares', titulo: 'Clase particular', min: 60 },
    estudio:    { tipo: 'uni',          titulo: 'Estudio',          min: 120 },
    deporte:    { tipo: 'deporte',      titulo: 'Deporte',          min: 90 },
    otro:       { tipo: 'personal',     titulo: '',                 min: 60 },
  };
  const PRESET_TITLES = Object.values(PRESETS).map(p => p.titulo).filter(Boolean);
  const DURS = [[30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h'], [240, '4 h'], ['todo', 'Todo el día']];

  let f = {};          // estado del formulario: tipo, fecha, hora, min (número o 'todo')
  let editing = null;  // evento que se está editando (o null si es nuevo)
  let busy = false;

  /* ---------- Construcción de los botones ---------- */

  $('ev-tipos').innerHTML = Object.entries(TYPES).map(([k, t]) =>
    `<button type="button" class="chip" data-tipo="${k}" style="--c:${t.color}">${t.nombre}</button>`).join('');
  $('ev-duraciones').innerHTML = DURS.map(([v, l]) =>
    `<button type="button" class="chip" data-min="${v}">${l}</button>`).join('');

  function buildDays() {
    const today = madrid(new Date()).key;
    $('ev-dias').innerHTML = Array.from({ length: 7 }, (_, i) => {
      const k = addDays(today, i);
      const label = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : `${DIAS_C[weekday(k)]} ${keyParts(k).d}`;
      return `<button type="button" class="chip" data-fecha="${k}">${label}</button>`;
    }).join('');
  }

  function buildPlaces() {
    const names = new Set(state.places.map(p => p.name));
    state.events.forEach(e => { if (e.location) names.add(e.location); });
    $('lista-lugares').innerHTML = [...names].sort((a, b) => a.localeCompare(b, 'es'))
      .map(n => `<option value="${esc(n)}"></option>`).join('');
  }

  /* ---------- Pintar el estado ---------- */

  function paint() {
    document.querySelectorAll('#ev-tipos .chip').forEach(b => b.classList.toggle('on', b.dataset.tipo === f.tipo));
    document.querySelectorAll('#ev-dias .chip').forEach(b => b.classList.toggle('on', b.dataset.fecha === f.fecha));
    document.querySelectorAll('#ev-duraciones .chip').forEach(b => b.classList.toggle('on', String(f.min) === b.dataset.min));
    $('ev-fecha').value = f.fecha;
    $('ev-hora').value = f.hora;
    $('fld-hora').hidden = f.min === 'todo';
    $('fld-hasta').hidden = !$('ev-semanal').checked;
    updateLeave();
  }

  // Minutos escritos en el campo «lugar nuevo» (o null)
  function newPlaceMinutes() {
    const v = $('ev-min-lugar').value.trim();
    const n = Number(v);
    return v !== '' && Number.isFinite(n) && n >= 0 && n <= 600 ? Math.round(n) : null;
  }

  function updateLeave() {
    const out = $('ev-salida');
    const lugar = $('ev-lugar').value.trim();
    const known = travelMinutes(lugar);
    // Lugar que no está en la tabla: se piden los minutos aquí mismo
    $('fld-min-lugar').hidden = !lugar || known != null || !Sync.connected;
    const m = known != null ? known : (lugar ? newPlaceMinutes() : null);
    if (m == null || f.min === 'todo' || !f.hora) { out.textContent = ''; return; }
    const [h, mi] = f.hora.split(':').map(Number);
    let t = h * 60 + mi - m;
    const prev = t < 0 ? ' del día anterior' : '';
    t = (t + 1440) % 1440;
    out.innerHTML = `Sal de ${esc(ORIGIN)} a las <b>${Math.floor(t / 60)}:${pad(t % 60)}</b>${prev} · ${m} min de trayecto`;
  }

  function defaultHour() {
    const p = madrid(new Date());
    return `${pad(Math.min(Math.max(p.h + 1, H0), H1 - 1))}:00`;
  }

  function msg(text, kind = '') { $('ev-msg').textContent = text; $('ev-msg').className = 'cfg-msg ' + kind; }

  /* ---------- Abrir ---------- */

  function open(ev = null) {
    editing = ev;
    buildDays();
    buildPlaces();
    msg('');
    $('ev-semanal').checked = false;
    $('ev-hasta').value = '';
    $('ev-serie').checked = false;
    $('ev-min-lugar').value = '';
    document.querySelectorAll('#ev-rapidos .chip').forEach(b => b.classList.remove('on'));

    if (!ev) {
      f = { tipo: 'personal', fecha: madrid(new Date()).key, hora: defaultHour(), min: 60 };
      $('ev-title').value = '';
      $('ev-lugar').value = '';
      $('ev-h').textContent = 'Nuevo evento';
    } else {
      if (ev.allDay) {
        f = { tipo: ev.type, fecha: ev.startKey, hora: defaultHour(), min: 'todo' };
      } else {
        const p = madrid(ev.start);
        f = { tipo: ev.type, fecha: p.key, hora: `${pad(p.h)}:${pad(p.mi)}`, min: Math.round((ev.end - ev.start) / 60000) };
      }
      $('ev-title').value = ev.title === '(sin título)' ? '' : ev.title;
      $('ev-lugar').value = ev.location || '';
      $('ev-h').textContent = ev.recurring ? 'Editar evento (repetido)' : 'Editar evento';
    }

    const isEdit = !!ev;
    $('ev-rapidos').hidden = isEdit;
    $('fld-semanal').hidden = isEdit;
    $('fld-serie').hidden = !(isEdit && ev.recurring);
    $('ev-borrar').hidden = !isEdit;
    // El tipo de un evento repetido no se puede cambiar desde aquí
    document.querySelectorAll('#ev-tipos .chip').forEach(b => { b.disabled = isEdit && ev.recurring; });

    if (!Sync.connected) msg('Conecta primero tu calendario con el botón ⚙.', 'err');
    $('ev-guardar').disabled = !Sync.connected;
    paint();
    dlg.showModal();
    $('ev-cerrar').focus();
  }

  /* ---------- Interacción ---------- */

  $('ev-rapidos').addEventListener('click', e => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    const p = PRESETS[b.dataset.preset];
    f.tipo = p.tipo;
    f.min = p.min;
    const t = $('ev-title');
    if (!t.value.trim() || PRESET_TITLES.includes(t.value.trim())) t.value = p.titulo;
    document.querySelectorAll('#ev-rapidos .chip').forEach(x => x.classList.toggle('on', x === b));
    paint();
    if (!p.titulo) t.focus();
  });
  $('ev-tipos').addEventListener('click', e => {
    const b = e.target.closest('[data-tipo]');
    if (b && !b.disabled) { f.tipo = b.dataset.tipo; paint(); }
  });
  $('ev-dias').addEventListener('click', e => {
    const b = e.target.closest('[data-fecha]');
    if (b) { f.fecha = b.dataset.fecha; paint(); }
  });
  $('ev-duraciones').addEventListener('click', e => {
    const b = e.target.closest('[data-min]');
    if (b) { f.min = b.dataset.min === 'todo' ? 'todo' : Number(b.dataset.min); paint(); }
  });
  $('ev-fecha').addEventListener('change', e => { if (e.target.value) { f.fecha = e.target.value; paint(); } });
  $('ev-hora').addEventListener('input', e => { f.hora = e.target.value; updateLeave(); });
  $('ev-lugar').addEventListener('input', updateLeave);
  $('ev-min-lugar').addEventListener('input', updateLeave);
  $('ev-semanal').addEventListener('change', paint);
  $('ev-cerrar').addEventListener('click', () => dlg.close());
  $('ev-cancelar').addEventListener('click', () => dlg.close());

  function instanceKey(e) { return e.allDay ? e.startKey : e.start.toISOString(); }

  /* ---------- Guardar ---------- */

  $('form-evento').addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const titulo = $('ev-title').value.trim();
    if (!titulo) { msg('Escribe un título.', 'err'); $('ev-title').focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha || '')) { msg('Elige el día.', 'err'); return; }
    if (f.min !== 'todo' && !/^\d{2}:\d{2}$/.test(f.hora || '')) { msg('Elige la hora.', 'err'); return; }

    const datos = {
      tipo: f.tipo, titulo, fecha: f.fecha, hora: f.hora,
      minutos: f.min === 'todo' ? 60 : f.min, todoElDia: f.min === 'todo',
      lugar: $('ev-lugar').value.trim(),
    };

    busy = true;
    $('ev-guardar').disabled = true;
    msg('Guardando…');
    try {
      if (!editing) {
        if ($('ev-semanal').checked) {
          datos.semanal = true;
          if ($('ev-hasta').value) datos.hastaFecha = $('ev-hasta').value;
        }
        await Sync.call('crear', datos);
      } else {
        const base = { id: editing.id, tipoOriginal: editing.type, inicioOriginal: instanceKey(editing) };
        if (editing.recurring && $('ev-serie').checked) await Sync.call('editar', { ...base, ...datos, serie: true });
        await Sync.call('editar', { ...base, ...datos });
      }
      // Lugar nuevo con minutos: se añade a la tabla de trayectos
      const nm = newPlaceMinutes();
      let extra = '';
      if (datos.lugar && nm != null && travelMinutes(datos.lugar) == null) {
        try {
          await Sync.savePlaces([...state.places, { name: datos.lugar, minutes: nm }]);
          extra = ' y lugar guardado en trayectos';
        } catch {
          extra = ' (el lugar no se pudo guardar en trayectos)';
        }
      }
      dlg.close();
      toast((editing ? 'Cambios guardados' : 'Evento añadido') + extra);
      Sync.refresh();
    } catch (err) {
      msg(err.message, 'err');
    } finally {
      busy = false;
      $('ev-guardar').disabled = !Sync.connected;
    }
  });

  /* ---------- Borrar ---------- */

  function askSeries() {
    const d = $('dlg-borrar');
    return new Promise(resolve => {
      d.returnValue = '';
      d.addEventListener('close', () => resolve(d.returnValue), { once: true });
      d.showModal();
    });
  }

  $('ev-borrar').addEventListener('click', async () => {
    if (!editing || busy) return;
    let serie = false;
    if (editing.recurring) {
      const r = await askSeries();
      if (!r) return;
      serie = r === 'serie';
    } else if (!confirm(`¿Borrar «${editing.title}»?`)) {
      return;
    }
    busy = true;
    msg('Borrando…');
    try {
      await Sync.call('borrar', { id: editing.id, tipo: editing.type, inicio: instanceKey(editing), serie });
      dlg.close();
      toast('Evento borrado');
      Sync.refresh();
    } catch (err) {
      msg(err.message, 'err');
    } finally {
      busy = false;
    }
  });

  $('btn-add').addEventListener('click', () => open());

  return { open };
})();

window.Editor = Editor;

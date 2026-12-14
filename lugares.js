'use strict';

/* =========================================================
   Fase 4 · Tabla de trayectos desde Pacífico
   Se guarda en las propiedades del Apps Script → igual en PC e iPad.
   Sin APIs de mapas: los minutos los pones tú (el enlace 🗺 abre
   Google Maps normal para consultarlos).
   ========================================================= */

const Lugares = (() => {
  const $ = id => document.getElementById(id);
  const dlg = $('dlg-lugares');
  const filas = $('lg-filas');

  function mapsUrl(nombre) {
    const q = new URLSearchParams({
      api: '1', origin: `${ORIGIN}, Madrid`, destination: `${nombre}, Madrid`, travelmode: 'transit',
    });
    return `https://www.google.com/maps/dir/?${q}`;
  }

  function fila(p = { name: '', minutes: '' }) {
    const d = document.createElement('div');
    d.className = 'lg-fila';
    d.innerHTML = `
      <input class="lg-nombre" maxlength="80" autocomplete="off" placeholder="Nombre (p. ej. Escuela)" aria-label="Lugar">
      <input class="lg-min" type="number" inputmode="numeric" min="0" max="600" placeholder="min" aria-label="Minutos">
      <span class="lg-u">min</span>
      <a class="lg-maps" target="_blank" rel="noopener" title="Ver la ruta en Google Maps">🗺</a>
      <button type="button" class="btn-icon lg-quitar" aria-label="Quitar">✕</button>`;
    const nombre = d.querySelector('.lg-nombre');
    const link = d.querySelector('.lg-maps');
    nombre.value = p.name;
    d.querySelector('.lg-min').value = p.minutes;
    const upd = () => { link.href = mapsUrl(nombre.value.trim() || ''); link.hidden = !nombre.value.trim(); };
    nombre.addEventListener('input', upd);
    upd();
    d.querySelector('.lg-quitar').addEventListener('click', () => d.remove());
    return d;
  }

  function msg(t, k = '') { $('lg-msg').textContent = t; $('lg-msg').className = 'cfg-msg ' + k; }

  function open() {
    filas.innerHTML = '';
    [...state.places].sort((a, b) => a.name.localeCompare(b.name, 'es')).forEach(p => filas.append(fila(p)));
    if (!state.places.length) filas.append(fila());
    msg(Sync.connected ? '' : 'Conecta primero tu calendario con el botón ⚙.', Sync.connected ? '' : 'err');
    $('lg-guardar').disabled = !Sync.connected;
    dlg.showModal();
    $('lg-cerrar').focus();
  }

  $('lg-anadir').addEventListener('click', () => {
    const f = fila();
    filas.append(f);
    f.querySelector('.lg-nombre').focus();
  });

  $('form-lugares').addEventListener('submit', async e => {
    e.preventDefault();
    const lista = [];
    const vistos = new Set();
    for (const f of filas.querySelectorAll('.lg-fila')) {
      const name = f.querySelector('.lg-nombre').value.trim();
      const minTxt = f.querySelector('.lg-min').value.trim();
      if (!name && !minTxt) continue;              // fila vacía: se ignora
      if (!name) { msg('Falta el nombre de un lugar.', 'err'); return; }
      const minutes = Number(minTxt);
      if (minTxt === '' || !Number.isFinite(minutes) || minutes < 0 || minutes > 600) {
        msg(`Pon los minutos de «${name}» (entre 0 y 600).`, 'err'); return;
      }
      if (vistos.has(normPlace(name))) { msg(`«${name}» está repetido.`, 'err'); return; }
      vistos.add(normPlace(name));
      lista.push({ name, minutes: Math.round(minutes) });
    }
    $('lg-guardar').disabled = true;
    msg('Guardando…');
    try {
      await Sync.savePlaces(lista);
      dlg.close();
      toast('Trayectos guardados');
    } catch (err) {
      msg(err.message, 'err');
    } finally {
      $('lg-guardar').disabled = !Sync.connected;
    }
  });

  $('lg-cerrar').addEventListener('click', () => dlg.close());
  $('lg-cancelar').addEventListener('click', () => dlg.close());
  $('btn-lugares').addEventListener('click', open);

  return { open };
})();

window.Lugares = Lugares;

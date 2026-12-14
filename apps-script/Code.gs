/**
 * Calendario personal · servicio en Google Apps Script
 *
 * Se ejecuta con TU cuenta de Google y hace de puente entre la app y Google Calendar.
 * No contiene ninguna clave: la clave se genera con instalar() y se guarda en las
 * propiedades del script (Configuración del proyecto → Propiedades del script).
 *
 * Funciones para ejecutar a mano desde el editor:
 *   instalar()   → crea los 5 calendarios (si faltan) y genera la clave. Muestra la clave.
 *   verClave()   → vuelve a mostrar la clave.
 *   nuevaClave() → cambia la clave (si crees que alguien la ha visto).
 */

const TZ = 'Europe/Madrid';
const TIPOS = {
  examenes:     { nombre: 'Exámenes',     color: '#E03E3E' },
  uni:          { nombre: 'Uni',          color: '#3A6FD8' },
  particulares: { nombre: 'Particulares', color: '#8B5CF6' },
  deporte:      { nombre: 'Deporte',      color: '#F08C1A' },
  personal:     { nombre: 'Personal',     color: '#16A37F' },
};
const DIA_MS = 24 * 3600 * 1000;

function props_() { return PropertiesService.getScriptProperties(); }

/* ---------------- Funciones para ejecutar a mano ---------------- */

function instalar() {
  const p = props_();
  Object.keys(TIPOS).forEach(tipo => {
    const t = TIPOS[tipo];
    const id = p.getProperty('CAL_' + tipo);
    let cal = id ? CalendarApp.getCalendarById(id) : null;
    if (!cal) {
      cal = CalendarApp.getCalendarsByName(t.nombre).filter(c => c.isOwnedByMe())[0]
         || CalendarApp.createCalendar(t.nombre, { color: t.color, timeZone: TZ });
      p.setProperty('CAL_' + tipo, cal.getId());
    }
  });
  if (!p.getProperty('CLAVE')) p.setProperty('CLAVE', generarClave_());
  Logger.log('Calendarios listos: ' + Object.keys(TIPOS).map(k => TIPOS[k].nombre).join(', '));
  verClave();
}

function verClave() {
  Logger.log('TU CLAVE (cópiala en la app y no la compartas):\n' + props_().getProperty('CLAVE'));
}

function nuevaClave() {
  props_().setProperty('CLAVE', generarClave_());
  Logger.log('Clave cambiada. Ponla de nuevo en el PC y en el iPad.');
  verClave();
}

function generarClave_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

/* ---------------- Entrada web ---------------- */

function doGet() {
  return ContentService.createTextOutput('Calendario: servicio activo.');
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    const clave = props_().getProperty('CLAVE');
    if (!clave) throw new Error('Falta ejecutar instalar() en el editor de Apps Script');
    if (req.clave !== clave) throw new Error('Clave incorrecta');
    const accion = ACCIONES[req.accion];
    if (!accion) throw new Error('Acción desconocida: ' + req.accion);
    out = { ok: true, data: accion(req) };
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

const ACCIONES = {
  ping: () => ({ calendarios: Object.keys(TIPOS).map(t => cal_(t).getName()) }),
  cargar: cargar_,
  crear: crear_,
  editar: editar_,
  borrar: borrar_,
  guardarLugares: req => { guardarLugares_(req.lugares); return { lugares: leerLugares_() }; },
};

/* ---------------- Calendarios ---------------- */

function cal_(tipo) {
  if (!TIPOS[tipo]) throw new Error('Tipo desconocido: ' + tipo);
  const id = props_().getProperty('CAL_' + tipo);
  const cal = id && CalendarApp.getCalendarById(id);
  if (!cal) throw new Error('No encuentro el calendario "' + TIPOS[tipo].nombre + '". Ejecuta instalar().');
  return cal;
}

function fmt_(d, patron) { return Utilities.formatDate(d, TZ, patron); }
function hoy0_() { return Utilities.parseDate(fmt_(new Date(), 'yyyy-MM-dd'), TZ, 'yyyy-MM-dd'); }
function fecha_(texto) {   // 'AAAA-MM-DD' o 'AAAA-MM-DD HH:mm', en hora de Madrid
  return texto.length > 10
    ? Utilities.parseDate(texto, TZ, 'yyyy-MM-dd HH:mm')
    : Utilities.parseDate(texto, TZ, 'yyyy-MM-dd');
}

function aJson_(ev, tipo) {
  const o = {
    id: ev.getId(), tipo: tipo, titulo: ev.getTitle(), lugar: ev.getLocation(),
    recurrente: ev.isRecurringEvent(), todoElDia: ev.isAllDayEvent(),
  };
  if (o.todoElDia) {
    o.desde = fmt_(ev.getAllDayStartDate(), 'yyyy-MM-dd');
    o.hasta = fmt_(ev.getAllDayEndDate(), 'yyyy-MM-dd');   // exclusivo
  } else {
    o.inicio = ev.getStartTime().toISOString();
    o.fin = ev.getEndTime().toISOString();
  }
  return o;
}

/* ---------------- Leer ---------------- */

// Todos los eventos de los próximos `dias` días y, además, los exámenes de todo el año.
function cargar_(req) {
  const desde = hoy0_();
  const hasta = new Date(desde.getTime() + (Number(req.dias) || 15) * DIA_MS);
  const hastaExamenes = new Date(desde.getTime() + 400 * DIA_MS);
  const eventos = [];
  Object.keys(TIPOS).forEach(tipo => {
    const fin = tipo === 'examenes' ? hastaExamenes : hasta;
    cal_(tipo).getEvents(desde, fin).forEach(ev => eventos.push(aJson_(ev, tipo)));
  });
  return { eventos: eventos, lugares: leerLugares_() };
}

/* ---------------- Crear ---------------- */
// req: { tipo, titulo, fecha:'AAAA-MM-DD', hora:'HH:mm', minutos, lugar,
//        todoElDia?, semanal?, hastaFecha?:'AAAA-MM-DD' }
function crear_(req) {
  const cal = cal_(req.tipo);
  const titulo = String(req.titulo || '').trim() || '(sin título)';
  const opciones = req.lugar ? { location: String(req.lugar) } : {};

  let regla = null;
  if (req.semanal) {
    regla = CalendarApp.newRecurrence().addWeeklyRule();
    if (req.hastaFecha) regla.until(new Date(fecha_(req.hastaFecha).getTime() + DIA_MS - 1));
  }

  if (req.todoElDia) {
    const dia = fecha_(req.fecha);
    if (regla) return { id: cal.createAllDayEventSeries(titulo, dia, regla, opciones).getId() };
    return aJson_(cal.createAllDayEvent(titulo, dia, opciones), req.tipo);
  }

  const inicio = fecha_(req.fecha + ' ' + req.hora);
  const fin = new Date(inicio.getTime() + (Number(req.minutos) || 60) * 60000);
  if (regla) return { id: cal.createEventSeries(titulo, inicio, fin, regla, opciones).getId() };
  return aJson_(cal.createEvent(titulo, inicio, fin, opciones), req.tipo);
}

/* ---------------- Buscar un evento concreto ---------------- */
// Para eventos repetidos, el id es el de la serie: se usa `inicio` para encontrar ese día.
function buscar_(tipo, id, inicio) {
  const cal = cal_(tipo);
  if (inicio) {
    const t = inicio.length === 10 ? fecha_(inicio) : new Date(inicio);
    const ev = cal.getEvents(new Date(t.getTime() - 60000), new Date(t.getTime() + 60000))
      .filter(x => x.getId() === id)[0];
    if (ev) return ev;
  }
  const ev = cal.getEventById(id);
  if (!ev) throw new Error('No encuentro el evento (¿se borró desde otro sitio?)');
  return ev;
}

/* ---------------- Editar ---------------- */
// req: { id, tipoOriginal, inicioOriginal, serie?, ...mismos campos que crear }
// serie=true en un evento repetido: cambia título y lugar de todas las repeticiones.
function editar_(req) {
  const ev = buscar_(req.tipoOriginal, req.id, req.inicioOriginal);

  if (req.tipo && req.tipo !== req.tipoOriginal) {
    if (ev.isRecurringEvent()) throw new Error('Para cambiar el tipo de un evento repetido, bórralo y créalo de nuevo.');
    const nuevo = crear_(req);
    ev.deleteEvent();
    return nuevo;
  }

  if (req.serie && ev.isRecurringEvent()) {
    const s = ev.getEventSeries();
    s.setTitle(String(req.titulo || '').trim() || '(sin título)');
    s.setLocation(req.lugar || '');
    return { id: s.getId() };
  }

  ev.setTitle(String(req.titulo || '').trim() || '(sin título)');
  ev.setLocation(req.lugar || '');
  if (req.todoElDia) {
    ev.setAllDayDate(fecha_(req.fecha));
  } else if (req.fecha && req.hora) {
    const inicio = fecha_(req.fecha + ' ' + req.hora);
    ev.setTime(inicio, new Date(inicio.getTime() + (Number(req.minutos) || 60) * 60000));
  }
  return aJson_(ev, req.tipoOriginal);
}

/* ---------------- Borrar ---------------- */
// req: { id, tipo, inicio, serie? }  serie=true borra todas las repeticiones.
function borrar_(req) {
  const ev = buscar_(req.tipo, req.id, req.inicio);
  if (req.serie && ev.isRecurringEvent()) ev.getEventSeries().deleteEventSeries();
  else ev.deleteEvent();
  return { borrado: true };
}

/* ---------------- Lugares habituales (fase 4) ---------------- */

function leerLugares_() {
  try { return JSON.parse(props_().getProperty('LUGARES') || '[]'); } catch (e) { return []; }
}

function guardarLugares_(lista) {
  if (!Array.isArray(lista)) throw new Error('Lista de lugares no válida');
  const limpia = lista
    .map(l => ({ nombre: String(l.nombre || '').trim().slice(0, 80), minutos: Math.max(0, Math.min(600, Math.round(Number(l.minutos) || 0))) }))
    .filter(l => l.nombre);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { props_().setProperty('LUGARES', JSON.stringify(limpia)); }
  finally { lock.releaseLock(); }
}

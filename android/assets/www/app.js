'use strict';
console.log('app.js cargado');
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
var pending = {};
var cfg = {};
var snap = null;
var currentPage = 'status';
var pollTimer = null;
var inFlight = false;
var wsOk = false;
var lastPoll = 0;
var lastGuard = 0;
var jogStep = 10;
var guardState = localStorage.getItem('guardState') || '';
var TABS = [
  { id: 'status', label: 'Estado' },
  { id: 'control', label: 'Control' },
  { id: 'camera', label: 'Cámara' },
  { id: 'level', label: 'Nivelar' },
  { id: 'files', label: 'Ficheros' },
  { id: 'gcode', label: 'GCode' },
  { id: 'gpio', label: 'GPIO' },
  { id: 'notices', label: 'Avisos' },
  { id: 'settings', label: 'Ajustes' },
  { id: 'system', label: 'Sistema' }
];
var TAB_FOR_PAGE = {};

/* ---------------- puente ---------------- */
function native(op, payload) {
  return new Promise(function (resolve) {
    if (!window.Native) { resolve({ ok: false, error: 'Puente nativo no disponible' }); return; }
    var id = window.Native.request(op, JSON.stringify(payload || {}));
    pending[id] = resolve;
  });
}
window.onNativeResult = function (id, json) {
  var cb = pending[id];
  if (!cb) return;
  delete pending[id];
  var data;
  try { data = JSON.parse(json); } catch (e) { data = { ok: false, error: 'Respuesta inválida' }; }
  cb(data);
};

/* ---------------- utilidades ---------------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function num(v, d) { var n = parseFloat(v); return isNaN(n) ? d : n; }
function fmtTime(s) {
  if (s == null || isNaN(s)) return '--';
  s = Math.max(0, Math.round(s));
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h > 0) return h + 'h ' + m + 'm';
  if (m > 0) return m + 'm';
  return s + 's';
}
function fmtClock(ts) {
  var d = new Date(ts);
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}
function fmtSize(b) {
  if (!b) return '';
  if (b > 1048576) return (b / 1048576).toFixed(1) + ' MB';
  if (b > 1024) return Math.round(b / 1024) + ' KB';
  return b + ' B';
}
function toast(msg) {
  var t = $('#toast');
  t.textContent = msg;
  t.className = 'show';
  setTimeout(function () { t.className = ''; }, 2500);
}
function setText(id, v) { var e = document.getElementById(id); if (e) e.textContent = v; }
function setConn(kind, text) { var e = $('#conn'); e.textContent = text; e.className = 'badge ' + (kind || ''); }

/* ---------------- arranque ---------------- */
document.addEventListener('DOMContentLoaded', function () {
  console.log('PrintDeck UI arrancada');
  loadNotices();
  bindUI();
  native('config.get').then(function (c) {
    if (!c.ok) { toast(c.error || 'Error de configuración'); return; }
    cfg = c;
    console.log('config: server=' + (cfg.server || '(vacio)') + ' key=' + (cfg.hasApiKey ? 'si' : 'no'));
    fillSettings();
    applyTabs();
    applyDisplay();
    startClock();
    poll();
    schedulePoll();
    loadQuickOutputs();
    setInterval(loadQuickOutputs, 15000);
    setInterval(batteryGuard, 60000);
    if (!cfg.hasApiKey) showPage('settings');
  });
});

function schedulePoll() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(function () { if (!document.hidden) poll(); }, Math.max(2000, cfg.pollMs || 3000));
}

function poll() {
  if (wsOk && Date.now() - lastPoll < 30000) return;
  lastPoll = Date.now();
  if (inFlight) return;
  inFlight = true;
  native('state').then(function (s) {
    inFlight = false;
    if (s.ok) { snap = s; renderStatus(); renderBattery(); pushTempHistory(); drawTempChart(); checkNotifications(); if (currentPage === 'level') renderLeveling(); if (currentPage === 'control') renderControl(); }
    else setConn('err', 'Sin conexión');
    handleOffline();
  });
}

/* ---------------- estado ---------------- */
function renderStatus() {
  if (!snap) return;
  if (!snap.configured) { setConn('warn', 'Configura'); setText('st-state', 'Sin configurar'); return; }
  var st = snap.serverStatus || 0;
  if (st === 401 || st === 403) setConn('err', 'Clave');
  else if (st === 0) setConn('err', 'Sin conexión');
  else if (st === 200) setConn('ok', wsOk ? 'Online WS' : 'Online');
  else setConn('warn', 'HTTP ' + st);

  var p = snap.printer || {};
  var flags = (p.state && p.state.flags) || {};
  var job = snap.job || {};
  var pr = job.progress || {};
  setText('st-state', translateState((p.state && p.state.text) || job.state || 'Desconocido'));
  setText('st-sub', snap.printerConnected ? 'Impresora conectada' : 'Impresora no conectada');
  var f = job.job && job.job.file;
  setText('st-file', f ? (f.display || f.name) : 'Sin trabajo');

  var pct = Math.max(0, Math.min(100, num(pr.completion, 0)));
  $('#st-bar').style.width = pct + '%';
  setText('st-pct', pct.toFixed(pct < 10 ? 1 : 0) + '%');
  setText('st-left', fmtTime(pr.printTimeLeft));
  setText('st-eta', pr.printTimeLeft != null ? fmtClock(Date.now() + pr.printTimeLeft * 1000) : '--');

  renderTemp('tool0', p.temperature && p.temperature.tool0);
  renderTemp('bed', p.temperature && p.temperature.bed);
  renderTemp('chamber', p.temperature && p.temperature.chamber);

  var pause = $('#btn-pause');
  pause.textContent = flags.paused ? 'Reanudar' : 'Pausar';
  pause.disabled = !flags.printing && !flags.paused;
  $('#btn-cancel').disabled = !flags.printing && !flags.paused;
  $('#btn-connect').className = snap.printerConnected ? 'ghost hidden' : 'ghost';
}

function translateState(s) {
  var map = {
    Operational: 'Lista', Printing: 'Imprimiendo', Paused: 'Pausada', Pausing: 'Pausando',
    Resuming: 'Reanudando', Cancelling: 'Cancelando', Starting: 'Iniciando', Finishing: 'Terminando',
    Error: 'Error', Closed: 'Desconectada', Offline: 'Sin conexión', Connecting: 'Conectando'
  };
  return map[s] || s;
}

function renderTemp(id, t) {
  var el = document.getElementById('t-' + id);
  if (!el) return;
  var targetEl = document.getElementById('t-' + id + '-t');
  if (!t) { el.textContent = '--'; if (targetEl) targetEl.textContent = '--'; return; }
  el.textContent = Math.round(t.actual) + '°';
  if (targetEl) targetEl.textContent = t.target ? '→ ' + Math.round(t.target) + '°' : '';
  var box = el.parentNode;
  box.className = 'temp';
  if (t.target > 0) box.className += Math.abs(t.actual - t.target) < 3 ? ' ok' : ' warm';
  if (t.actual >= 260) box.className = 'temp hot';
}

function renderBattery() {
  var b = snap && snap.battery;
  if (!b) return;
  setText('bat-level', (b.level != null ? b.level : '--') + '%');
  var parts = [b.charging ? 'cargando' : 'descargando'];
  if (b.tempC != null) parts.push(b.tempC + ' °C');
  if (b.health) parts.push('salud: ' + b.health);
  setText('bat-detail', parts.join(' · '));
  var guard = 'Cuidado de batería: ';
  if (!b.guardEnabled) guard += 'desactivado';
  else if (!b.plugConfigured) guard += 'solo monitor (sin enchufe)';
  else guard += 'activo ' + b.stopAt + '/' + b.resumeAt + '%';
  setText('bat-guard', guard);
  var el = $('#cfg-bat-status');
  if (el) el.textContent = 'Nivel ' + b.level + '% · ' + (b.charging ? 'cargando' : 'descargando') +
    (b.tempC != null ? ' · ' + b.tempC + ' °C' : '') + (b.plugConfigured ? '' : ' · sin enchufe configurado');
}

/* ---------------- controles ---------------- */
function bindUI() {
  $('#btn-pause').onclick = function () {
    var flags = (snap && snap.printer && snap.printer.state && snap.printer.state.flags) || {};
    var action = flags.paused ? 'resume' : 'pause';
    if (action === 'pause' && !confirm('¿Pausar la impresión?')) return;
    native('post', { path: '/api/job', body: { command: 'pause', action: action } }).then(function (r) {
      toast(r.ok ? (action === 'pause' ? 'Pausado' : 'Reanudado') : 'Error: ' + (r.error || r.status));
      poll();
    });
  };
  $('#btn-cancel').onclick = function () {
    if (!confirm('¿Cancelar la impresión actual? Se perderá el trabajo.')) return;
    native('post', { path: '/api/job', body: { command: 'cancel' } }).then(function (r) {
      toast(r.ok ? 'Cancelando' : 'Error: ' + (r.error || r.status));
      poll();
    });
  };
  $('#btn-connect').onclick = function () {
    native('post', { path: '/api/connection', body: { command: 'connect' } }).then(function (r) {
      toast(r.ok ? 'Conectando impresora' : 'Error al conectar');
      poll();
    });
  };
  $('#cam-reload').onclick = function () { loadCamera(true); };
  $('#cam').onclick = function () { $('.camwrap').classList.toggle('fullscreen'); };
  $('#cfg-reload').onclick = function () { location.reload(); };
  $('#files-refresh').onclick = loadFiles;
  $('#files-upload').onclick = function () {
    native('pickAndUpload').then(function (r) { if (!r.ok) toast(r.error || 'Error'); else toast('Elige un G-code'); });
  };
  $('#remote-upload').onclick = function () {
    var url = $('#remote-url').value.trim();
    if (!url) { toast('Escribe una URL'); return; }
    toast('Descargando…');
    native('remoteUpload', { url: url }).then(function (r) {
      toast(r.ok ? 'Subido: ' + r.name : 'Error: ' + (r.error || 'desconocido'));
      if (r.ok) loadFiles();
    });
  };
  $('#cfg-save').onclick = saveSettings;
  $('#cfg-test').onclick = testConnection;
  $('#cfg-brightness').oninput = function () { native('ui', { brightness: this.value / 100 }); };
  $('#cfg-awake').onchange = function () { native('ui', { keepAwake: this.checked }); };
  $('#lvl-start').onclick = levelStart;
  $('#lvl-next').onclick = levelNext;
  $('#lvl-finish').onclick = levelFinish;
  $('#lvl-stop').onclick = levelStop;
  $('#lvl-estop').onclick = emergencyStop;
  $('#tabs').onclick = function (e) {
    var b = e.target;
    while (b && b.tagName !== 'BUTTON') b = b.parentNode;
    if (b && b.getAttribute('data-page')) showPage(b.getAttribute('data-page'));
  };
  $('#files-list').onclick = onFilesClick;
  $('#page-more').onclick = function (e) {
    var b = e.target;
    while (b && b.tagName !== 'BUTTON') b = b.parentNode;
    if (b && b.getAttribute('data-goto')) showPage(b.getAttribute('data-goto'));
  };
  $('#gcode-slider').onchange = function () { showLayer(parseInt(this.value, 10) || 0); };
  $('#gcode-prev').onclick = function () { showLayer(gcode.current - 1); };
  $('#gcode-next').onclick = function () { showLayer(gcode.current + 1); };
  $('#gcode-current').onclick = function () {
    if (snap && snap.printer && snap.printer.currentZ != null) showLayer(nearestLayer(snap.printer.currentZ));
  };
  $('#gcode-reload').onclick = function () { loadGcode(true); };
  $('#gpio-refresh').onclick = loadGpio;
  $('#qa-leds').onclick = function () {
    var o = findOutput(/led|luz|light/i);
    if (o) toggleGpio(o, String(o.State).trim() === 'ON');
  };
  $('#qa-printer').onclick = function () {
    var o = findOutput(/impresora|printer/i);
    if (o) toggleGpio(o, String(o.State).trim() === 'ON');
  };
  $('#sys-refresh').onclick = loadSystem;
  $('#sys-reload-ui').onclick = function () { location.reload(); };
  $('#notices-read-all').onclick = function () {
    notices.forEach(function (n) { n.read = true; });
    saveNotices(); renderNotices();
  };
  $('#notices-clear').onclick = function () {
    if (!confirm('¿Borrar todos los avisos?')) return;
    notices = []; saveNotices(); renderNotices();
  };
  $('#notices-test').onclick = function () {
    notifyUser('Aviso de prueba', 'Generado a las ' + new Date().toLocaleTimeString(), 'info');
    renderNotices();
  };
  bindControl();
}

function applyTabs() {
  var enabled = cfg.tabs || [];
  var nav = $('#tabs');
  nav.innerHTML = '';
  TABS.forEach(function (t) {
    if (t.id !== 'settings' && enabled.indexOf(t.id) < 0) return;
    var b = document.createElement('button');
    b.textContent = t.label;
    b.setAttribute('data-page', t.id);
    nav.appendChild(b);
  });
  updateNoticeBadge();
  showPage(nav.firstChild ? nav.firstChild.getAttribute('data-page') : 'settings');
}

function showPage(id) {
  if (!$('#page-' + id)) id = 'status';
  currentPage = id;
  if (gpioTimer && id !== 'gpio') { clearInterval(gpioTimer); gpioTimer = null; }
  $$('.page').forEach(function (p) { p.classList.toggle('active', p.id === 'page-' + id); });
  var activeTab = TAB_FOR_PAGE[id] || id;
  $$('#tabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-page') === activeTab); });
  if (id === 'control') renderControl();
  if (id === 'camera') loadCamera(false); else stopCamera();
  if (id === 'level') loadLeveling();
  if (id === 'files') loadFiles();
  if (id === 'gcode') loadGcode(false);
  if (id === 'gpio') {
    loadGpio();
    gpioTimer = setInterval(function () { if (currentPage === 'gpio') loadGpio(); }, 5000);
  }
  if (id === 'notices') renderNotices();
  if (id === 'system') loadSystem();
  if (id === 'more') updateMore();
  if (id === 'settings') fillSettings();
}

window.onAndroidBack = function () {
  if (TAB_FOR_PAGE[currentPage]) { showPage('more'); return true; }
  if (currentPage !== 'status') { showPage('status'); return true; }
  return !confirm('¿Salir de PrintDeck?');
};

function startClock() {
  function tick() {
    var d = new Date();
    setText('clock', ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2));
  }
  tick();
  setInterval(tick, 1000);
}

setInterval(function () {
  if (!snap || !snap.job || !snap.job.progress || snap.job.progress.printTimeLeft == null) return;
  var left = Math.max(0, snap.job.progress.printTimeLeft - (Date.now() - snap.ts) / 1000);
  setText('st-left', fmtTime(left));
  setText('st-eta', fmtClock(Date.now() + left * 1000));
}, 1000);

/* ---------------- cámara ---------------- */
function loadCamera(force) {
  var img = $('#cam');
  var url = cfg.cameraUrl;
  if (!url) { img.removeAttribute('src'); return; }
  if (force || !img.getAttribute('src')) {
    var sep = url.indexOf('?') >= 0 ? '&' : '?';
    img.src = url.indexOf('action=stream') >= 0 ? url : url + sep + '_=' + Date.now();
  }
}
function stopCamera() { var img = $('#cam'); if (img) img.removeAttribute('src'); }

/* ---------------- ficheros ---------------- */
function loadFiles() {
  var list = $('#files-list');
  list.textContent = 'Cargando…';
  native('files').then(function (r) {
    if (!r.ok) { list.textContent = 'Error: ' + (r.error || r.status); return; }
    var files = (r.files || []).filter(function (f) { return f.type !== 'folder'; });
    if (!files.length) { list.textContent = 'No hay ficheros.'; return; }
    var html = '';
    files.forEach(function (f) {
      var key = f.origin + '|' + f.path;
      html += '<div class="frow"><div class="fname">' + esc(f.display || f.name) +
        '<small>' + fmtSize(f.size) + ' · ' + esc(f.origin) + '</small></div>' +
        '<button data-sel="' + esc(key) + '" class="mini">Seleccionar</button>' +
        '<button data-print="' + esc(key) + '" class="mini primary">Imprimir</button>' +
        '<button data-del="' + esc(key) + '" class="mini danger">Borrar</button></div>';
    });
    list.innerHTML = html;
  });
}
function onFilesClick(e) {
  var b = e.target;
  while (b && b.tagName !== 'BUTTON') b = b.parentNode;
  if (!b) return;
  var key = b.getAttribute('data-sel') || b.getAttribute('data-print') || b.getAttribute('data-del');
  if (!key) return;
  var parts = key.split('|');
  var doDelete = b.getAttribute('data-del') !== null;
  if (doDelete) {
    if (!confirm('¿Borrar ' + parts[1] + '?')) return;
    native('fileDelete', { origin: parts[0], path: parts[1] }).then(function (r) {
      toast(r.ok ? 'Fichero borrado' : 'Error: ' + (r.error || r.status));
      loadFiles();
    });
    return;
  }
  var doPrint = b.getAttribute('data-print') !== null;
  if (doPrint && !confirm('¿Iniciar la impresión de ' + parts[1] + '?')) return;
  native('fileCommand', { origin: parts[0], path: parts[1], print: doPrint }).then(function (r) {
    toast(r.ok ? (doPrint ? 'Impresión iniciada' : 'Fichero seleccionado') : (r.status === 409 ? 'Impresora no operativa: conéctala primero' : 'Error: ' + (r.error || r.status)));
    poll();
  });
}

/* ---------------- ajustes ---------------- */
function fillSettings() {
  if (!cfg) return;
  $('#cfg-server').value = cfg.server || '';
  $('#cfg-key').value = '';
  $('#cfg-key').placeholder = cfg.hasApiKey ? '(guardada)' : 'pega la API key';
  $('#cfg-camera').value = cfg.cameraUrl || '';
  $('#cfg-poll').value = String(cfg.pollMs || 3000);
  $('#cfg-brightness').value = Math.round((cfg.brightness || 0.7) * 100);
  $('#cfg-awake').checked = cfg.keepAwake !== false;
  $('#cfg-bat-en').checked = !!cfg.batteryEnabled;
  $('#cfg-stop').value = cfg.stopAt || 90;
  $('#cfg-resume').value = cfg.resumeAt || 20;
  $('#cfg-plug-on').value = cfg.plugOn || '';
  $('#cfg-plug-off').value = cfg.plugOff || '';
  $('#cfg-version').textContent = 'PrintDeck ' + (cfg.appVersion || '1.0');
  renderTabChecks();
  renderBattery();
}
function renderTabChecks() {
  var box = $('#cfg-tabs');
  if (!box) return;
  box.innerHTML = '';
  var enabled = cfg.tabs || [];
  TABS.forEach(function (t) {
    if (t.id === 'settings') return;
    var l = document.createElement('label');
    var c = document.createElement('input');
    c.type = 'checkbox'; c.value = t.id; c.checked = enabled.indexOf(t.id) >= 0;
    l.appendChild(c);
    l.appendChild(document.createTextNode(t.label));
    box.appendChild(l);
  });
}
function saveSettings() {
  var tabs = $$('#cfg-tabs input').filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
  var payload = {
    server: $('#cfg-server').value,
    cameraUrl: $('#cfg-camera').value,
    pollMs: parseInt($('#cfg-poll').value, 10),
    tabs: tabs,
    brightness: parseInt($('#cfg-brightness').value, 10) / 100,
    keepAwake: $('#cfg-awake').checked,
    batteryEnabled: $('#cfg-bat-en').checked,
    stopAt: parseInt($('#cfg-stop').value, 10),
    resumeAt: parseInt($('#cfg-resume').value, 10),
    plugOn: $('#cfg-plug-on').value,
    plugOff: $('#cfg-plug-off').value
  };
  var key = $('#cfg-key').value;
  if (key) payload.apiKey = key;
  if (payload.resumeAt >= payload.stopAt) { toast('Reanudar debe ser menor que parar'); return; }
  native('config.save', payload).then(function (c) {
    if (!c.ok) { toast(c.error || 'Error al guardar'); return; }
    cfg = c;
    fillSettings();
    applyTabs();
    updateNoticeBadge();
    applyDisplay();
    schedulePoll();
    poll();
    toast('Guardado');
  });
}
function applyDisplay() {
  native('ui', { brightness: cfg.brightness || 0.7, keepAwake: cfg.keepAwake !== false });
}
function testConnection() {
  var p = { server: $('#cfg-server').value };
  var key = $('#cfg-key').value;
  if (key) p.apiKey = key;
  $('#cfg-result').textContent = 'Probando…';
  native('test', p).then(function (r) {
    if (r.ok) {
      $('#cfg-result').textContent = 'OK · OctoPrint ' + (r.version || '?') + ' · ' + (r.printerState || 'impresora no conectada');
      setConn('ok', 'Online');
    } else {
      $('#cfg-result').textContent = 'Error: ' + (r.error || 'desconocido');
      setConn('err', 'Error');
    }
  });
}

/* ---------------- BatteryGuard 90/20 ---------------- */
function batteryGuard() {
  var b = snap && snap.battery;
  if (!b || !cfg.batteryEnabled || !b.plugConfigured) return;
  if (!guardState) guardState = b.charging ? 'on' : 'off';
  if (Date.now() - lastGuard < 5 * 60 * 1000) return;
  if (b.level >= (b.stopAt || 90) && guardState !== 'off') {
    lastGuard = Date.now();
    native('plug', { url: cfg.plugOff }).then(function (r) {
      if (r.ok) { guardState = 'off'; localStorage.setItem('guardState', 'off'); toast('Batería ' + b.level + '%: enchufe apagado'); }
      else toast('No se pudo apagar el enchufe; sigue cargando');
    });
  } else if (b.level <= (b.resumeAt || 20) && guardState !== 'on') {
    lastGuard = Date.now();
    native('plug', { url: cfg.plugOn }).then(function (r) {
      if (r.ok) { guardState = 'on'; localStorage.setItem('guardState', 'on'); toast('Batería ' + b.level + '%: enchufe encendido'); }
      else toast('¡No se pudo encender el enchufe!');
    });
  }
}

/* ---------------- nivelación ---------------- */
var lvl = {
  active: false, phase: 'idle', points: [], index: 0, volume: null, useCustom: false,
  cfg: { offsetX: 10, offsetZ: 0.1, travelZ: 10, speedXY: 80, speedZ: 20, rounds: 2, custom: [] },
  startGcode: ['G28'], endGcode: ['G28 X0 Y0'], loaded: false
};

function loadLeveling() {
  native('profile').then(function (p) {
    var profiles = (p.body && p.body.profiles) || {};
    var first = profiles._default;
    if (!first) { for (var k in profiles) { first = profiles[k]; break; } }
    if (first && first.volume) lvl.volume = first.volume;
    renderLeveling();
  });
  native('settings').then(function (s) {
    var blw = s.bedlevelingwizard;
    if (blw) {
      lvl.cfg.offsetX = num(blw.offset_xy, 10);
      lvl.cfg.offsetZ = num(blw.offset_z, 0.1);
      lvl.cfg.travelZ = num(blw.offset_z_travel, 10);
      lvl.cfg.speedXY = num(blw.speed_xy, 80);
      lvl.cfg.speedZ = num(blw.speed_z_probe, 20);
      lvl.useCustom = !!blw.use_custom_points;
      lvl.cfg.custom = (blw.custom_points || []).map(function (x) { return [num(x.point_x, 0), num(x.point_y, 0)]; });
      if (blw.start_gcode) lvl.startGcode = String(blw.start_gcode).split('\n').filter(Boolean);
      if (blw.end_gcode) lvl.endGcode = String(blw.end_gcode).split('\n').filter(Boolean);
      $('#lvl-source').textContent = 'Origen: ajustes del plugin Bed Leveling Wizard';
    } else {
      $('#lvl-source').textContent = 'Origen: valores locales (plugin no detectado o sin permiso)';
    }
    fillLevelInputs();
    renderLeveling();
  });
  lvl.loaded = true;
}

function fillLevelInputs() {
  $('#lvl-offsetxy').value = lvl.cfg.offsetX;
  $('#lvl-offsetz').value = lvl.cfg.offsetZ;
  $('#lvl-travel').value = lvl.cfg.travelZ;
  $('#lvl-speedy').value = lvl.cfg.speedXY;
  $('#lvl-speedz').value = lvl.cfg.speedZ;
  $('#lvl-rounds').value = lvl.cfg.rounds;
}
function readLevelInputs() {
  lvl.cfg.offsetX = num($('#lvl-offsetxy').value, 10);
  lvl.cfg.offsetZ = num($('#lvl-offsetz').value, 0.1);
  lvl.cfg.travelZ = num($('#lvl-travel').value, 10);
  lvl.cfg.speedXY = num($('#lvl-speedy').value, 80);
  lvl.cfg.speedZ = num($('#lvl-speedz').value, 20);
  lvl.cfg.rounds = Math.max(1, Math.min(3, parseInt($('#lvl-rounds').value, 10) || 2));
}
function computePoints() {
  var v = lvl.volume || { width: 220, depth: 220 };
  var minx = 0, maxx = num(v.width, 220), miny = 0, maxy = num(v.depth, 220);
  if (v.custom_box) {
    minx = num(v.custom_box.x_min, 0); maxx = num(v.custom_box.x_max, maxx);
    miny = num(v.custom_box.y_min, 0); maxy = num(v.custom_box.y_max, maxy);
  }
  var o = lvl.cfg.offsetX;
  var base = [[minx + o, miny + o], [maxx - o, maxy - o], [maxx - o, miny + o], [minx + o, maxy - o]];
  if (lvl.useCustom && lvl.cfg.custom.length) return lvl.cfg.custom.slice();
  var out = [];
  for (var r = 0; r < lvl.cfg.rounds; r++) out = out.concat(base);
  return out;
}
function renderLeveling() {
  var pts = (lvl.active || lvl.phase !== 'idle') ? lvl.points : computePoints();
  var total = pts.length || 0;
  var i = Math.min(lvl.index, Math.max(0, total - 1));
  var p = pts[i] || [0, 0];
  setText('lvl-total', total ? (Math.min(lvl.index + 1, total)) + '/' + total : '--');
  setText('lvl-step', lvl.active ? (lvl.phase === 'finish' ? 'Terminar' : 'Paso ' + (lvl.index + 1) + '/' + total) : 'Inactivo');
  setText('lvl-x', Math.round(p[0]));
  setText('lvl-y', Math.round(p[1]));
  var dot = $('#lvl-dot');
  var v = lvl.volume || { width: 220, depth: 220 };
  dot.style.display = 'block';
  dot.style.left = Math.max(2, Math.min(98, p[0] / num(v.width, 220) * 100)) + '%';
  dot.style.top = Math.max(2, Math.min(98, 100 - p[1] / num(v.depth, 220) * 100)) + '%';
  setText('lvl-msg', !snap || !snap.printerConnected ? 'Impresora no conectada: conecta antes de nivelar.' :
    lvl.active ? (lvl.phase === 'finish' ? 'Ajusta el último punto y pulsa Terminar.' : 'Ajusta el tornillo del punto marcado y pulsa Siguiente.') :
    'Revisa los puntos y pulsa Iniciar. La boquilla se moverá.');
  $('#lvl-start').classList.toggle('hidden', lvl.active);
  $('#lvl-next').classList.toggle('hidden', !lvl.active || lvl.phase === 'finish');
  $('#lvl-finish').classList.toggle('hidden', !lvl.active || lvl.phase !== 'finish');
}
function sendGcode(cmds) { return native('gcode', { commands: cmds }); }
function levelStart() {
  if (!snap || !snap.printerConnected) { toast('Conecta la impresora primero'); return; }
  var flags = (snap.printer && snap.printer.state && snap.printer.state.flags) || {};
  if (flags.printing || flags.paused) { toast('Hay una impresión activa'); return; }
  readLevelInputs();
  lvl.points = computePoints();
  var summary = lvl.points.map(function (p, i) { return (i + 1) + ': ' + Math.round(p[0]) + ', ' + Math.round(p[1]); }).join('\n');
  if (!confirm('La boquilla se moverá a:\n' + summary + '\n\nZ seguro ' + lvl.cfg.travelZ + ' mm · Z sonda ' + lvl.cfg.offsetZ + ' mm\n\n¿Continuar?')) return;
  var cmds = lvl.startGcode.concat(['G90', 'G1 Z' + lvl.cfg.travelZ + ' F' + (lvl.cfg.speedZ * 60)]);
  sendGcode(cmds).then(function (r) {
    if (!r.ok) { toast('Error al iniciar: ' + (r.error || r.status)); return; }
    lvl.active = true; lvl.index = 0; lvl.phase = 'next';
    renderLeveling();
  });
}
function levelNext() {
  if (!lvl.active) return;
  readLevelInputs();
  var p = lvl.points[lvl.index];
  if (!p) return;
  sendGcode(['G90', 'G1 Z' + lvl.cfg.travelZ + ' F' + (lvl.cfg.speedZ * 60),
    'G1 X' + p[0] + ' Y' + p[1] + ' F' + (lvl.cfg.speedXY * 60),
    'G1 Z' + lvl.cfg.offsetZ + ' F' + (lvl.cfg.speedZ * 60)]).then(function (r) {
    if (!r.ok) { toast('Error: ' + (r.error || r.status)); return; }
    lvl.index++;
    if (lvl.index >= lvl.points.length) lvl.phase = 'finish';
    renderLeveling();
  });
}
function levelFinish() {
  if (!lvl.active) return;
  sendGcode(['G90', 'G1 Z' + lvl.cfg.travelZ + ' F' + (lvl.cfg.speedZ * 60)].concat(lvl.endGcode)).then(function (r) {
    lvl.active = false; lvl.phase = 'idle'; lvl.index = 0;
    renderLeveling();
    toast(r.ok ? 'Nivelación terminada' : 'Error al terminar');
  });
}
function levelStop() {
  if (!lvl.active) return;
  if (!confirm('¿Detener la nivelación y elevar la boquilla?')) return;
  lvl.active = false; lvl.phase = 'idle'; lvl.index = 0;
  sendGcode(['G90', 'G1 Z' + lvl.cfg.travelZ + ' F' + (lvl.cfg.speedZ * 60)]);
  renderLeveling();
}
function emergencyStop() {
  if (!confirm('PARADA DE EMERGENCIA: se enviará M112.\n\n¿Continuar?')) return;
  if (!confirm('Última confirmación: la impresora puede necesitar reconexión. ¿Enviar M112?')) return;
  sendGcode(['M112']);
}

/* ---------------- control manual ---------------- */
function printerBusy() {
  var f = (snap && snap.printer && snap.printer.state && snap.printer.state.flags) || {};
  return !!(f.printing || f.paused);
}
function canControl() { return !!(snap && snap.printerConnected) && !printerBusy(); }
function renderControl() {
  var f = (snap && snap.printer && snap.printer.state && snap.printer.state.flags) || {};
  setText('ctl-state', !snap || !snap.printerConnected ? 'Sin impresora' :
    f.printing ? 'Imprimiendo: bloqueado' : f.paused ? 'Pausada: bloqueado' : 'Lista');
}
function jog(axis, dir) {
  if (!canControl()) { toast('Impresora ocupada o desconectada'); return; }
  var dist = dir * jogStep;
  var feed = axis === 'z' ? 300 : 600;
  var cmd = 'G1 ' + axis.toUpperCase() + dist + ' F' + feed;
  sendGcode(['G91', cmd, 'G90']).then(function (r) {
    toast(r.ok ? axis.toUpperCase() + (dist > 0 ? '+' : '') + dist + ' mm' : 'Error: ' + (r.error || r.status));
  });
}
function conLine(text, cls) {
  var log = $('#con-log');
  if (!log) return;
  var d = document.createElement('div');
  d.className = 'cline ' + (cls || '');
  d.textContent = text;
  log.appendChild(d);
  while (log.children.length > 100) log.removeChild(log.firstChild);
  log.scrollTop = log.scrollHeight;
}
function sendConsole(cmd) {
  cmd = (cmd || '').trim();
  if (!cmd) return;
  if (cmd.indexOf('M112') === 0 && !confirm('¿Enviar parada de emergencia M112?')) return;
  conLine('> ' + cmd, 'sent');
  sendGcode([cmd]).then(function (r) {
    conLine(r.ok ? 'OK' : 'Error ' + (r.error || r.status), r.ok ? 'ok' : 'err');
  });
}
function onControlClick(e) {
  var b = e.target;
  while (b && b.tagName !== 'BUTTON') b = b.parentNode;
  if (!b) return;
  var j = b.getAttribute('data-jog');
  if (j) { var p = j.split(','); jog(p[0], p[1] === '+' ? 1 : -1); return; }
  var pre = b.getAttribute('data-preheat');
  if (pre) {
    var t = pre === 'petg' ? [240, 80] : pre === 'tpu' ? [225, 50] : [200, 60];
    sendGcode(['M104 S' + t[0], 'M140 S' + t[1]]);
    toast('Precalentando ' + pre.toUpperCase() + ' ' + t[0] + '/' + t[1]);
    return;
  }
  var fan = b.getAttribute('data-fan');
  if (fan !== null) { sendGcode([fan === '0' ? 'M107' : 'M106 S' + fan]); return; }
  var cmd = b.getAttribute('data-cmd');
  if (cmd) sendConsole(cmd);
}
function bindControl() {
  $('#page-control').onclick = onControlClick;
  $('#page-gcode').onclick = onControlClick;
  $('#jog-home').onclick = function () {
    if (!canControl()) { toast('Impresora ocupada o desconectada'); return; }
    if (confirm('¿Hacer home de X, Y y Z?')) sendGcode(['G28 X Y Z']);
  };
  $('#jog-motors').onclick = function () {
    if (!canControl()) { toast('Impresora ocupada o desconectada'); return; }
    if (confirm('¿Desactivar motores? La impresora dejará de mantener posición.')) sendGcode(['M84']);
  };
  $('#ctl-off').onclick = function () { sendGcode(['M104 S0', 'M140 S0']); };
  $('#ctl-apply').onclick = function () {
    var t = parseInt($('#ctl-tool').value, 10) || 0;
    var b = parseInt($('#ctl-bed').value, 10) || 0;
    if (!confirm('¿Aplicar boquilla ' + t + ' °C y cama ' + b + ' °C?')) return;
    sendGcode(['M104 S' + t, 'M140 S' + b]);
    toast('Temperaturas aplicadas');
  };
  $('#jog-step').onclick = function (e) {
    var b = e.target;
    while (b && b.tagName !== 'BUTTON') b = b.parentNode;
    if (!b) return;
    jogStep = parseInt(b.getAttribute('data-step'), 10) || 10;
    $$('#jog-step button').forEach(function (x) { x.classList.toggle('active', x === b); });
  };
  $('#ext-in').onclick = function () {
    if (!canControl()) { toast('Impresora ocupada o desconectada'); return; }
    native('post', { path: '/api/printer/tool', body: { command: 'extrude', amount: 10, speed: 300 } }).then(function (r) { if (!r.ok) toast('Error: ' + (r.error || r.status)); });
  };
  $('#ext-out').onclick = function () {
    if (!canControl()) { toast('Impresora ocupada o desconectada'); return; }
    native('post', { path: '/api/printer/tool', body: { command: 'extrude', amount: -10, speed: 300 } }).then(function (r) { if (!r.ok) toast('Error: ' + (r.error || r.status)); });
  };
  $('#con-send').onclick = function () { sendConsole($('#con-input').value); $('#con-input').value = ''; };
  $('#con-input').onkeydown = function (e) { if (e.keyCode === 13) { sendConsole(this.value); this.value = ''; } };
  $('#con-clear').onclick = function () { $('#con-log').innerHTML = ''; };
}

/* ---------------- gráfica térmica ---------------- */
var hist = [];
function pushTempHistory() {
  if (!snap || !snap.printer || !snap.printer.temperature) return;
  var t = snap.printer.temperature;
  hist.push({
    tool: num(t.tool0 && t.tool0.actual, 0), toolT: num(t.tool0 && t.tool0.target, 0),
    bed: num(t.bed && t.bed.actual, 0), bedT: num(t.bed && t.bed.target, 0)
  });
  if (hist.length > 120) hist.shift();
}
function drawTempChart() {
  var c = $('#tempchart');
  if (!c) return;
  var w = c.clientWidth || 320, h = 120;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  var ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = '#21262d'; ctx.fillStyle = '#8b949e'; ctx.font = '10px sans-serif';
  var max = 120;
  hist.forEach(function (p) { max = Math.max(max, p.toolT + 10, p.tool + 10); });
  for (var g = 0; g <= 4; g++) {
    var y = h - (h - 10) * g / 4 - 5;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    ctx.fillText(Math.round(max * g / 4) + '°', 2, y - 2);
  }
  function line(key, color) {
    ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = 2;
    hist.forEach(function (p, i) {
      var x = hist.length > 1 ? i * (w / (hist.length - 1)) : 0;
      var y = h - 5 - (h - 10) * Math.min(1, p[key] / max);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  line('tool', '#f85149'); line('bed', '#58a6ff');
  line('toolT', '#7d2027'); line('bedT', '#1f4d7a');
}

/* ---------------- avisos y offline ---------------- */
var lastNotifState = '';
function checkNotifications() {
  if (!snap || !snap.printer) return;
  var st = (snap.printer.state && snap.printer.state.text) || '';
  var f = (snap.printer.state && snap.printer.state.flags) || {};
  var key = st + (f.error ? '!' : '');
  if (lastNotifState && key !== lastNotifState) {
    if ((lastNotifState === 'Printing' || lastNotifState === 'Paused') && st === 'Operational') {
      notifyUser('Impresión terminada', 'La impresora ha terminado el trabajo.', 'ok');
      native('ui', { vibrate: 200 });
    }
    if (f.error) {
      notifyUser('Error de impresora', st, 'err');
      native('ui', { vibrate: 200 });
    }
  }
  lastNotifState = key;
}
var offlineSince = 0, dimmed = false;
function handleOffline() {
  var online = snap && snap.serverStatus === 200;
  if (online) {
    offlineSince = 0;
    if (dimmed) { native('ui', { brightness: cfg.brightness || 0.7 }); dimmed = false; }
    return;
  }
  if (!offlineSince) offlineSince = Date.now();
  if (!dimmed && Date.now() - offlineSince > 120000) {
    native('ui', { brightness: 0.08 });
    dimmed = true;
    notifyUser('PrintDeck', 'OctoPrint no responde. Pantalla atenuada.', 'warn');
  }
}
document.addEventListener('click', function () {
  if (!dimmed) return;
  native('ui', { brightness: cfg.brightness || 0.7 });
});
setInterval(function () { if (dimmed) native('ui', { brightness: 0.08 }); }, 30000);

/* ---------------- push SockJS ---------------- */
window.onOctoPush = function (raw) {
  var p;
  try { p = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return; }
  if (p.event) {
    var et = p.event.type || '';
    conLine('[evento] ' + et, 'recv');
    if (et === 'PrintDone') notifyUser('Impresión terminada', 'Trabajo completado', 'ok');
    else if (et === 'PrintFailed') notifyUser('Impresión fallida', 'Revisa la impresora', 'err');
    else if (et === 'Error') notifyUser('Error de OctoPrint', 'Revisa la impresora', 'err');
    return;
  }
  if (!snap) snap = { ok: true, ts: Date.now(), printer: {}, job: {} };
  snap.ts = Date.now();
  snap.serverStatus = 200;
  snap.printer = snap.printer || {};
  snap.job = snap.job || {};
  if (p.state) snap.printer.state = p.state;
  if (p.job) snap.job.job = p.job;
  if (p.progress) snap.job.progress = p.progress;
  if (p.state && p.state.text) snap.job.state = p.state.text;
  if (p.temps && p.temps.length) {
    var t = p.temps[p.temps.length - 1];
    snap.printer.temperature = snap.printer.temperature || {};
    if (t.tool0) snap.printer.temperature.tool0 = t.tool0;
    if (t.bed) snap.printer.temperature.bed = t.bed;
    if (t.chamber) snap.printer.temperature.chamber = t.chamber;
  }
  renderStatus();
  pushTempHistory();
  drawTempChart();
  checkNotifications();
  if (currentPage === 'control') renderControl();
};
var logQueue = [], logTimer = null;
window.onOctoLog = function (lines) {
  if (currentPage !== 'gcode') return;
  String(lines).split('\n').forEach(function (l) { if (l) logQueue.push(l); });
  if (logQueue.length > 100) logQueue.splice(0, logQueue.length - 100);
  if (logTimer) return;
  logTimer = setTimeout(function () {
    logTimer = null;
    logQueue.forEach(function (l) { conLine(l, 'recv'); });
    logQueue = [];
  }, 500);
};
window.onOctoStatus = function (ok, detail) {
  wsOk = !!ok;
  conLine('[SockJS] ' + (detail || (ok ? 'conectado' : 'desconectado')), ok ? 'ok' : 'err');
};

/* ---------------- avisos ---------------- */
var notices = [];
function loadNotices() {
  try { notices = JSON.parse(localStorage.getItem('printdeck.notices') || '[]'); } catch (e) { notices = []; }
  if (!(notices instanceof Array)) notices = [];
}
function saveNotices() {
  notices = notices.slice(0, 100);
  localStorage.setItem('printdeck.notices', JSON.stringify(notices));
  updateNoticeBadge();
}
function addNotice(title, text, sev) {
  notices.unshift({ id: String(Date.now()) + Math.random(), ts: Date.now(), title: title, text: text || '', sev: sev || 'info', read: false });
  saveNotices();
  if (currentPage === 'notices') renderNotices();
}
function notifyUser(title, text, sev) {
  addNotice(title, text, sev);
  native('notify', { title: title, text: text });
}
function updateNoticeBadge() {
  var n = 0;
  notices.forEach(function (x) { if (!x.read) n++; });
  var el = $('#notice-count');
  if (el) el.textContent = n ? String(n) : '';
  var tab = null;
  $$('#tabs button').forEach(function (b) { if (b.getAttribute('data-page') === 'more') tab = b; });
  if (tab) tab.textContent = 'Más' + (n ? ' •' : '');
}
function renderNotices() {
  var list = $('#notices-list');
  if (!list) return;
  setText('notices-unread', String(notices.filter(function (x) { return !x.read; }).length));
  list.innerHTML = '';
  if (!notices.length) { list.textContent = 'Sin avisos.'; return; }
  notices.forEach(function (n) {
    var row = document.createElement('div');
    row.className = 'notice' + (n.read ? ' read' : '');
    var d = document.createElement('div');
    d.className = 'fname';
    d.textContent = n.title;
    var s = document.createElement('small');
    s.textContent = new Date(n.ts).toLocaleString() + (n.text ? ' · ' + n.text : '');
    d.appendChild(s);
    var del = document.createElement('button');
    del.className = 'mini danger';
    del.textContent = 'Borrar';
    del.onclick = function (ev) {
      ev.stopPropagation();
      notices = notices.filter(function (x) { return x.id !== n.id; });
      saveNotices(); renderNotices();
    };
    row.onclick = function () { n.read = true; saveNotices(); renderNotices(); };
    row.appendChild(d); row.appendChild(del);
    list.appendChild(row);
  });
}

/* ---------------- GPIO Enclosure ---------------- */
var gpioTimer = null;
function loadGpio() {
  var list = $('#gpio-list');
  if (!list) return;
  native('enclosureOutputs').then(function (r) {
    if (!r.ok) { list.textContent = 'Error: ' + (r.error || r.status); return; }
    var outs = r.outputs || [];
    if (!outs.length) { list.textContent = 'No hay salidas configuradas en Enclosure.'; return; }
    list.innerHTML = '';
    outs.forEach(function (o) {
      var on = String(o.State || '').trim() === 'ON';
      var row = document.createElement('div');
      row.className = 'gpio-row';
      var d = document.createElement('div');
      d.className = 'fname';
      d.textContent = o.label;
      var s = document.createElement('small');
      s.textContent = 'GPIO ' + o.GPIO_Pin + ' · ' + (on ? 'ON' : 'OFF');
      d.appendChild(s);
      var b = document.createElement('button');
      b.className = 'mini ' + (on ? 'primary' : '');
      b.textContent = on ? 'Apagar' : 'Encender';
      b.onclick = function () { toggleGpio(o, on); };
      row.appendChild(d); row.appendChild(b);
      list.appendChild(row);
    });
  });
}
function toggleGpio(o, on) {
  if (!on && /impresora/i.test(o.label || '') && printerBusy()) {
    toast('No apagues la impresora mientras imprime');
    return;
  }
  if (!confirm((on ? '¿Apagar ' : '¿Encender ') + o.label + ' (GPIO ' + o.GPIO_Pin + ')?')) return;
  native('enclosureSet', { indexId: o.index_id, status: !on }).then(function (r) {
    toast(r.ok ? 'Hecho' : 'Error: ' + (r.error || r.status));
    setTimeout(function () { loadGpio(); loadQuickOutputs(); }, 800);
  });
}

/* ---------------- sistema ---------------- */
function loadSystem() {
  var list = $('#sys-list');
  if (!list) return;
  native('systemCommands').then(function (r) {
    if (!r.ok) { list.textContent = 'Error: ' + (r.error || r.status); return; }
    list.innerHTML = '';
    var items = [];
    (r.core || []).forEach(function (c) { c.source = 'core'; items.push(c); });
    (r.custom || []).forEach(function (c) { c.source = 'custom'; items.push(c); });
    if (!items.length) { list.textContent = 'No hay comandos disponibles.'; return; }
    items.forEach(function (c) {
      var row = document.createElement('div');
      row.className = 'frow';
      var d = document.createElement('div');
      d.className = 'fname';
      d.textContent = c.name || c.action;
      var s = document.createElement('small');
      s.textContent = c.source + ' · ' + c.action;
      d.appendChild(s);
      var b = document.createElement('button');
      b.className = 'mini danger';
      b.textContent = 'Ejecutar';
      b.onclick = function () { runSystem(c); };
      row.appendChild(d); row.appendChild(b);
      list.appendChild(row);
    });
  });
}
function runSystem(c) {
  if (!confirm(c.confirm || ('¿Ejecutar ' + (c.name || c.action) + '?'))) return;
  if (/shutdown|reboot|restart/i.test(c.action) && !confirm('Se puede cortar la conexión con OctoPrint. ¿Continuar?')) return;
  native('systemCommand', { source: c.source, action: c.action }).then(function (r) {
    toast(r.ok ? 'Comando enviado' : 'Error: ' + (r.error || r.status));
  });
}

/* ---------------- visor de capas ---------------- */
var gcode = { loaded: false, zs: [], layers: 0, current: 0 };
function loadGcode(force) {
  if (gcode.loaded && !force) { renderGcode(); return; }
  setText('gcode-status', 'Analizando…');
  var info = $('#gcode-info');
  if (info) info.textContent = 'Descargando y analizando el G-code del trabajo actual…';
  native('gcodePrepare').then(function (r) {
    if (!r.ok) { setText('gcode-status', 'Error'); if (info) info.textContent = r.error || 'No se pudo analizar'; return; }
    gcode.loaded = true;
    gcode.zs = r.zs || [];
    gcode.layers = r.layers || 0;
    $('#gcode-slider').max = Math.max(0, gcode.layers - 1);
    setText('gcode-status', gcode.layers + ' capas');
    if (info) info.textContent = (r.file || '') + ' · ' + gcode.layers + ' capas';
    var idx = 0;
    if (snap && snap.printer && snap.printer.currentZ != null) idx = nearestLayer(snap.printer.currentZ);
    gcode.current = idx;
    $('#gcode-slider').value = idx;
    showLayer(idx);
  });
}
function renderGcode() { if (gcode.loaded) showLayer(gcode.current); }
function nearestLayer(z) {
  var best = 0, dist = 1e9;
  gcode.zs.forEach(function (v, i) { var d = Math.abs(v - z); if (d < dist) { dist = d; best = i; } });
  return best;
}
function showLayer(i) {
  if (!gcode.layers) return;
  i = Math.max(0, Math.min(gcode.layers - 1, i));
  gcode.current = i;
  $('#gcode-slider').value = i;
  native('gcodeLayer', { index: i }).then(function (r) {
    if (!r.ok) return;
    drawLayer(r.segments || []);
    setText('gcode-info', 'Capa ' + (i + 1) + '/' + gcode.layers + ' · Z ' + Number(r.z).toFixed(2) + ' mm');
  });
}
function drawLayer(flat) {
  var c = $('#gcode-canvas');
  if (!c) return;
  var w = c.clientWidth || 320, h = 220;
  c.width = w; c.height = h;
  var ctx = c.getContext('2d');
  ctx.fillStyle = '#0d1117'; ctx.fillRect(0, 0, w, h);
  if (!flat.length) return;
  var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (var i = 0; i < flat.length; i += 2) {
    var x = flat[i], y = flat[i + 1];
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  }
  var pad = 10, sw = (maxx - minx) || 1, sh = (maxy - miny) || 1;
  var sc = Math.min((w - 2 * pad) / sw, (h - 2 * pad) / sh);
  ctx.strokeStyle = '#58a6ff'; ctx.lineWidth = 1; ctx.beginPath();
  for (var j = 0; j < flat.length; j += 4) {
    ctx.moveTo(pad + (flat[j] - minx) * sc, h - pad - (flat[j + 1] - miny) * sc);
    ctx.lineTo(pad + (flat[j + 2] - minx) * sc, h - pad - (flat[j + 3] - miny) * sc);
  }
  ctx.stroke();
}
function updateMore() {
  setText('more-version', (snap && snap.server) || '--');
  setText('more-app', cfg.appVersion || '--');
}

window.onUploadResult = function (ok, msg) {
  toast(msg || (ok ? 'Subido' : 'Error'));
  if (ok) loadFiles();
};

/* ---------------- accesos rapidos GPIO ---------------- */
var quickOutputs = [];
function loadQuickOutputs() {
  native('enclosureOutputs').then(function (r) {
    quickOutputs = r.ok ? (r.outputs || []) : [];
    renderQuickOutputs();
  });
}
function findOutput(re) {
  for (var i = 0; i < quickOutputs.length; i++) if (re.test(quickOutputs[i].label || '')) return quickOutputs[i];
  return null;
}
function renderQuickOutputs() {
  var leds = findOutput(/led|luz|light/i), prn = findOutput(/impresora|printer/i);
  var bl = $('#qa-leds'), bp = $('#qa-printer');
  if (bl) { bl.textContent = leds ? 'Luces ' + (String(leds.State).trim() === 'ON' ? 'ON' : 'OFF') : 'Luces --'; bl.disabled = !leds; }
  if (bp) { bp.textContent = prn ? 'Impresora ' + (String(prn.State).trim() === 'ON' ? 'ON' : 'OFF') : 'Impresora --'; bp.disabled = !prn; }
}

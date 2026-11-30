/* Scenario designer. A scenario is details, a map (made with the map maker in js/maps.js), deployment zones and
   markers drawn on top of the map, forces (with armies from the army builder), and rules text. It is kept in this
   browser, exported and imported as a .hts-scenario.json file, previewed with the fan made scenario layout
   (js/fanscn.js), and sent in by email. tools/add_fan_scenario.py adds a sent-in file to the fan made scenarios.
   Load order: this file sets window.HTS_MAPS_CFG before js/maps.js runs, and starts on DOMContentLoaded. */
(function () {
  'use strict';
  var LSK = 'hts.design.v1', BUILDER_LSK = 'hts.hon.bro.v1', MAPS_LSK = 'hts.maps.v1';
  var EMAIL = 'skirmishgames.app@gmail.com';
  var FORMAT = 'hts-scenario';
  var COLORS = { blue: '#2f6fd1', red: '#c8322b', green: '#2e8b3e', yellow: '#e2b714', purple: '#7d4cc2' };
  var CNAME = { blue: 'Blue', red: 'Red', green: 'Green', yellow: 'Yellow', purple: 'Purple' };
  var MARKS = { obj: 'Objective', entry: 'Entry point', note: 'Note' };
  var NATIONS = [['us', 'United States'], ['ge', 'Germany'], ['uk', 'Commonwealth'], ['fr', 'French (FFI)'], ['ru', 'Soviet Union (Stalingrad)']];
  var PRODUCTS = ['CB', 'BO', 'ECG', 'BP3', 'HoS-CB', 'HoS-BP', 'HoS-KS', 'HoS-HP', 'KS-9', 'SOLO', 'WS#0', 'P500'];
  var TEXTS = ['bg', 'setup', 'deploy', 'rules', 'win', 'notes'];
  var STEPS = ['details', 'map', 'forces', 'rules', 'preview', 'submit'];

  var S = { d: null, saved: [], step: 'details', layer: 'terrain', fitted: false, downloaded: false, quiet: false, theme: 'light' };
  var MU = null; /* window.HTS_MAPS_UI, set once maps.js has run */

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function slug(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function r2(v) { return Math.round(v * 100) / 100; }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function toast(t) {
    var el = $('toast'); el.textContent = t; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 2400);
  }
  function b64(j) { return btoa(unescape(encodeURIComponent(JSON.stringify(j)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return JSON.parse(decodeURIComponent(escape(atob(s)))); }

  /* ---------- the scenario ---------- */
  function side(name, nation) { return { side: name, nation: nation, pts: '', text: '', army: null }; }
  function blank() {
    return { format: FORMAT, v: 1, title: '', by: '', type: 'Small armies', ed: 'V2', turns: '', when: '', summary: '', products: [], req: '',
      bg: '', setup: '', deploy: '', rules: '', win: '', notes: '',
      forces: [side('American', 'us'), side('German', 'ge')],
      map: { name: '', cols: 14, rows: 14, items: [] }, marks: [], created: today(), updated: today() };
  }
  function str(v, n) { return String(v == null ? '' : v).slice(0, n || 4000); }
  function cleanArmy(a) {
    if (!a || !Array.isArray(a.tiles) || !a.tiles.length) return null;
    var ok = NATIONS.some(function (n) { return n[0] === a.side; });
    return ok ? { side: a.side, limit: +a.limit || 0, pts: +a.pts || 0, name: str(a.name, 80), tiles: a.tiles.slice(0, 40) } : null;
  }
  function cleanMark(m) {
    if (!m || (m.t !== 'zone' && !MARKS[m.t])) return null;
    var o = { t: m.t, c: COLORS[m.c] ? m.c : 'blue', x: r2(+m.x || 0), y: r2(+m.y || 0), label: str(m.label, 40) };
    if (m.t === 'zone') { o.w = Math.max(0.5, r2(+m.w || 2)); o.h = Math.max(0.5, r2(+m.h || 2)); }
    return o;
  }
  /* turns any object into a valid scenario; unknown fields are dropped */
  function clean(j) {
    var d = blank();
    if (!j || typeof j !== 'object') return d;
    ['title', 'by', 'turns', 'when', 'req'].forEach(function (k) { d[k] = str(j[k], k === 'req' ? 200 : 80); });
    d.summary = str(j.summary, 600);
    if (['Small armies', 'Large armies', 'Very large armies', 'Skirmish', 'Campaign scenario', 'Tournament'].indexOf(j.type) >= 0) d.type = j.type;
    if (['V2', 'V1', 'HoS'].indexOf(j.ed) >= 0) d.ed = j.ed;
    TEXTS.forEach(function (k) { d[k] = str(j[k], 8000); });
    d.products = (Array.isArray(j.products) ? j.products : []).filter(function (c) { return PRODUCTS.indexOf(c) >= 0; });
    if (Array.isArray(j.forces) && j.forces.length) {
      d.forces = j.forces.slice(0, 4).map(function (f) {
        var nat = NATIONS.some(function (n) { return n[0] === (f && f.nation); }) ? f.nation : 'us';
        return { side: str(f && f.side, 60), nation: nat, pts: str(f && f.pts, 40), text: str(f && f.text, 4000), army: cleanArmy(f && f.army) };
      });
    }
    if (j.map && typeof j.map === 'object') d.map = { name: '', cols: +j.map.cols || 14, rows: +j.map.rows || 14, items: Array.isArray(j.map.items) ? j.map.items.slice(0, 400) : [] };
    d.marks = (Array.isArray(j.marks) ? j.marks : []).slice(0, 60).map(cleanMark).filter(Boolean);
    if (/^\d{4}-\d{2}-\d{2}$/.test(j.created || '')) d.created = j.created;
    if (/^\d{4}-\d{2}-\d{2}$/.test(j.submitted || '')) d.submitted = j.submitted;
    d.updated = /^\d{4}-\d{2}-\d{2}$/.test(j.updated || '') ? j.updated : today();
    return d;
  }

  /* ---------- storage ---------- */
  function persist() {
    S.d.updated = today();
    var ok = lsSet(LSK, { work: S.d, saved: S.saved, step: S.step });
    $('dStatus').textContent = ok ? 'Saved on this device as you work.' : 'This browser is not saving. Export the file to keep your work.';
  }
  var pt;
  function later() { clearTimeout(pt); pt = setTimeout(persist, 300); }

  /* ---------- light text format to blocks ---------- */
  function blocks(text) {
    var out = [], list = null;
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (line) {
      var l = line.trim(), m;
      if (!l) { list = null; return; }
      if ((m = /^[-*]\s+(.*)$/.exec(l))) { if (!list || list.k !== 'ul') { list = { k: 'ul', items: [] }; out.push(list); } list.items.push(m[1]); return; }
      if ((m = /^\d+[.)]\s+(.*)$/.exec(l))) { if (!list || list.k !== 'ol') { list = { k: 'ol', items: [] }; out.push(list); } list.items.push(m[1]); return; }
      list = null;
      if ((m = /^#{1,4}\s+(.*)$/.exec(l))) { out.push({ k: 'h3', t: m[1] }); return; }
      var last = out[out.length - 1];
      if (last && last.k === 'p' && last.open) last.t += ' ' + l; else out.push({ k: 'p', t: l, open: true });
    });
    out.forEach(function (b) { delete b.open; });
    /* a blank line closes a paragraph */
    return out;
  }
  function paraBlocks(text) {
    /* paragraphs are split on blank lines, so mark them while reading */
    var chunks = String(text || '').replace(/\r/g, '').split(/\n\s*\n/), out = [];
    chunks.forEach(function (c) { blocks(c).forEach(function (b) { out.push(b); }); });
    return out;
  }

  /* ---------- derived facts ---------- */
  function mapTiles() {
    var P = MU ? MU.pieces : {}, seen = [], d = S.d;
    d.map.items.forEach(function (it) {
      var p = P[it.k]; if (!p) return;
      var t = p['m' + (it.s === 'b' ? 'b' : 'a')] || p.name + (p.b ? ' (side ' + (it.s === 'b' ? 'B' : 'A') + ')' : '');
      if (seen.indexOf(t) < 0) seen.push(t);
    });
    return seen;
  }
  function mapProducts() {
    var P = MU ? MU.pieces : {}, out = [];
    S.d.map.items.forEach(function (it) { var p = P[it.k]; if (!p) return; var c = MU.prodOf(p); if (c && out.indexOf(c) < 0) out.push(c); });
    return out;
  }
  function allProducts() {
    var out = S.d.products.slice();
    mapProducts().forEach(function (c) { if (out.indexOf(c) < 0) out.push(c); });
    return PRODUCTS.filter(function (c) { return out.indexOf(c) >= 0; });
  }
  function sidesText() {
    var n = S.d.forces.map(function (f) { return f.side.trim(); }).filter(Boolean);
    if (n.length < 2) return n.join('');
    if (n.length === 2) return n[0] + ' against ' + n[1];
    return n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
  }
  function ptsText() {
    var f = S.d.forces.filter(function (x) { return x.pts.trim(); });
    if (!f.length) return '';
    var same = f.length === S.d.forces.length && f.every(function (x) { return x.pts.trim() === f[0].pts.trim(); });
    if (same && f.length > 1) return f[0].pts.trim() + (/^\d+$/.test(f[0].pts.trim()) ? ' points' : '') + ' each';
    return f.map(function (x) { return (x.side || 'Side') + ' ' + x.pts.trim() + (/^\d+$/.test(x.pts.trim()) ? ' points' : ''); }).join(', ');
  }
  function turnsText() { var t = S.d.turns.trim(); return !t ? '' : /^\d+$/.test(t) ? t + ' turns' : t; }
  function prodName(c) { return window.HTS_OWN ? window.HTS_OWN.name(c) : c; }
  var EDN = { V2: 'Big Red One (V2) rules', V1: 'First edition (V1) rules', HoS: 'Heroes of Stalingrad rules' };

  /* the scenario as a fan made library document, for the preview (tools/add_fan_scenario.py builds the same) */
  function toDoc(mapSrc, mapW, mapH) {
    var d = S.d, scn = { by: d.by.trim(), sides: sidesText(), pts: ptsText(), turns: turnsText(), tiles: mapTiles() };
    if (d.submitted) scn.submitted = d.submitted;
    var req = [];
    if (d.req.trim()) req.push(d.req.trim());
    if (d.ed !== 'V2') req.unshift(EDN[d.ed]);
    if (req.length) scn.req = req;
    var bg = paraBlocks(d.bg);
    if (d.when.trim()) bg.unshift({ k: 'p', t: '**' + d.when.trim() + '**' });
    scn.bg = bg;
    scn.maps = mapSrc ? [{ src: mapSrc, w: mapW, h: mapH, cap: mapCaption() }] : [];
    scn.setup = paraBlocks(d.setup);
    scn.forces = d.forces.filter(function (f) { return f.side.trim() || f.text.trim() || f.army; }).map(function (f) {
      var o = { side: f.side.trim() || 'Side', pts: f.pts.trim() ? f.pts.trim() + (/^\d+$/.test(f.pts.trim()) ? ' points' : '') : '', b: paraBlocks(f.text) };
      if (f.army) o.army = { side: f.army.side, limit: f.army.limit, pts: f.army.pts, tiles: f.army.tiles };
      return o;
    });
    scn.deploy = paraBlocks(d.deploy);
    scn.rules = paraBlocks(d.rules);
    scn.win = paraBlocks(d.win);
    scn.notes = paraBlocks(d.notes);
    if (d.map.items.length && MU) scn.mapCode = MU.encode();
    return { id: 'preview', title: d.title.trim() || 'Untitled scenario', group: 'fanmade', ed: 'Community', kind: d.type, summary: d.summary.trim(), n: 0, sizes: [], text: [], scn: scn };
  }
  function mapCaption() {
    var z = S.d.marks.filter(function (m) { return m.label; }).map(function (m) { return (m.t === 'zone' ? CNAME[m.c] + ' zone' : MARKS[m.t]) + ': ' + m.label; });
    return 'The battlefield' + (z.length ? '. ' + z.join('. ') + '.' : '.');
  }

  /* ---------- map overlay: zones and markers ---------- */
  function markHtml(m, i, px) {
    var col = COLORS[m.c];
    if (m.t === 'zone') {
      return '<div class="dz" data-mi="' + i + '" style="left:' + px(m.x) + 'px;top:' + px(m.y) + 'px;width:' + px(m.w) + 'px;height:' + px(m.h) + 'px;--mc:' + col + '" title="' + esc(m.label || CNAME[m.c] + ' zone') + '">' +
        (m.label ? '<span class="dzl">' + esc(m.label) + '</span>' : '') + '<span class="dzh" data-mh="' + i + '" aria-hidden="true"></span></div>';
    }
    var sz = px(1);
    return '<div class="dob dob-' + m.t + '" data-mi="' + i + '" style="left:' + (px(m.x) - sz / 2) + 'px;top:' + (px(m.y) - sz / 2) + 'px;width:' + sz + 'px;height:' + sz + 'px;--mc:' + col + '" title="' + esc(MARKS[m.t] + (m.label ? ': ' + m.label : '')) + '">' +
      '<span>' + esc(markSym(m, i)) + '</span>' + (m.label ? '<em>' + esc(m.label) + '</em>' : '') + '</div>';
  }
  function markSym(m, i) {
    if (m.t === 'entry') return '→';
    var n = 0;
    for (var k = 0; k <= i; k++) if (S.d.marks[k].t === m.t) n++;
    return m.t === 'obj' ? String.fromCharCode(64 + Math.min(n, 26)) : String(n);
  }
  /* move one marker on screen without rebuilding the layer (keeps the drag smooth) */
  function posMark(i) {
    var el = $('plane').querySelector('.dmk [data-mi="' + i + '"]'), m = S.d.marks[i], px = lastPx;
    if (!el || !px) return;
    if (m.t === 'zone') { el.style.left = px(m.x) + 'px'; el.style.top = px(m.y) + 'px'; el.style.width = px(m.w) + 'px'; el.style.height = px(m.h) + 'px'; }
    else { var sz = px(1); el.style.left = (px(m.x) - sz / 2) + 'px'; el.style.top = (px(m.y) - sz / 2) + 'px'; }
  }
  var lastPx = null;
  function drawMarks(plane, px) {
    lastPx = px || lastPx; plane = plane || $('plane');
    if (!lastPx || !plane) return;
    var old = plane.querySelector('.dmk'); if (old) old.remove();
    var box = document.createElement('div'); box.className = 'dmk' + (S.layer === 'marks' ? ' on' : '');
    box.innerHTML = S.d.marks.map(function (m, i) { return markHtml(m, i, lastPx); }).join('');
    plane.appendChild(box);
  }
  function drawOver(c, sq) {
    S.d.marks.forEach(function (m, i) {
      var col = COLORS[m.c];
      c.save();
      if (m.t === 'zone') {
        c.globalAlpha = 0.28; c.fillStyle = col; c.fillRect(m.x * sq, m.y * sq, m.w * sq, m.h * sq);
        c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = Math.max(3, sq * 0.06); c.setLineDash([sq * 0.25, sq * 0.15]);
        c.strokeRect(m.x * sq, m.y * sq, m.w * sq, m.h * sq);
        if (m.label) label(c, m.label, m.x * sq + sq * 0.15, m.y * sq + sq * 0.15, sq, col);
      } else {
        var r = sq * 0.42;
        c.beginPath(); c.arc(m.x * sq, m.y * sq, r, 0, Math.PI * 2); c.fillStyle = col; c.fill();
        c.lineWidth = Math.max(2, sq * 0.05); c.strokeStyle = '#fff'; c.stroke();
        c.fillStyle = m.c === 'yellow' ? '#222' : '#fff'; c.font = 'bold ' + Math.round(sq * 0.45) + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(markSym(m, i), m.x * sq, m.y * sq + 1);
        if (m.label) { c.textAlign = 'left'; label(c, m.label, m.x * sq - r, m.y * sq + r + sq * 0.08, sq, col); }
      }
      c.restore();
    });
  }
  function label(c, t, x, y, sq, col) {
    var fs = Math.max(12, Math.round(sq * 0.3));
    c.setLineDash([]); c.font = 'bold ' + fs + 'px sans-serif'; c.textBaseline = 'top'; c.textAlign = 'left';
    var w = c.measureText(t).width + fs * 0.6;
    c.globalAlpha = 0.9; c.fillStyle = '#111'; c.fillRect(x, y, w, fs * 1.45);
    c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillText(t, x + fs * 0.3, y + fs * 0.22);
    c.fillStyle = col; c.fillRect(x, y, fs * 0.15, fs * 1.45);
  }
  function addMark(t, c) {
    var st = $('stage'), z = MU.cell * MU.state.zoom, d = S.d;
    var cx = Math.max(0.5, Math.min(d.map.cols - 0.5, (st.scrollLeft + st.clientWidth / 2) / z));
    var cy = Math.max(0.5, Math.min(d.map.rows - 0.5, (st.scrollTop + st.clientHeight / 2) / z));
    var m = t === 'zone' ? { t: 'zone', c: c, w: Math.min(7, d.map.cols), h: 2, label: '' } : { t: t, c: t === 'obj' ? 'yellow' : t === 'entry' ? 'green' : 'purple', label: '' };
    if (t === 'zone') { m.x = Math.max(0, Math.round(cx - m.w / 2)); m.y = Math.max(0, Math.round(cy - 1)); fitMark(m); }
    else { m.x = Math.round(cx * 2) / 2; m.y = Math.round(cy * 2) / 2; }
    d.marks.push(m); setLayer('marks'); drawMarks(); renderMarkList(); later();
    var inp = document.querySelector('#dMarks [data-ml="' + (d.marks.length - 1) + '"]'); if (inp) inp.focus();
  }
  function fitMark(m) {
    var d = S.d;
    if (m.t === 'zone') {
      m.w = Math.max(0.5, Math.min(m.w, d.map.cols)); m.h = Math.max(0.5, Math.min(m.h, d.map.rows));
      m.x = Math.max(0, Math.min(m.x, d.map.cols - m.w)); m.y = Math.max(0, Math.min(m.y, d.map.rows - m.h));
    } else { m.x = Math.max(0, Math.min(m.x, d.map.cols)); m.y = Math.max(0, Math.min(m.y, d.map.rows)); }
    m.x = r2(m.x); m.y = r2(m.y); if (m.w) { m.w = r2(m.w); m.h = r2(m.h); }
  }
  function renderMarkList() {
    var d = S.d;
    $('dMarks').innerHTML = d.marks.length ? d.marks.map(function (m, i) {
      var sel = '<select data-mc="' + i + '" aria-label="Colour">' + Object.keys(COLORS).map(function (c) { return '<option value="' + c + '"' + (m.c === c ? ' selected' : '') + '>' + CNAME[c] + '</option>'; }).join('') + '</select>';
      return '<div class="dmrow"><span class="dsw" style="background:' + COLORS[m.c] + '"></span><b>' + (m.t === 'zone' ? 'Zone' : esc(MARKS[m.t]) + ' ' + esc(markSym(m, i))) + '</b>' +
        '<input type="text" maxlength="40" data-ml="' + i + '" value="' + esc(m.label) + '" placeholder="' + (m.t === 'zone' ? 'For example: German deployment' : 'For example: the bridge') + '" aria-label="Name">' + sel +
        (m.t === 'zone' ? '<label class="mlab">W <input type="number" min="0.5" max="42" step="0.5" data-mw="' + i + '" value="' + m.w + '"></label><label class="mlab">H <input type="number" min="0.5" max="42" step="0.5" data-mh2="' + i + '" value="' + m.h + '"></label>' : '') +
        '<button type="button" class="ghost danger" data-mdel="' + i + '" aria-label="Remove">Remove</button></div>';
    }).join('') : '<p class="mhelp">No zones or markers yet.</p>';
  }
  function setLayer(l) {
    S.layer = l;
    Array.prototype.forEach.call(document.querySelectorAll('[data-layer]'), function (b) { b.classList.toggle('on', b.dataset.layer === l); b.setAttribute('aria-pressed', String(b.dataset.layer === l)); });
    $('dMarkTools').hidden = l !== 'marks';
    var mk = $('plane').querySelector('.dmk'); if (mk) mk.classList.toggle('on', l === 'marks');
    $('selTools').hidden = l === 'marks';
    if (l === 'marks' && MU.state.sel != null) { MU.state.sel = null; MU.render(); }
  }
  function bindMarks() {
    var plane = $('plane'), drag = null;
    plane.addEventListener('pointerdown', function (e) {
      if (S.layer !== 'marks') return;
      e.stopPropagation();
      var h = e.target.closest('[data-mh]'), el = e.target.closest('[data-mi]');
      if (!h && !el) return;
      var i = +(h ? h.dataset.mh : el.dataset.mi), m = S.d.marks[i], r = plane.getBoundingClientRect(), z = MU.cell * MU.state.zoom;
      drag = { i: i, m: m, resize: !!h, ox: (e.clientX - r.left) / z - m.x, oy: (e.clientY - r.top) / z - m.y, sx: m.w, sy: m.h, px: e.clientX, py: e.clientY, id: e.pointerId };
      try { plane.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      e.preventDefault();
    }, true);
    plane.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      e.stopPropagation();
      var r = plane.getBoundingClientRect(), z = MU.cell * MU.state.zoom, m = drag.m, st = MU.state.snap || 0.25;
      function sn(v) { return Math.round(v / st) * st; }
      if (drag.resize) { m.w = Math.max(0.5, sn(drag.sx + (e.clientX - drag.px) / z)); m.h = Math.max(0.5, sn(drag.sy + (e.clientY - drag.py) / z)); }
      else { m.x = sn((e.clientX - r.left) / z - drag.ox); m.y = sn((e.clientY - r.top) / z - drag.oy); }
      fitMark(m); posMark(drag.i);
    }, true);
    function end(e) { if (!drag || (e && e.pointerId !== drag.id)) return; drag = null; drawMarks(); renderMarkList(); later(); }
    plane.addEventListener('pointerup', end, true); plane.addEventListener('pointercancel', end, true);
    $('dMarks').addEventListener('input', function (e) {
      var t = e.target, i;
      if (t.dataset.ml != null) { i = +t.dataset.ml; S.d.marks[i].label = t.value.slice(0, 40); drawMarks(); later(); }
      else if (t.dataset.mw != null || t.dataset.mh2 != null) {
        i = +(t.dataset.mw != null ? t.dataset.mw : t.dataset.mh2); var m = S.d.marks[i], v = +t.value;
        if (!(v > 0)) return;
        if (t.dataset.mw != null) m.w = v; else m.h = v; fitMark(m); drawMarks(); later();
      }
    });
    $('dMarks').addEventListener('change', function (e) {
      var t = e.target; if (t.dataset.mc == null) return;
      S.d.marks[+t.dataset.mc].c = t.value; drawMarks(); renderMarkList(); later();
    });
    $('dMarks').addEventListener('click', function (e) {
      var b = e.target.closest('[data-mdel]'); if (!b) return;
      S.d.marks.splice(+b.dataset.mdel, 1); drawMarks(); renderMarkList(); later();
    });
  }

  /* ---------- details ---------- */
  function renderProducts() {
    var fromMap = mapProducts();
    $('fProducts').innerHTML = PRODUCTS.map(function (c) {
      var on = S.d.products.indexOf(c) >= 0 || fromMap.indexOf(c) >= 0, lock = fromMap.indexOf(c) >= 0;
      return '<label class="check"><input type="checkbox" data-prod="' + esc(c) + '"' + (on ? ' checked' : '') + (lock ? ' disabled' : '') + '> ' + esc(prodName(c)) + (lock ? ' <small>(on the map)</small>' : '') + '</label>';
    }).join('');
  }
  function fillFields() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-f]'), function (el) { el.value = S.d[el.dataset.f] || ''; });
    if (!$('fType').value) $('fType').value = 'Small armies';
    renderProducts(); renderForces(); renderName();
  }
  function renderName() {
    $('dName').textContent = S.d.title.trim() || 'Untitled scenario';
    document.title = (S.d.title.trim() ? S.d.title.trim() + ', ' : '') + 'Heroes System Tactical Scale scenario designer';
  }

  /* ---------- forces ---------- */
  function builderArmies() {
    var j = lsGet(BUILDER_LSK), out = [];
    if (j && Array.isArray(j.saved)) j.saved.forEach(function (a) { if (a && a.snap && Array.isArray(a.snap.a) && a.snap.a.length) out.push({ name: a.name || 'Army', side: a.snap.n, limit: a.snap.l, pts: a.pts || 0, tiles: a.snap.a }); });
    if (j && Array.isArray(j.army) && j.army.length) out.push({ name: (j.name || 'Army') + ' (open in the builder now)', side: j.nation, limit: j.limit, pts: 0, tiles: j.army.map(function (e) { return [e.t, e.o || []]; }) });
    return out;
  }
  function natName(id) { var n = NATIONS.filter(function (x) { return x[0] === id; })[0]; return n ? n[1] : id; }
  function armyLink(f) {
    var a = f.army;
    return 'builder.html#b=' + b64({ n: a.side, l: a.limit, nm: (S.d.title || 'Scenario') + ', ' + (f.side || natName(a.side)), a: a.tiles });
  }
  function renderForces() {
    var arm = builderArmies();
    $('dForces').innerHTML = S.d.forces.map(function (f, i) {
      var opts = '<option value="">Attach a saved army</option>' + arm.map(function (a, k) { return '<option value="' + k + '">' + esc(a.name) + ' (' + esc(natName(a.side)) + (a.pts ? ', ' + a.pts + ' points' : '') + ')</option>'; }).join('');
      var at = f.army ? '<p class="darmy">Army: <b>' + esc(f.army.name || 'from the builder') + '</b>, ' + esc(natName(f.army.side)) + ', ' + f.army.tiles.length + ' tile' + (f.army.tiles.length === 1 ? '' : 's') + (f.army.pts ? ', ' + f.army.pts + ' of ' + f.army.limit + ' points' : ', ' + f.army.limit + ' point limit') +
        ' <a href="' + esc(armyLink(f)) + '" target="_blank" rel="noopener">Open in the builder</a> <button type="button" class="ghost danger" data-unarmy="' + i + '">Remove army</button></p>' : '<p class="mhelp">No army attached yet.</p>';
      return '<div class="dforce pane" data-fi="' + i + '">' +
        '<div class="dgrid"><div class="field"><label class="label">Side name</label><input type="text" maxlength="60" data-ff="side" value="' + esc(f.side) + '" placeholder="American"></div>' +
        '<div class="field"><label class="label">Nation</label><select data-ff="nation">' + NATIONS.map(function (n) { return '<option value="' + n[0] + '"' + (f.nation === n[0] ? ' selected' : '') + '>' + esc(n[1]) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label class="label">Army points</label><input type="text" maxlength="40" data-ff="pts" value="' + esc(f.pts) + '" placeholder="250"></div></div>' +
        '<div class="dgrid"><div class="field grow"><label class="label">Army from the builder</label><select data-farm="' + i + '">' + opts + '</select></div>' +
        '<div class="field grow"><label class="label">or paste a builder link</label><input type="text" data-flink="' + i + '" placeholder="https://hsts.skirmishgames.app/builder.html#b=..."></div></div>' + at +
        '<div class="field"><label class="label">Forces, heroes and cards</label><textarea rows="4" data-ff="text" placeholder="Units, heroes, reinforcements, how many cards each side draws.">' + esc(f.text) + '</textarea></div>' +
        (S.d.forces.length > 2 ? '<p><button type="button" class="ghost danger" data-fdel="' + i + '">Remove this side</button></p>' : '') + '</div>';
    }).join('');
    $('dAddSide').hidden = S.d.forces.length >= 4;
  }
  function bindForces() {
    var box = $('dForces');
    box.addEventListener('input', function (e) {
      var t = e.target, card = t.closest('[data-fi]'); if (!card || !t.dataset.ff) return;
      S.d.forces[+card.dataset.fi][t.dataset.ff] = t.value; later();
    });
    box.addEventListener('change', function (e) {
      var t = e.target, card = t.closest('[data-fi]'); if (!card) return;
      var f = S.d.forces[+card.dataset.fi];
      if (t.dataset.ff === 'nation') { f.nation = t.value; later(); return; }
      if (t.dataset.farm != null && t.value !== '') {
        var a = builderArmies()[+t.value]; if (!a) return;
        f.army = cleanArmy(a); f.nation = f.army ? f.army.side : f.nation;
        if (f.army && !f.pts) f.pts = String(f.army.limit || '');
        renderForces(); later(); toast('Army attached'); return;
      }
      if (t.dataset.flink != null && t.value.trim()) {
        var m = /#b=([A-Za-z0-9_-]+)/.exec(t.value);
        try {
          var j = unb64(m[1]);
          f.army = cleanArmy({ side: j.n, limit: j.l, pts: 0, name: j.nm || 'Army from a link', tiles: j.a });
          if (!f.army) throw new Error('empty');
          f.nation = f.army.side; if (!f.pts) f.pts = String(f.army.limit || '');
          renderForces(); later(); toast('Army attached');
        } catch (x) { toast('That is not an army builder link'); }
      }
    });
    box.addEventListener('click', function (e) {
      var b;
      if ((b = e.target.closest('[data-unarmy]'))) { S.d.forces[+b.dataset.unarmy].army = null; renderForces(); later(); }
      else if ((b = e.target.closest('[data-fdel]'))) { S.d.forces.splice(+b.dataset.fdel, 1); renderForces(); later(); }
    });
    $('dAddSide').onclick = function () { if (S.d.forces.length < 4) { S.d.forces.push(side('', 'us')); renderForces(); later(); } };
  }

  /* ---------- preview ---------- */
  function mapImage(maxPx, type) {
    if (!S.d.map.items.length && !S.d.marks.length) return Promise.resolve(null);
    var sc = MU.exportScale(maxPx || 1600);
    return MU.draw(sc).then(function (cv) { return { src: cv.toDataURL(type || 'image/jpeg', 0.86), w: cv.width, h: cv.height, canvas: cv }; });
  }
  function renderPreview() {
    var out = $('dPreview');
    out.innerHTML = '<p class="mhelp">Drawing the map...</p>';
    return mapImage(1600).catch(function () { return null; }).then(function (im) {
      var dc = toDoc(im && im.src, im && im.w, im && im.h), F = window.HTS_FANSCN;
      window.HTS_NEEDS = window.HTS_NEEDS || {}; window.HTS_NEEDS['lib:preview'] = allProducts();
      var h = '<h1 class="stitle">' + esc(dc.title) + '</h1>';
      h += '<p class="smeta">' + ['Fan made, unofficial', dc.kind, dc.scn.by ? 'By ' + dc.scn.by : ''].filter(Boolean).map(esc).join(' &middot; ') + '</p>';
      if (dc.summary) h += '<p class="htext">' + esc(dc.summary) + '</p>';
      h += F.body(dc);
      out.innerHTML = h;
      var mc = out.querySelector('a[href^="maps.html#m="]'); if (mc) mc.target = '_blank';
    });
  }

  /* ---------- export, import, saved ---------- */
  function fileName() { return (slug(S.d.title) || 'my-scenario') + '.hts-scenario.json'; }
  function exportData(forSubmit) {
    var d = JSON.parse(JSON.stringify(S.d));
    if (forSubmit) { d.submitted = today(); S.d.submitted = d.submitted; persist(); }
    return JSON.stringify(d, null, 1);
  }
  function download(forSubmit) {
    var bl = new Blob([exportData(forSubmit)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(bl); a.download = fileName(); document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function load(j, how) {
    if (!j || j.format !== FORMAT) throw new Error('not a scenario file');
    S.d = clean(j);
    MU.setMap(S.d.map);
    S.d.map = MU.getMap();
    fillFields(); drawMarks(); renderMarkList(); renderSaved(); persist();
    if (S.step === 'preview') renderPreview();
    if (S.step === 'submit') renderSubmit();
    toast(how || 'Scenario loaded');
  }
  function importFile(file) {
    var rd = new FileReader();
    rd.onload = function () {
      try { load(JSON.parse(rd.result), 'Imported ' + file.name); } catch (e) { toast('That file is not a scenario from this designer'); }
    };
    rd.readAsText(file);
  }
  function renderSaved() {
    $('dSaved').innerHTML = S.saved.length ? '<span class="label">Saved scenarios</span>' + S.saved.map(function (s, i) {
      return '<span class="chip msv"><button type="button" class="ghost" data-dload="' + i + '">' + esc(s.title || 'Untitled scenario') + '</button><button type="button" class="ghost danger" data-ddel="' + i + '" aria-label="Delete ' + esc(s.title || 'Untitled scenario') + '">x</button></span>';
    }).join('') : '';
  }
  function saveCopy() {
    var t = S.d.title.trim() || 'Untitled scenario', at = -1;
    S.saved.forEach(function (s, i) { if ((s.title || 'Untitled scenario') === t) at = i; });
    var copy = JSON.parse(JSON.stringify(S.d));
    if (at >= 0) S.saved[at] = copy; else S.saved.push(copy);
    persist(); renderSaved(); toast('Saved ' + t + ' on this device');
  }
  function mapsSaved() {
    var j = lsGet(MAPS_LSK) || {}, out = [];
    if (j.work && j.work.items && j.work.items.length) out.push({ name: (j.work.name || 'Untitled map') + ' (open in the map maker now)', map: j.work });
    (j.saved || []).forEach(function (s) { if (s && s.map) out.push({ name: s.name, map: s.map }); });
    return out;
  }
  function renderUseMap() {
    var l = mapsSaved();
    $('dUseMap').innerHTML = '<option value="">' + (l.length ? 'Maps saved in the map maker' : 'No maps saved in the map maker') + '</option>' + l.map(function (m, i) { return '<option value="' + i + '">' + esc(m.name) + '</option>'; }).join('');
  }

  /* ---------- submit ---------- */
  function checks() {
    var d = S.d, c = [];
    c.push([!!d.title.trim(), 'A title']);
    c.push([!!d.by.trim(), 'An author name']);
    c.push([!!d.summary.trim(), 'A short summary']);
    c.push([d.map.items.length > 0, 'A map with at least one board']);
    c.push([d.marks.some(function (m) { return m.t === 'zone'; }) || !!d.deploy.trim(), 'Deployment zones on the map, or deployment written out']);
    c.push([d.forces.filter(function (f) { return f.side.trim() && (f.army || f.text.trim()); }).length >= 2, 'At least two sides with an army or a written force list']);
    c.push([!!d.win.trim(), 'Objectives and victory conditions']);
    c.push([!!turnsText(), 'The number of turns']);
    return c;
  }
  function mailHref() {
    var d = S.d, v = function (id) { return ($(id).value || '').trim(); };
    var body = [
      'Hi Ivan,', '',
      'I would like to share my scenario on the Heroes System Tactical Scale fan made scenarios page. The scenario file is attached.', '',
      'Scenario title: ' + (d.title.trim() || 'Untitled scenario'),
      'File name: ' + fileName(),
      'Credit me as: ' + (v('sCredit') || '-'),
      'BGG username (optional): ' + (v('sBgg') || '-'),
      'Date sent: ' + (d.submitted || today()),
      'Scenario type: ' + d.type,
      'Sides: ' + (sidesText() || '-'),
      'Army points: ' + (ptsText() || '-'),
      'Turns: ' + (turnsText() || '-'),
      'Times played so far: ' + (v('sPlayed') || '-'), '',
      'Summary:', d.summary.trim() || '-', '',
      'Anything else:', v('sNotes') || '-', '',
      'I designed this scenario myself (or have the designer\'s permission) and I am happy for it to be published on hsts.skirmishgames.app with credit.', '',
      'Reminder: attach the ' + fileName() + ' file before sending.'
    ].join('\n');
    return 'mailto:' + EMAIL + '?subject=' + encodeURIComponent('HSTS fan scenario: ' + (d.title.trim() || 'Untitled scenario')) + '&body=' + encodeURIComponent(body);
  }
  function renderSubmit() {
    var c = checks(), miss = c.filter(function (x) { return !x[0]; }).length;
    $('dChecks').innerHTML = '<p class="label">Before you send it</p><ul>' + c.map(function (x) { return '<li class="' + (x[0] ? 'ok' : 'miss') + '">' + (x[0] ? '✓ ' : '✗ ') + esc(x[1]) + '</li>'; }).join('') + '</ul>' +
      (miss ? '<p class="mhelp">' + miss + ' thing' + (miss === 1 ? ' is' : 's are') + ' missing. You can still send it, but complete scenarios are published sooner.</p>' : '<p class="mhelp">Everything is in place.</p>');
    if (!$('sCredit').value && S.d.by) $('sCredit').value = S.d.by;
    refreshSubmit();
  }
  function refreshSubmit() {
    var ok = $('sConsent').checked && S.d.title.trim() && ($('sCredit').value || '').trim();
    var a = $('sEmail');
    a.classList.toggle('disabled', !ok); a.setAttribute('aria-disabled', String(!ok));
    a.href = ok ? mailHref() : '#submit';
    $('sHint').textContent = !ok ? 'Fill in the title (step 1) and how to credit you, and tick the box, to turn on the email button.' :
      S.downloaded ? 'Your email app opens with everything filled in. Attach ' + fileName() + ', then send.' : 'Download the scenario file first so you can attach it.';
  }

  /* ---------- steps ---------- */
  function go(step) {
    if (STEPS.indexOf(step) < 0) step = 'details';
    S.step = step;
    document.body.setAttribute('data-step', step);
    Array.prototype.forEach.call(document.querySelectorAll('.dsteps [data-step-go]'), function (b) {
      var on = b.dataset.stepGo === step; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
      if (on && b.scrollIntoView) { var nav = b.parentNode; nav.scrollLeft = b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2; }
    });
    Array.prototype.forEach.call(document.querySelectorAll('.dstep'), function (s) { s.hidden = s.dataset.stepId !== step; });
    if (MU && step !== 'map' && MU.state.sel != null) { MU.state.sel = null; MU.render(); }
    if (step === 'map') {
      renderUseMap();
      if (!S.fitted) { S.fitted = true; setTimeout(function () { MU.fit(); }, 0); }
    }
    if (step === 'details') renderProducts();
    if (step === 'forces') renderForces();
    if (step === 'preview') renderPreview();
    if (step === 'submit') renderSubmit();
    lsSet(LSK, { work: S.d, saved: S.saved, step: step });
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var b;
      if ((b = e.target.closest('[data-step-go]'))) { go(b.dataset.stepGo); if (b.closest('.dnext')) window.scrollTo(0, 0); return; }
      if ((b = e.target.closest('[data-layer]'))) { setLayer(b.dataset.layer); return; }
      if ((b = e.target.closest('[data-zone]'))) { addMark('zone', b.dataset.zone); return; }
      if ((b = e.target.closest('[data-mark]'))) { addMark(b.dataset.mark); return; }
      if ((b = e.target.closest('[data-dload]'))) {
        var s = S.saved[+b.dataset.dload]; if (!s) return;
        if (!window.confirm('Open ' + (s.title || 'this scenario') + '? The one you are working on stays saved only if you used Save a copy.')) return;
        load(JSON.parse(JSON.stringify(s)), 'Opened ' + (s.title || 'scenario')); return;
      }
      if ((b = e.target.closest('[data-ddel]'))) {
        var t = S.saved[+b.dataset.ddel]; if (!t || !window.confirm('Delete the saved copy of ' + (t.title || 'this scenario') + '?')) return;
        S.saved.splice(+b.dataset.ddel, 1); persist(); renderSaved(); return;
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-f]'), function (el) {
      el.addEventListener('input', function () { S.d[el.dataset.f] = el.value; if (el.dataset.f === 'title') renderName(); later(); });
    });
    $('fProducts').addEventListener('change', function (e) {
      var c = e.target.dataset.prod; if (!c) return;
      var i = S.d.products.indexOf(c);
      if (e.target.checked && i < 0) S.d.products.push(c); else if (!e.target.checked && i >= 0) S.d.products.splice(i, 1);
      later();
    });
    $('dSave').onclick = saveCopy;
    $('dExport').onclick = function () { download(false); toast('Exported ' + fileName()); };
    $('dImport').onchange = function () { if (this.files && this.files[0]) importFile(this.files[0]); this.value = ''; };
    $('dNew').onclick = function () {
      if (!window.confirm('Start a new scenario? The one you are working on stays saved only if you used Save a copy or Export file.')) return;
      load(blank(), 'New scenario'); go('details');
    };
    $('dUseMap').onchange = function () {
      var m = mapsSaved()[+this.value]; this.value = '';
      if (!m) return;
      if (S.d.map.items.length && !window.confirm('Replace the terrain on this map with ' + m.name + '? Zones and markers stay.')) return;
      MU.setMap(m.map, true); S.fitted = true; toast('Map loaded');
    };
    $('dPrint').onclick = function () { window.print(); };
    $('sDownload').onclick = function () { download(true); S.downloaded = true; refreshSubmit(); toast('Downloaded ' + fileName()); };
    document.querySelector('[data-step-id="submit"]').addEventListener('input', refreshSubmit);
    $('sEmail').addEventListener('click', function (e) { if (this.getAttribute('aria-disabled') === 'true') { e.preventDefault(); refreshSubmit(); } });
    $('sAddr').textContent = EMAIL;
    bindForces(); bindMarks();
    window.addEventListener('hashchange', function () { if (location.hash === '#submit') go('submit'); });
  }

  /* map maker hooks: set before js/maps.js runs */
  window.HTS_MAPS_CFG = {
    lsk: 'hts.design.map.v1', noHash: true,
    onChange: function () {
      if (!MU || !S.d) return;
      S.d.map = MU.getMap();
      S.d.marks.forEach(fitMark);
      later();
    },
    afterStage: function (plane, px) { if (S.d) drawMarks(plane, px); },
    drawOver: function (c, sq) { if (S.d) drawOver(c, sq); }
  };

  function init() {
    MU = window.HTS_MAPS_UI;
    var j = lsGet(LSK) || {};
    S.d = clean(j.work);
    S.saved = (Array.isArray(j.saved) ? j.saved : []).map(clean);
    MU.setMap(S.d.map);
    S.d.map = MU.getMap();
    bind();
    fillFields(); renderMarkList(); renderSaved(); setLayer('terrain'); drawMarks();
    var p = new URLSearchParams(location.search), f = p.get('f');
    var start = location.hash === '#submit' ? 'submit' : STEPS.indexOf(p.get('step')) >= 0 ? p.get('step') : (j.step && STEPS.indexOf(j.step) >= 0 ? j.step : 'details');
    go(start);
    if (f && /^data\/fan\/[a-z0-9-]+\.hts-scenario\.json$/.test(f)) {
      fetch(f).then(function (r) { return r.json(); }).then(function (x) {
        if (S.d.title || S.d.map.items.length) { S.saved.push(JSON.parse(JSON.stringify(S.d))); renderSaved(); }
        load(x, 'Opened a copy of ' + (x.title || 'the scenario'));
        history.replaceState(null, '', location.pathname);
      }).catch(function () { toast('Could not open that scenario file'); });
    }
    persist();
  }
  document.addEventListener('DOMContentLoaded', init);

  window.HTS_DESIGN = {
    state: S, clean: clean, toDoc: toDoc, products: allProducts, blocks: paraBlocks, mapImage: mapImage, go: go, checks: checks, mailHref: mailHref,
    load: function (j) { load(j, 'Scenario loaded'); }, get: function () { return JSON.parse(JSON.stringify(S.d)); }
  };
})();

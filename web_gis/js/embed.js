/* PosyanduMap - jembatan antara peta qgis2web dan halaman utama (postMessage).
   Jika file ini tidak dimuat, peta qgis2web tetap berjalan seperti biasa. */
(function () {
  'use strict';
  if (typeof map === 'undefined' || typeof layer_POSYANDU_2 === 'undefined') return;

  var KEYS = {
    posyandu: { layer: layer_POSYANDU_2, pane: 'pane_POSYANDU_2', prop: 'Posyandu', label: 'Posyandu' },
    bidan:    { layer: layer_BIDAN_0,    pane: 'pane_BIDAN_0',    prop: 'Bidan',    label: 'Bidan' },
    kelahiran:{ layer: layer_KELAHIRAN_1,pane: 'pane_KELAHIRAN_1',prop: 'Kelahiran',label: 'Kelahiran' }
  };
  /* batas awal diambil dari data kecamatan, bukan dari kanvas QGIS */
  var HOME = layer_KELAHIRAN_1.getBounds();
  var current = 'posyandu', selected = null, base = null, baseOn = false;

  function fmt(n, d) {
    var s = Number(n).toFixed(d || 0).split('.');
    s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return s.join(',');
  }
  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  function post(msg) {
    msg.pm = 1;
    try { parent.postMessage(msg, '*'); } catch (e) {}
  }

  function styleFor(k, feature) {
    var s = KEYS[k].orig(feature) || {};
    var isSel = selected && feature.properties.WADMKC === selected;
    s.color = isSel ? css('--ink') : css('--stroke');
    s.weight = isSel ? 3 : 1.2;
    s.opacity = 1;
    s.fillOpacity = 1;
    return s;
  }
  function restyle() {
    Object.keys(KEYS).forEach(function (k) { KEYS[k].layer.setStyle(KEYS[k].layer.options.style); });
    var cur = KEYS[current].layer;
    cur.eachLayer(function (l) { if (selected && l.feature.properties.WADMKC === selected) l.bringToFront(); });
  }

  function popupHtml(p, k) {
    var kel = Number(p.Kelahiran), bid = Number(p.Bidan), pos = Number(p.Posyandu);
    function row(key, label, val) { return '<div class="' + (key === k ? 'on' : '') + '"><dt>' + label + '</dt><dd>' + val + '</dd></div>'; }
    return '<div class="pm-pop"><h4>' + p.WADMKC + '</h4><dl>' +
      row('posyandu', 'Posyandu', fmt(pos)) + row('bidan', 'Bidan', fmt(bid)) + row('kelahiran', 'Kelahiran', fmt(kel)) +
      '<div class="rasio"><dt>Kelahiran per bidan</dt><dd>' + fmt(kel / bid, 1) + '</dd></div>' +
      '<div><dt>Kelahiran per Posyandu</dt><dd>' + fmt(kel / pos, 1) + '</dd></div></dl>' +
      '<p>' + p.WADMKK + ', ' + p.WADMPR + '</p></div>';
  }

  function select(name, fromParent) {
    selected = name;
    restyle();
    if (!fromParent) post({ type: 'select', kec: name });
  }

  Object.keys(KEYS).forEach(function (k) {
    var o = KEYS[k], ly = o.layer;
    o.orig = ly.options.style;
    ly.options.style = function (f) { return styleFor(k, f); };
    ly.eachLayer(function (l) {
      var name = l.feature.properties.WADMKC;
      l.off('mouseover').off('mouseout');
      if (l.unbindPopup) l.unbindPopup();
      l.bindPopup(popupHtml(l.feature.properties, k), { maxWidth: 280, autoPanPadding: [20, 20] });
      l.on('mouseover', function () {
        if (name !== selected) l.setStyle({ weight: 2.5, color: css('--ink') });
        l.bringToFront();
      });
      l.on('mouseout', function () { ly.resetStyle(l); });
      l.on('click', function () { select(name); });
    });
  });
  restyle();

  function show(k) {
    if (!KEYS[k]) return;
    current = k;
    Object.keys(KEYS).forEach(function (key) {
      var ly = KEYS[key].layer;
      if (key === k) { if (!map.hasLayer(ly)) map.addLayer(ly); }
      else if (map.hasLayer(ly)) map.removeLayer(ly);
    });
    map.closePopup();
    restyle();
  }

  /* pilihan peta dasar: terang/gelap mengikuti tema, jalan OSM, dan satelit */
  var BASES = {
    qgis:   { url: function () { return 'https://{s}.tile.openstreetmap.de/tiles/osmde/{z}/{x}/{y}.png'; },
              opt: { subdomains: 'abc', maxZoom: 19, className: 'pm-base', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, CC-BY-SA' } },
    jalan:  { url: function () { return 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'; },
              opt: { maxZoom: 19, className: 'pm-base', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' } },
    satelit:{ url: function () { return 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'; },
              opt: { maxZoom: 19, attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics' } }
  };
  var baseKind = 'qgis', errCount = 0;

  /* luas peta tidak dikunci ke Semarang: pengunjung bebas zoom keluar sampai terlihat Indonesia */
  map.setMinZoom(3);
  map.setMaxZoom(19);

  function setBase(on, kind) {
    if (kind && BASES[kind]) baseKind = kind;
    baseOn = !!on;
    if (base && map.hasLayer(base)) map.removeLayer(base);
    base = null;
    if (baseOn) {
      var def = BASES[baseKind];
      errCount = 0;
      base = L.tileLayer(def.url(), def.opt);
      base.on('tileload', function () { errCount = 0; });
      base.on('tileerror', function () {
        /* tanpa internet: kembali ke latar polos dan beri tahu halaman utama */
        if (++errCount === 8) { setBase(false); post({ type: 'baseerror' }); }
      });
      base.addTo(map).bringToBack();
    }
    Object.keys(KEYS).forEach(function (k) {
      var p = map.getPane(KEYS[k].pane);
      if (p) p.style.opacity = 1;
    });
  }

  function focus(name) {
    var ly = KEYS[current].layer, hit = null;
    ly.eachLayer(function (l) { if (l.feature.properties.WADMKC === name) hit = l; });
    if (!hit) return;
    selected = name;
    restyle();
    map.fitBounds(hit.getBounds(), { padding: [40, 40], maxZoom: 14 });
    setTimeout(function () { hit.openPopup(hit.getBounds().getCenter()); }, 350);
  }

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.pm !== 1) return;
    switch (d.type) {
      case 'layer': show(d.layer); break;
      case 'focus': focus(d.kec); break;
      case 'reset': selected = null; moved = false; map.closePopup(); restyle(); fit(); break;
      case 'base': setBase(d.on, d.kind); break;
      case 'theme':
        document.documentElement.setAttribute('data-theme', d.theme === 'dark' ? 'dark' : 'light');
        restyle(); if (baseOn) setBase(true, baseKind); break;
    }
  });

  var moved = false;
  map.on('dragstart zoomstart', function () { moved = true; });
  function fit() {
    map.invalidateSize({ animate: false });
    map.fitBounds(HOME, { padding: [24, 24], animate: false });
  }
  show('posyandu');
  fit();
  /* ukuran iframe bisa berubah setelah dimuat (lazy load, layar penuh, rotasi) */
  if (window.ResizeObserver) {
    new ResizeObserver(function () { if (!moved) fit(); else map.invalidateSize({ animate: false }); })
      .observe(document.getElementById('map'));
  }
  window.addEventListener('load', function () { if (!moved) fit(); });
  post({ type: 'ready' });
})();
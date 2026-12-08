(function () {
  "use strict";
  var T = window.TRIP;
  if (!T) return;

  function el(tag, attrs, html) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "style") n.setAttribute("style", attrs[k]);
      else if (k === "text") n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  /* chips */
  var chips = document.getElementById("chips");
  (T.chips || []).forEach(function (c) { chips.appendChild(el("li", { class: "chip" }, esc(c))); });

  /* map */
  var map = L.map("map", { zoomControl: true, scrollWheelZoom: false, tap: true, zoomSnap: 0.25 });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
  map.on("focus", function () { map.scrollWheelZoom.enable(); });
  map.on("blur", function () { map.scrollWheelZoom.disable(); });

  var homeIcon = L.divIcon({ className: "", html: '<div class="pin home" style="--c:#2f2b3a">🏠</div>', iconSize: [30, 30], iconAnchor: [15, 15] });
  if (T.home) L.marker([T.home.lat, T.home.lon], { icon: homeIcon, zIndexOffset: 1000 }).addTo(map).bindPopup("<b>" + esc(T.home.name) + "</b><br>" + esc(T.home.note || ""));

  var layers = {}, markersByDay = {}, boundsByDay = {};
  T.days.forEach(function (d) {
    var g = L.featureGroup(), pts = [];
    markersByDay[d.id] = [];
    (d.legs || []).forEach(function (leg) {
      if (!leg.coords || leg.coords.length < 2) return;
      var dashed = leg.mode !== "walk";
      var line = L.polyline(leg.coords, { color: d.color, weight: dashed ? 4 : 5, opacity: dashed ? 0.75 : 0.95, dashArray: dashed ? "2 9" : null, lineCap: "round", lineJoin: "round" }).addTo(g);
      line.bindTooltip(esc(leg.text || ""), { sticky: true });
      if (L.polylineDecorator && !dashed) {
        L.polylineDecorator(line, { patterns: [{ offset: "12%", repeat: "28%", symbol: L.Symbol.arrowHead({ pixelSize: 9, polygon: true, pathOptions: { color: d.color, fillOpacity: 1, weight: 0 } }) }] }).addTo(g);
      }
      leg.coords.forEach(function (c) { pts.push(c); });
    });
    d.stops.forEach(function (s, i) {
      if (s.lat == null) return;
      var label = s.home ? "🏠" : LETTERS[i];
      var icon = L.divIcon({ className: "", html: '<div class="pin' + (s.home ? " home" : "") + '" style="--c:' + d.color + '">' + label + "</div>", iconSize: [30, 30], iconAnchor: [15, 15] });
      var m = L.marker([s.lat, s.lon], { icon: icon, zIndexOffset: s.home ? 0 : 500 - i }).addTo(g);
      m.bindPopup("<b>" + esc(s.t) + " · " + esc(s.name) + "</b>" + (s.note ? "<br>" + esc(s.note) : ""));
      markersByDay[d.id][i] = m;
      pts.push([s.lat, s.lon]);
    });
    layers[d.id] = g;
    boundsByDay[d.id] = L.latLngBounds(pts);
  });

  var allBounds = L.latLngBounds([]);
  Object.keys(boundsByDay).forEach(function (k) { allBounds.extend(boundsByDay[k]); });

  /* tabs */
  var tabs = document.getElementById("tabs");
  var tabBtns = [];
  function addTab(id, label, color) {
    var b = el("button", { class: "tab", type: "button", "aria-pressed": "false", style: color ? "--c:" + color : "" }, '<span class="dot"></span>' + esc(label));
    b.addEventListener("click", function () { show(id, true); });
    b.dataset.id = id;
    tabs.appendChild(b);
    tabBtns.push(b);
  }
  addTab("all", "全部", "#2f2b3a");
  T.days.forEach(function (d) { addTab(d.id, d.date + " " + d.dow, d.color); });

  var legendDays = document.getElementById("legend-days");
  legendDays.innerHTML = T.days.map(function (d) { return '<span style="white-space:nowrap"><i style="border-top-color:' + d.color + '"></i>' + esc(d.date) + "</span>"; }).join(" ");

  function show(id, scroll) {
    tabBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.id === id ? "true" : "false"); });
    T.days.forEach(function (d) {
      var on = id === "all" || id === d.id;
      if (on) layers[d.id].addTo(map); else map.removeLayer(layers[d.id]);
      var card = document.getElementById("day-" + d.id);
      if (card) card.style.display = on ? "" : "none";
    });
    var b = id === "all" ? allBounds : boundsByDay[id];
    if (b && b.isValid()) map.fitBounds(b, { padding: [28, 28], maxZoom: 15 });
    if (scroll) { try { history.replaceState(null, "", id === "all" ? location.pathname : "#" + id); } catch (e) {} }
  }

  /* day cards */
  var daysBox = document.getElementById("days");
  T.days.forEach(function (d, di) {
    var card = el("article", { class: "day", id: "day-" + d.id, style: "--c:" + d.color });
    card.appendChild(el("h3", null, '<span class="num">' + (di + 1) + "</span>" + esc(d.date + " " + d.dow + " · " + d.title)));
    if (d.theme) card.appendChild(el("p", { class: "theme" }, esc(d.theme)));
    if (d.img) {
      var im = el("img", { class: "hero-img", src: d.img.src, alt: d.img.alt || "", loading: "lazy" });
      card.appendChild(im);
    }
    var ol = el("ol", { class: "stops" });
    d.stops.forEach(function (s, i) {
      var li = el("li", { class: "stop", tabindex: "0" });
      li.innerHTML = '<span class="time">' + esc(s.t) + '</span><span class="badge">' + (s.home ? "🏠" : LETTERS[i]) + '</span><span class="what"><b>' + esc(s.name) + "</b>" + (s.note ? '<span class="note">' + esc(s.note) + "</span>" : "") + "</span>";
      function go() {
        if (s.lat == null) return;
        show(d.id, false);
        map.flyTo([s.lat, s.lon], 16, { duration: 0.6 });
        var m = markersByDay[d.id][i]; if (m) setTimeout(function () { m.openPopup(); }, 650);
        if (window.matchMedia("(max-width: 860px)").matches) document.getElementById("map").scrollIntoView({ behavior: "smooth", block: "center" });
      }
      li.addEventListener("click", go);
      li.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
      ol.appendChild(li);
      var leg = d.legs && d.legs[i];
      if (leg && i < d.stops.length - 1) {
        var icon = { walk: "🚶", subway: "🚇", bus: "🚌", ferry: "⛴️" }[leg.mode] || "➜";
        var lg = el("li", { class: "leg " + (leg.mode === "walk" ? "walk" : "subway"), "aria-hidden": "false" });
        lg.innerHTML = '<span></span><span class="rail"></span><span class="txt">' + icon + " " + LETTERS[i] + " → " + LETTERS[i + 1] + "　" + esc(leg.text || "") + "</span>";
        ol.appendChild(lg);
      }
    });
    card.appendChild(ol);
    if (d.tip) card.appendChild(el("div", { class: "tipbox" }, "<b>小叽贴士　</b>" + esc(d.tip)));
    daysBox.appendChild(card);
  });

  /* NYE */
  if (T.nye) {
    var nye = document.getElementById("nye");
    var box = el("div", { class: "nye" });
    box.appendChild(el("h2", null, '<span class="emo">🎆</span>' + esc(T.nye.title)));
    box.appendChild(el("p", { class: "sub" }, esc(T.nye.sub)));
    var ol2 = el("ol");
    T.nye.items.forEach(function (it) {
      ol2.appendChild(el("li", null, '<span class="t">' + esc(it.t) + '</span><span class="e">' + esc(it.e) + '</span><span class="d"><b>' + esc(it.title) + "</b><span>" + esc(it.desc) + "</span></span>"));
    });
    box.appendChild(ol2);
    if (T.nye.warn) box.appendChild(el("div", { class: "warn" }, esc(T.nye.warn)));
    nye.appendChild(box);
  }

  /* fun (pick list) */
  if (T.fun) {
    var fun = document.getElementById("fun");
    fun.appendChild(el("h2", null, '<span class="emo">🎭</span>' + esc(T.fun.title)));
    fun.appendChild(el("p", { class: "sub" }, esc(T.fun.intro)));
    var picked = {};
    try { picked = JSON.parse(localStorage.getItem("jnyc-picks") || "{}") || {}; } catch (e) { picked = {}; }
    var grid = el("div", { class: "grid" });
    var bar = el("div", { class: "pickbar" });
    var count = el("span");
    var copyBtn = el("button", { type: "button" }, "复制我的选择");
    bar.appendChild(count); bar.appendChild(copyBtn);
    function refresh() {
      var n = Object.keys(picked).filter(function (k) { return picked[k]; }).length;
      count.textContent = n ? "已选 " + n + " 个 ♡" : "点 ♡ 选你想去的";
    }
    T.fun.items.forEach(function (it) {
      var c = el("div", { class: "card" });
      c.innerHTML = '<div class="head"><span class="ic" style="--ic:' + (it.bg || "var(--soft)") + '">' + esc(it.ic) + "</span><div><h4>" + esc(it.name) + '</h4><div class="meta">' + esc(it.meta || "") + "</div></div></div><p>" + esc(it.desc) + '</p><div class="tags">' + (it.tags || []).map(function (t) { return '<span class="tag ' + (t.cls || "") + '">' + esc(t.t) + "</span>"; }).join("") + "</div>";
      var h = el("button", { class: "heart", type: "button", "aria-pressed": picked[it.id] ? "true" : "false", "aria-label": "想去：" + it.name }, picked[it.id] ? "♥" : "♡");
      h.addEventListener("click", function () {
        picked[it.id] = !picked[it.id];
        h.setAttribute("aria-pressed", picked[it.id] ? "true" : "false");
        h.textContent = picked[it.id] ? "♥" : "♡";
        try { localStorage.setItem("jnyc-picks", JSON.stringify(picked)); } catch (e) {}
        refresh();
      });
      c.appendChild(h);
      grid.appendChild(c);
    });
    copyBtn.addEventListener("click", function () {
      var names = T.fun.items.filter(function (it) { return picked[it.id]; }).map(function (it) { return it.name; });
      var text = names.length ? "我想去：" + names.join("、") : "我还没选～";
      function done() { copyBtn.textContent = "已复制 ✓"; setTimeout(function () { copyBtn.textContent = "复制我的选择"; }, 1600); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { prompt("复制下面这段发给我：", text); });
      else prompt("复制下面这段发给我：", text);
    });
    refresh();
    fun.appendChild(grid);
    fun.appendChild(bar);
  }

  /* food */
  if (T.food) {
    var food = document.getElementById("food");
    food.appendChild(el("h2", null, '<span class="emo">🍜</span>' + esc(T.food.title)));
    food.appendChild(el("p", { class: "sub" }, esc(T.food.intro)));
    T.food.groups.forEach(function (g) {
      food.appendChild(el("h3", { style: "font-size:1.2rem;margin:26px 0 10px" }, esc(g.title)));
      if (g.intro) food.appendChild(el("p", { class: "muted small", style: "margin:-4px 0 12px" }, esc(g.intro)));
      var grid2 = el("div", { class: "grid" });
      g.items.forEach(function (it) {
        var c = el("div", { class: "card" });
        c.innerHTML = '<div class="head"><span class="ic" style="--ic:' + (it.bg || "var(--soft)") + '">' + esc(it.ic) + "</span><div><h4>" + esc(it.name) + '</h4><div class="meta">' + esc(it.area || "") + "</div></div></div><p>" + esc(it.desc) + '</p><div class="tags">' + (it.tags || []).map(function (t) { return '<span class="tag ' + (t.cls || "") + '">' + esc(t.t) + "</span>"; }).join("") + "</div>";
        grid2.appendChild(c);
      });
      food.appendChild(grid2);
    });
  }

  /* tips + photos */
  if (T.tips) {
    var tips = document.getElementById("tips");
    tips.appendChild(el("h2", null, '<span class="emo">🧣</span>小贴士'));
    var grid3 = el("div", { class: "grid" });
    T.tips.forEach(function (it) {
      grid3.appendChild(el("div", { class: "card" }, '<div class="head"><span class="ic">' + esc(it.ic) + "</span><h4>" + esc(it.title) + "</h4></div><p>" + esc(it.text) + "</p>"));
    });
    tips.appendChild(grid3);
    if (T.photos && T.photos.length) {
      tips.appendChild(el("h3", { style: "font-size:1.2rem;margin:30px 0 10px" }, "📷 打卡清单"));
      var ph = el("div", { class: "photos" });
      T.photos.forEach(function (p) {
        ph.appendChild(el("figure", null, '<img src="' + esc(p.src) + '" alt="' + esc(p.caption) + '" loading="lazy"><figcaption>' + esc(p.caption) + "</figcaption>"));
      });
      tips.appendChild(ph);
    }
  }
  if (T.credits) document.getElementById("credits").innerHTML = T.credits;

  /* initial view */
  var start = (location.hash || "").slice(1);
  var startId = layers[start] ? start : "all";
  show(startId, false);
  window.addEventListener("load", function () { map.invalidateSize(); show(startId, false); });
})();

(function () {
  "use strict";
  var T = window.TRIP;
  if (!T) return;
  var PH = T.photos || {};
  var LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function el(tag, attrs, html) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function tagsHtml(tags) { return (tags || []).map(function (t) { return '<span class="tag ' + (t.cls || "") + '">' + esc(t.t) + "</span>"; }).join(""); }

  /* sticky offsets */
  var nav = document.querySelector("nav.top");
  function navH() { return nav ? nav.offsetHeight : 54; }
  function setNavVar() { document.documentElement.style.setProperty("--navh", navH() + "px"); }
  setNavVar();
  window.addEventListener("resize", setNavVar);

  /* chips */
  var chips = document.getElementById("chips");
  (T.chips || []).forEach(function (c) { chips.appendChild(el("li", { class: "chip" }, esc(c))); });

  /* map */
  var mapEl = document.getElementById("map");
  var map = L.map("map", { zoomControl: true, scrollWheelZoom: false, tap: true, zoomSnap: 0.25 });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
  map.on("focus", function () { map.scrollWheelZoom.enable(); });
  map.on("blur", function () { map.scrollWheelZoom.disable(); });

  function popupHtml(o) {
    var p = o.photo && PH[o.photo];
    var h = '<div class="pop">';
    if (p) h += '<img src="' + esc(p.src) + '" alt="' + esc(o.name) + '" loading="lazy">';
    h += '<div class="pb"><span class="pt">' + (o.t ? esc(o.t) + " · " : "") + esc(o.name) + "</span>";
    if (o.note) h += '<span class="pn">' + esc(o.note) + "</span>";
    if (p) h += '<span class="pc">📷 <a href="' + esc(p.commons || p.page || "#") + '" target="_blank" rel="noopener">' + esc(p.artist || "Wikimedia Commons") + "</a>" + (p.license ? " · " + esc(p.license) : "") + "</span>";
    if (o.back) h += '<button type="button" data-back="' + esc(o.back) + '">↓ 回到行程</button>';
    return h + "</div></div>";
  }

  var homeIcon = L.divIcon({ className: "", html: '<div class="pin home" style="--c:#2f2b3a">🏠</div>', iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] });
  if (T.home) L.marker([T.home.lat, T.home.lon], { icon: homeIcon, zIndexOffset: 1000 }).addTo(map).bindPopup(popupHtml({ name: T.home.name, note: T.home.note }));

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
      var icon = L.divIcon({ className: "", html: '<div class="pin' + (s.home ? " home" : "") + '" style="--c:' + d.color + '">' + label + "</div>", iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] });
      var m = L.marker([s.lat, s.lon], { icon: icon, zIndexOffset: s.home ? 0 : 500 - i }).addTo(g);
      m.bindPopup(popupHtml({ t: s.t, name: s.name, note: s.note, photo: s.photo, back: "stop-" + d.id + "-" + i }), { maxWidth: 260, minWidth: 240, autoPanPaddingTopLeft: [10, 10] });
      markersByDay[d.id][i] = m;
      pts.push([s.lat, s.lon]);
    });
    layers[d.id] = g;
    boundsByDay[d.id] = L.latLngBounds(pts);
  });
  var allBounds = L.latLngBounds([]);
  Object.keys(boundsByDay).forEach(function (k) { allBounds.extend(boundsByDay[k]); });

  /* food layer */
  var foodLayer = L.layerGroup().addTo(map), foodMarkers = {};
  (T.food ? T.food.groups : []).forEach(function (g, gi) {
    g.items.forEach(function (it, ii) {
      if (it.lat == null) return;
      var icon = L.divIcon({ className: "", html: '<div class="fpin">' + esc(it.ic) + "</div>", iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -13] });
      var m = L.marker([it.lat, it.lon], { icon: icon, zIndexOffset: -200 }).addTo(foodLayer);
      m.bindPopup(popupHtml({ name: it.name, note: [it.area, (it.price || "")].filter(Boolean).join(" · ") + (it.desc ? "。" + it.desc : ""), photo: it.photo, back: "food-" + gi + "-" + ii }), { maxWidth: 260, minWidth: 240 });
      foodMarkers[gi + "-" + ii] = m;
    });
  });

  /* safety layer: zones from the safety post the user shared, shaded by 2026 NYPD data */
  var SAFE = {
    high: { color: "#d92d3a", weight: 1.5, fillColor: "#e5484d", fillOpacity: 0.3, label: "帖子说别去 · 数据也偏高" },
    mid: { color: "#e5484d", weight: 1.5, fillColor: "#e5484d", fillOpacity: 0.14, label: "帖子说别去 · 数据中等" },
    low: { color: "#e5484d", weight: 2.5, dashArray: "7 7", fillColor: "#e5484d", fillOpacity: 0.02, label: "帖子说别去 · 数据不支持" },
    warn: { color: "#e07b00", weight: 2.5, dashArray: "2 7", fillColor: "#f59f00", fillOpacity: 0.08, label: "要注意" }
  };
  var safeLayer = L.featureGroup();
  function safePopup(z) {
    var s = SAFE[z.level];
    return '<div class="pop"><div class="pb"><span class="pk" style="background:' + s.color + '">' + esc(s.label) + '</span><span class="pt">' + esc(z.name) + "</span>" +
      '<span class="pn">💬 ' + esc(z.post) + '</span><span class="pn">📊 ' + esc(z.data) + '</span><span class="pn">🐥 ' + esc(z.take) + "</span></div></div>";
  }
  (T.safety ? T.safety.zones : []).forEach(function (z) {
    var s = SAFE[z.level];
    var poly = L.polygon(z.rings, { color: s.color, weight: s.weight, dashArray: s.dashArray || null, fillColor: s.fillColor, fillOpacity: s.fillOpacity, lineJoin: "round" }).addTo(safeLayer);
    poly.bindPopup(safePopup(z), { maxWidth: 280, minWidth: 250 });
    poly.bindTooltip(esc(z.name), { sticky: true });
  });
  function safeToBack() { safeLayer.eachLayer(function (l) { l.bringToBack(); }); }

  /* back-to-plan buttons inside popups */
  mapEl.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button[data-back]");
    if (!b) return;
    var target = document.getElementById(b.getAttribute("data-back"));
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.remove("flash"); void target.offsetWidth; target.classList.add("flash");
    }
  });

  function toMap(after) {
    var top = mapEl.getBoundingClientRect().top + window.scrollY - navH() - 10;
    var far = Math.abs(window.scrollY - top) > 40;
    window.scrollTo({ top: top, behavior: "smooth" });
    setTimeout(after, far ? 450 : 0);
  }

  // Day 2 meals stay separate from the walking itinerary and its transfer indices.
  var mealLayer = L.layerGroup(), mealList = document.getElementById("mealList");
  var mealBar = document.getElementById("meals29");
  var meals = [
    ["07:45","早餐","Broadway Bagel","2658 Broadway",40.797415,-73.969181,"培根鸡蛋贝果配咖啡，吃完往东走去中央公园。","$8–12"],
    ["12:35","午餐","Los Tacos No.1 · Tribeca","136 Church St",40.714324,-74.008639,"烤猪肉、牛肉、鸡肉玉米饼。从 Oculus 向北走，和 Eataly 二选一。","$13–18"],
    ["12:35","午餐备选","Eataly Downtown","101 Liberty St · 4 World Trade Center",40.71032,-74.011925,"想在室内休息就来这里，选罗马式切片披萨或意式三明治。","按现场菜单"],
    ["14:45","加餐可选","Front Street Pizza","80 Front St, Brooklyn",40.702319,-73.989432,"拍完 DUMBO 经典机位再来，点一片披萨，接着走去旋转木马。","$5–8"],
    ["17:20","晚饭","潭头王记 · Shu Jiao Fu Zhou","295 Grand St",40.717411,-73.992083,"花生酱拌面配鱼丸汤或饺子，备点现金。","$8–12"],
    ["18:10","饮料待确认","蜜雪冰城 · Canal St","266 Canal St",40.718598,-74.001244,"原计划路口，尚未核实这家店是否营业。路过没看到就直接坐 R 线。","$5–7"],
    ["19:55","夜宵可选","The Halal Guys","W 53rd St & 6th Ave",40.76168,-73.9792,"看完圣诞树后往西北走，点鸡肉牛肉双拼饭，红酱少放。加餐请给后续行程多留 25 分钟。","$10–15"],
    ["晚间","饮料备选","蜜雪冰城 · 中城","805 8th Ave",40.761601,-73.987085,"若看完圣诞树从 50 St 提前返程，可绕到第八大道买饮料。","$5–7"]
  ];
  var mealPins = [];
  meals.forEach(function (item, i) {
    var n = i + 1, label = item[0] + " · " + item[1], xy = [item[4],item[5]];
    var optional = /选|确认/.test(item[1]);
    var badge = '<span class="mealBadge' + (optional ? ' alt' : '') + '">' + n + '</span>';
    var icon = L.divIcon({className:"mealMarker",html:badge,iconSize:[28,28],iconAnchor:[14,34],popupAnchor:[0,-32]});
    var url = "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=" + xy.join(",");
    var html = '<div class="pop"><div class="pb"><span class="pt">' + esc(label) + '</span><b>' + esc(item[2]) +
      '</b><span class="pn">' + esc(item[3]) + '</span><span class="pn">' + esc(item[6]) + '</span><span class="pn">预算 · ' +
      esc(item[7]) + '</span><a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">步行导航 ↗</a></div></div>';
    var m = L.marker(xy,{icon:icon,title:label+" "+item[2],zIndexOffset:1600}).bindPopup(html,{maxWidth:235,autoPanPadding:[24,30]}).addTo(mealLayer);
    mealPins.push({marker:m,xy:xy,line:L.polyline([],{color:"#96450c",weight:1.5,interactive:false}).addTo(mealLayer)});
    var b = el("button",{type:"button"},badge+'<span><small>'+esc(label)+'</small>'+esc(item[2])+'</span>');
    b.onclick = function(){
      if (foodBtn.getAttribute("aria-pressed") !== "true") foodBtn.click();
      toMap(function(){map.setView(xy,17,{animate:false});m.openPopup();});
    };
    mealList.appendChild(b);
  });
  function spreadMeals(){
    if (!map.hasLayer(mealLayer) || map.getZoom()==null) return;
    var used=[];
    mealPins.forEach(function(p){
      var original=map.latLngToLayerPoint(p.xy), pos=original;
      var offsets=[[0,0],[-32,0],[32,0],[0,34],[0,-34],[-40,32],[40,-32],[-64,0],[64,0]];
      for(var j=0;j<offsets.length;j++){
        pos=original.add(offsets[j]);
        if(!used.some(function(q){return q.distanceTo(pos)<31;})) break;
      }
      used.push(pos);
      var coord=j===0?p.xy:map.layerPointToLatLng(pos);
      p.marker.setLatLng(coord);
      p.line.setLatLngs(j===0?[]:[p.xy,coord]);
    });
  }
  map.on("zoomend",spreadMeals);
  function showMeals(){
    var visible = current === "all" || current === "d2";
    mealBar.hidden = mealList.hidden = !visible;
    if (visible && foodBtn.getAttribute("aria-pressed")==="true") mealLayer.addTo(map);
    else map.removeLayer(mealLayer);
    spreadMeals();
  }
  mealBar.querySelector("button").onclick=function(){
    show("d2",false);
    if(foodBtn.getAttribute("aria-pressed")!=="true")foodBtn.click();
    mealBar.scrollIntoView({block:"start"});
  };

  /* tabs */
  var tabs = document.getElementById("tabs"), tabBtns = [], current = "all";
  function addTab(id, label, color) {
    var b = el("button", { class: "tab", type: "button", "aria-pressed": "false", style: color ? "--c:" + color : "" }, '<span class="dot"></span>' + esc(label));
    b.dataset.id = id;
    b.addEventListener("click", function () { show(id, true); });
    tabs.appendChild(b); tabBtns.push(b);
  }
  addTab("all", "全部", "#2f2b3a");
  T.days.forEach(function (d) { addTab(d.id, d.date + " " + d.dow, d.color); });
  var foodBtn = el("button", { class: "tab food", type: "button", "aria-pressed": "true" }, "🍜 美食");
  foodBtn.addEventListener("click", function () {
    var on = foodBtn.getAttribute("aria-pressed") !== "true";
    foodBtn.setAttribute("aria-pressed", on ? "true" : "false");
    if (on) foodLayer.addTo(map); else map.removeLayer(foodLayer);
    showMeals();
  });
  tabs.appendChild(foodBtn);
  var legendSafe = document.getElementById("legend-safe");
  if (T.safety && legendSafe) {
    legendSafe.innerHTML = ["high", "mid", "low", "warn"].map(function (k) {
      var s = SAFE[k];
      var sw = k === "high" || k === "mid" ? "background:" + (k === "high" ? "rgba(229,72,77,.45)" : "rgba(229,72,77,.2)") + ";border:1.5px solid " + s.color : "border:2px " + (k === "low" ? "dashed" : "dotted") + " " + s.color + (k === "warn" ? ";background:rgba(245,159,0,.12)" : "");
      return '<span><b class="sw" style="' + sw + '"></b>' + esc(k === "warn" ? "要注意：人多易被偷 / 公园日落后" : s.label) + "</span>";
    }).join("") + '<span class="muted">点色块看数据和说明</span><span class="src">' + esc(T.safety.source) + "</span>";
    var safeBtn = el("button", { class: "tab safe", type: "button", "aria-pressed": "false" }, "⚠️ 安全");
    var setSafe = function (on) {
      safeBtn.setAttribute("aria-pressed", on ? "true" : "false");
      legendSafe.classList.toggle("on", on);
      if (on) { safeLayer.addTo(map); safeToBack(); } else map.removeLayer(safeLayer);
    };
    safeBtn.addEventListener("click", function () { setSafe(safeBtn.getAttribute("aria-pressed") !== "true"); });
    tabs.appendChild(safeBtn);
    setSafe(true);
  }

  document.getElementById("legend-days").innerHTML = T.days.map(function (d) { return '<span style="white-space:nowrap"><i style="border-top-color:' + d.color + '"></i>' + esc(d.date) + "</span>"; }).join(" ");

  function show(id, user) {
    current = id;
    showMeals();
    tabBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.id === id ? "true" : "false"); });
    T.days.forEach(function (d) {
      var on = id === "all" || id === d.id;
      if (on) layers[d.id].addTo(map); else map.removeLayer(layers[d.id]);
      if (map.hasLayer(safeLayer)) safeToBack();
      var card = document.getElementById("day-" + d.id);
      if (card) card.style.display = on ? "" : "none";
    });
    var b = id === "all" ? allBounds : boundsByDay[id];
    if (b && b.isValid()) map.fitBounds(b, { padding: [42, 42], maxZoom: 15 });
    if (user) {
      try { history.replaceState(null, "", id === "all" ? location.pathname : "#" + id); } catch (e) {}
      var first = document.getElementById(id === "all" ? "days" : "day-" + id);
      var bar = document.querySelector(".tabsbar");
      if (first && bar && bar.getBoundingClientRect().top <= navH() + 2) {
        window.scrollTo({ top: first.getBoundingClientRect().top + window.scrollY - navH() - bar.offsetHeight - 8, behavior: "smooth" });
      }
    }
  }

  /* day cards */
  var daysBox = document.getElementById("days");
  T.days.forEach(function (d, di) {
    var card = el("article", { class: "day", id: "day-" + d.id, style: "--c:" + d.color });
    card.appendChild(el("h3", null, '<span class="num">' + (di + 1) + "</span>" + esc(d.date + " " + d.dow + " · " + d.title)));
    if (d.theme) card.appendChild(el("p", { class: "theme" }, esc(d.theme)));
    if (d.img) card.appendChild(el("img", { class: "hero-img", src: d.img.src, alt: d.img.alt || "", loading: "lazy" }));
    var ol = el("ol", { class: "stops" });
    d.stops.forEach(function (s, i) {
      var p = s.photo && PH[s.photo];
      var li = el("li", { class: "stop", tabindex: "0", id: "stop-" + d.id + "-" + i });
      li.innerHTML = '<span class="time">' + esc(s.t) + '</span><span class="badge">' + (s.home ? "🏠" : LETTERS[i]) + '</span><span class="what"><b>' + esc(s.name) + "</b>" + (s.note ? '<span class="note">' + esc(s.note) + "</span>" : "") + (s.lat != null ? '<span class="go">🗺️ 看地图' + (p ? "和照片" : "") + "</span>" : "") + "</span>" + (p ? '<img class="thumb" src="' + esc(p.src) + '" alt="" loading="lazy">' : "<span></span>");
      function go() {
        if (s.lat == null) return;
        if (current !== "all" && current !== d.id) show(d.id, false);
        toMap(function () {
          map.flyTo([s.lat, s.lon], 15.5, { duration: 0.6 });
          var m = markersByDay[d.id][i];
          if (m) setTimeout(function () { m.openPopup(); }, 650);
        });
      }
      li.addEventListener("click", go);
      li.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
      ol.appendChild(li);
      var leg = d.legs && d.legs[i];
      if (leg && i < d.stops.length - 1) {
        var icon = { walk: "🚶", subway: "🚇", bus: "🚌", ferry: "⛴️", tram: "🚡" }[leg.mode] || "➜";
        var lg = el("li", { class: "leg " + (leg.mode === "walk" ? "walk" : "subway") });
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
    var box = el("div", { class: "nye" });
    box.appendChild(el("h2", null, '<span class="emo">🎆</span>' + esc(T.nye.title)));
    box.appendChild(el("p", { class: "sub" }, esc(T.nye.sub)));
    var ol2 = el("ol");
    T.nye.items.forEach(function (it) {
      ol2.appendChild(el("li", null, '<span class="t">' + esc(it.t) + '</span><span class="e">' + esc(it.e) + '</span><span class="d"><b>' + esc(it.title) + "</b><span>" + esc(it.desc) + "</span></span>"));
    });
    box.appendChild(ol2);
    (T.nye.notes || []).forEach(function (n) { box.appendChild(el("div", { class: "warn" }, n)); });
    document.getElementById("nye").appendChild(box);
  }

  /* fun */
  if (T.fun) {
    var fun = document.getElementById("fun");
    fun.appendChild(el("h2", null, '<span class="emo">🎡</span>' + esc(T.fun.title)));
    fun.appendChild(el("p", { class: "sub" }, esc(T.fun.intro)));
    (T.fun.groups || []).forEach(function (g) {
      fun.appendChild(el("h3", { style: "font-size:1.2rem;margin:24px 0 10px" }, esc(g.title)));
      if (g.intro) fun.appendChild(el("p", { class: "muted small", style: "margin:-4px 0 12px" }, esc(g.intro)));
      var grid = el("div", { class: "grid" });
      g.items.forEach(function (it) {
        var p = it.photo && PH[it.photo];
        var c = el("div", { class: "card" });
        c.innerHTML = (p ? '<img src="' + esc(p.src) + '" alt="" loading="lazy" style="border-radius:16px;aspect-ratio:16/9;object-fit:cover;width:100%;margin-bottom:4px">' : "") + '<div class="head"><span class="ic" style="--ic:' + (it.bg || "var(--soft)") + '">' + esc(it.ic) + "</span><div><h4>" + esc(it.name) + '</h4><div class="meta">' + esc(it.meta || "") + "</div></div></div><p>" + esc(it.desc) + '</p><div class="tags">' + tagsHtml(it.tags) + "</div>";
        grid.appendChild(c);
      });
      fun.appendChild(grid);
    });
  }

  /* food */
  if (T.food) {
    var food = document.getElementById("food");
    food.appendChild(el("h2", null, '<span class="emo">🍜</span>' + esc(T.food.title)));
    food.appendChild(el("p", { class: "sub" }, esc(T.food.intro)));
    T.food.groups.forEach(function (g, gi) {
      food.appendChild(el("h3", { style: "font-size:1.2rem;margin:26px 0 10px" }, esc(g.title)));
      if (g.intro) food.appendChild(el("p", { class: "muted small", style: "margin:-4px 0 12px" }, esc(g.intro)));
      var grid2 = el("div", { class: "grid" });
      g.items.forEach(function (it, ii) {
        var c = el("div", { class: "card", id: "food-" + gi + "-" + ii, style: it.lat != null ? "cursor:pointer" : "" });
        c.innerHTML = '<div class="head"><span class="ic" style="--ic:' + (it.bg || "var(--soft)") + '">' + esc(it.ic) + "</span><div><h4>" + esc(it.name) + '</h4><div class="meta">' + esc(it.area || "") + "</div></div></div><p>" + esc(it.desc) + '</p><div class="tags">' + tagsHtml(it.tags) + (it.lat != null ? '<span class="tag blue">🗺️ 地图</span>' : "") + "</div>";
        if (it.lat != null) c.addEventListener("click", function () {
          if (foodBtn.getAttribute("aria-pressed") !== "true") foodBtn.click();
          toMap(function () {
            map.flyTo([it.lat, it.lon], 16, { duration: 0.6 });
            var m = foodMarkers[gi + "-" + ii];
            if (m) setTimeout(function () { m.openPopup(); }, 650);
          });
        });
        grid2.appendChild(c);
      });
      food.appendChild(grid2);
    });
  }

  /* tips */
  if (T.tips) {
    var tips = document.getElementById("tips");
    tips.appendChild(el("h2", null, '<span class="emo">🧣</span>小贴士'));
    var grid3 = el("div", { class: "grid" });
    T.tips.forEach(function (it) {
      grid3.appendChild(el("div", { class: "card" }, '<div class="head"><span class="ic">' + esc(it.ic) + "</span><h4>" + esc(it.title) + "</h4></div><p>" + esc(it.text) + "</p>"));
    });
    tips.appendChild(grid3);
  }

  /* credits */
  var credits = document.getElementById("credits");
  var seen = {}, list = [];
  Object.keys(PH).forEach(function (k) {
    var p = PH[k]; if (!p) return;
    var key = (p.artist || "") + "|" + (p.license || "");
    if (seen[key]) return; seen[key] = 1;
    list.push(esc(p.artist || "Wikimedia Commons") + (p.license ? "（" + esc(p.license) + "）" : ""));
  });
  credits.innerHTML = (T.credits || "") + (list.length ? "<br>照片来自 Wikimedia Commons，作者：" + list.join("、") : "");

  /* initial view */
  var start = (location.hash || "").slice(1);
  var startId = start === "day-d5" ? "d5" : start === "meals29" ? "d2" : layers[start] ? start : "all";
  show(startId, false);
  window.addEventListener("load", function () { setNavVar(); map.invalidateSize(); if(location.hash==="#meals29" && !mapEl.querySelector(".leaflet-popup")) mealBar.scrollIntoView(); });
})();

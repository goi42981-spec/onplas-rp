/* Onplas — пиксельные карты, часть 3: прогулка.
   Вместо картинки карты на странице «Локации» появляется живая ночная карта:
   её можно двигать и приближать, по улицам ходит персонаж (человек, вампир или
   оборотень). Дошёл до места — открывается его фото и описание, те же, что и раньше.
   Старые метки сайта остаются в коде страницы (невидимыми): через них карта
   открывает описание, поэтому счётчик «изучено», список мест и переключатель
   Север/Запад работают как прежде. Убрать карту — удалить подключение этих
   трёх файлов в index.html. */
(() => {
  "use strict";
  const PW = window.OnplasPixelWorlds;
  if (!PW || !PW.defs.north) return;

  const IMG = "/onplas-rp/images/";
  const PHOTOS = {
    "Мэрия": "location-mayor.webp", "Полицейский участок": "location-police.webp",
    "Бар «Смена»": "location-bar-shmena.webp", "Склад": "location-warehouse.webp",
    "Круглосуточная закусочная": "location-diner.webp", "Жилой район": "location-residential-street.webp",
    "Городской парк": "location-park.webp", "Клиника": "location-clinic.webp",
    "Ведьмина лавка": "location-witch-shop-updated.webp", "Лес": "location-forest.webp",
    "Водопад": "location-waterfall.webp", "Мотель": "location-motel.webp",
    "Дома в лесу": "location-forest-houses.webp", "Радиоузел": "location-radio-uzel.webp",
    "Заброшенный санаторий": "location-sanatoriy.webp", "Казино": "location-west-casino.webp",
    "Церковь": "location-west-church.webp", "Банкетный зал": "location-west-banquet.webp",
    "Кинотеатр": "location-west-cinema.webp", "Библиотека": "location-west-library.webp",
    "Клуб для взрослых": "location-west-club.webp",
  };
  const CHARS = [
    { id: "human", name: "Человек", glow: [255, 196, 110] },
  ];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const MAP_IMG = '#root img[src*="onpas-map"], #root img[src*="map-west"]';
  const PX_FONT = '"PxmFixK", "Pixelify Sans", "Cormorant Garamond", monospace';
  // подписи — шрифтом самого сайта: читаются легко и не рябят
  const UI_FONT = '"Cormorant Garamond", "Times New Roman", serif';

  /* ---------- миры и спрайты (строятся один раз) ---------- */
  const worlds = {};
  const getWorld = (key) => worlds[key] || (worlds[key] = PW.buildWorld(PW.defs[key]));
  const sheets = {};
  const getSheet = (id) => sheets[id] || (sheets[id] = PW.makeCharSheet(id));

  function makeGlow(rgb, size) {
    // мягкое пятно света без пиксельного дизеринга
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    const r = size / 2;
    const gr = g.createRadialGradient(r, r, 0, r, r, r);
    const col = (a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
    gr.addColorStop(0, col(0.5)); gr.addColorStop(0.35, col(0.24)); gr.addColorStop(0.7, col(0.06)); gr.addColorStop(1, col(0));
    g.fillStyle = gr;
    g.setTransform(1, 0, 0, 1 / 1.15, 0, r - r / 1.15);
    g.fillRect(0, 0, size, size * 1.15);
    return c;
  }
  const glowCache = {};
  const glow = (rgb, size = 64) => {
    const k = rgb.join(",") + size;
    return glowCache[k] || (glowCache[k] = makeGlow(rgb, size));
  };

  function makeFog() {
    // редкая дымка: крупные мягкие пятна, рисуются со сглаживанием
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const img = g.createImageData(64, 64);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        // бесшовно: шум по тору
        const a = (x / 64) * 6.283, b = (y / 64) * 6.283;
        const v = PW.vnoise(3 + Math.cos(a) * 2.2, 3 + Math.sin(a) * 2.2 + Math.cos(b) * 2.2, 77) * 0.5 + PW.vnoise(9 + Math.sin(b) * 2.2, 9 + Math.cos(a + b) * 1.6, 78) * 0.5;
        const o = (y * 64 + x) * 4;
        img.data[o] = 150; img.data[o + 1] = 140; img.data[o + 2] = 175;
        img.data[o + 3] = Math.max(0, Math.min(1, (v - 0.45) * 2.2)) * 120;
      }
    g.putImageData(img, 0, 0);
    return c;
  }
  let fogTex = null;

  /* ---------- поиск пути (A*) ---------- */
  function footOk(world, x, y) {
    return world.costAt(x, y) > 0 && world.costAt(x - 2.5, y) > 0 && world.costAt(x + 2.5, y) > 0 && world.costAt(x, y - 2) > 0;
  }
  // на улице глаза держатся в паре шагов от стен — камера не влезает в фасад
  function clearance(world, x, y) {
    for (const r of [1.4, 2.3, 3.2])
      for (let a = 0; a < 12; a++) if (world.costAt(x + Math.cos(a * 0.5236) * r, y + Math.sin(a * 0.5236) * r) <= 0) return r - 0.5;
    return 3.2;
  }
  function nearestWalkable(world, x, y) {
    if (footOk(world, x, y)) return { x, y };
    for (let r = 2; r < 90; r += 2)
      for (let a = 0; a < 24; a++) {
        const px = x + Math.cos((a / 24) * 6.283) * r, py = y + Math.sin((a / 24) * 6.283) * r;
        if (footOk(world, px, py)) return { x: px, y: py };
      }
    return null;
  }
  function lineClear(world, ax, ay, bx, by) {
    const d = Math.hypot(bx - ax, by - ay);
    const n = Math.ceil(d);
    let roadish = 0;
    for (let i = 1; i < n; i++) {
      const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n;
      if (!footOk(world, x, y)) return false;
      if (world.costAt(x, y) > 1.5) roadish++;
    }
    // не срезать длинные куски по траве, если путь шёл по улицам
    return roadish < 28 || roadish / n < 0.2;
  }
  // Сетка для поиска пути: клетка проходима, только если в её центре помещается персонаж
  function walkGrid(world) {
    if (world.walkCost) return world.walkCost;
    const { gw, gh, CELL } = world;
    const c = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++)
      for (let gx = 0; gx < gw; gx++) {
        const x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
        c[gy * gw + gx] = footOk(world, x, y) ? world.costAt(x, y) : 0;
      }
    return (world.walkCost = c);
  }
  function findPath(world, sx, sy, tx, ty) {
    const { gw, gh, CELL } = world;
    const cost = walkGrid(world);
    const end = nearestWalkable(world, tx, ty);
    if (!end) return null;
    const ci = (x, y) => Math.max(0, Math.min(gh - 1, Math.floor(y / CELL))) * gw + Math.max(0, Math.min(gw - 1, Math.floor(x / CELL)));
    let start = ci(sx, sy), goal = ci(end.x, end.y);
    const okCell = (i) => cost[i] > 0;
    const fixCell = (i) => {
      if (okCell(i)) return i;
      const x0 = i % gw, y0 = (i / gw) | 0;
      for (let r = 1; r < 8; r++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const x = x0 + dx, y = y0 + dy;
            if (x >= 0 && y >= 0 && x < gw && y < gh && okCell(y * gw + x)) return y * gw + x;
          }
      return i;
    };
    start = fixCell(start); goal = fixCell(goal);
    const N = gw * gh;
    // Тонкие стены (перила моста) могут пройти между центрами клеток: шаг
    // засчитывается, только если по прямой между центрами персонаж проходит.
    const edges = world.walkEdges || (world.walkEdges = new Uint8Array(N * 9));
    const stepClear = (cx, cy, dx, dy) => {
      const k = (cy * gw + cx) * 9 + (dy + 1) * 3 + (dx + 1);
      if (edges[k]) return edges[k] === 1;
      const ax = cx * CELL + CELL / 2, ay = cy * CELL + CELL / 2, bx = ax + dx * CELL, by = ay + dy * CELL;
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);
      let ok = true;
      for (let s = 1; s < n && ok; s++) ok = footOk(world, ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n);
      edges[k] = ok ? 1 : 2;
      return ok;
    };
    const g = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heap = [], hf = [];
    const push = (i, f) => {
      heap.push(i); hf.push(f);
      let c = heap.length - 1;
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (hf[p] <= hf[c]) break;
        [heap[p], heap[c]] = [heap[c], heap[p]]; [hf[p], hf[c]] = [hf[c], hf[p]];
        c = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const li = heap.pop(), lf = hf.pop();
      if (heap.length) {
        heap[0] = li; hf[0] = lf;
        let c = 0;
        for (;;) {
          const l = c * 2 + 1, r = l + 1;
          let m = c;
          if (l < heap.length && hf[l] < hf[m]) m = l;
          if (r < heap.length && hf[r] < hf[m]) m = r;
          if (m === c) break;
          [heap[m], heap[c]] = [heap[c], heap[m]]; [hf[m], hf[c]] = [hf[c], hf[m]];
          c = m;
        }
      }
      return top;
    };
    const gx = goal % gw, gy = (goal / gw) | 0;
    const h = (i) => {
      const dx = Math.abs((i % gw) - gx), dy = Math.abs(((i / gw) | 0) - gy);
      return dx + dy + (1.414 - 2) * Math.min(dx, dy);
    };
    g[start] = 0;
    push(start, h(start));
    let found = false, iter = 0;
    while (heap.length && iter++ < 120000) {
      const cur = pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % gw, cy = (cur / gw) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const ni = ny * gw + nx;
          if (!okCell(ni) || closed[ni]) continue;
          if (dx && dy && (!okCell(cy * gw + nx) || !okCell(ny * gw + cx))) continue;
          if (!stepClear(cx, cy, dx, dy)) continue;
          const step = (dx && dy ? 1.414 : 1) * (cost[ni] + cost[cur]) * 0.5;
          const ng = g[cur] + step;
          if (ng < g[ni]) { g[ni] = ng; came[ni] = cur; push(ni, ng + h(ni)); }
        }
    }
    if (!found) return null;
    const cells = [];
    for (let i = goal; i !== -1 && i !== start; i = came[i]) cells.push(i);
    cells.reverse();
    const pts = cells.map((i) => ({ x: (i % gw) * CELL + CELL / 2, y: ((i / gw) | 0) * CELL + CELL / 2 }));
    pts.push(end);
    // сглаживание: прямые отрезки там, где можно пройти
    const out = [];
    let ax = sx, ay = sy, k = 0;
    while (k < pts.length) {
      let far = k;
      for (let j = Math.min(pts.length - 1, k + 40); j > k; j--)
        if (lineClear(world, ax, ay, pts[j].x, pts[j].y)) { far = j; break; }
      out.push(pts[far]);
      ax = pts[far].x; ay = pts[far].y;
      k = far + 1;
    }
    return out;
  }

  /* ================= интерфейс ================= */
  let host = null, mapImg = null, G = null;

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function buildUI() {
    const root = el("div", "pxm");
    root.classList.add("pxm-view");
    root.tabIndex = 0;
    root.setAttribute("role", "application");
    root.setAttribute("aria-label", "Пиксельная карта. Нажмите на место, чтобы открыть его. Кнопка «Гулять» включает прогулку.");
    root.innerHTML = `
      <canvas class="pxm-cv"></canvas>
      <div class="pxm-vignette"></div>
      <div class="pxm-plate"><span class="pxm-plate-k"></span><span class="pxm-plate-near"></span></div>
      <div class="pxm-tools">
        <button type="button" data-a="in" title="Приблизить" aria-label="Приблизить">+</button>
        <button type="button" data-a="out" title="Отдалить" aria-label="Отдалить">−</button>
        <button type="button" data-a="me" title="К персонажу" aria-label="К персонажу"><i class="pxm-i-me"></i></button>
        <button type="button" data-a="full" title="Во весь экран" aria-label="Во весь экран"><i class="pxm-i-full"></i></button>
        <button type="button" data-a="help" class="pxm-tool-help" title="Управление" aria-label="Управление">?</button>
        <button type="button" data-a="map" class="pxm-tool-map" title="Вернуться к карте (Esc)" aria-label="Вернуться к карте"><i class="pxm-i-map"></i></button>
      </div>
      <button type="button" class="pxm-dive" title="Включить прогулку: персонаж пойдёт по карте"><i class="pxm-i-eye"></i><span>Гулять</span></button>
      <button type="button" class="pxm-look" title="Вернуться к обычной карте: смотреть и нажимать на места">Просто смотреть</button>
      <div class="pxm-mini-wrap"><canvas class="pxm-mini"></canvas></div>
      <div class="pxm-hint"></div>
      <div class="pxm-joy" aria-hidden="true"><div class="pxm-joy-knob"></div></div>
      <div class="pxm-card" hidden>
        <div class="pxm-card-ph"><canvas></canvas></div>
        <div class="pxm-card-body">
          <div class="pxm-card-k">Место</div>
          <div class="pxm-card-t"><span class="pxm-card-n"></span><b></b></div>
          <div class="pxm-card-btns"><button type="button" class="pxm-card-more"></button><button type="button" class="pxm-card-street">Взгляд на улицу</button></div>
        </div>
        <button type="button" class="pxm-card-x" aria-label="Закрыть">×</button>
      </div>
      <div class="pxm-toast"></div>
      <div class="pxm-loading"><div class="pxm-loading-moon"></div><span>Рисуем карту…</span></div>`;
    return root;
  }

  function q(sel) { return G.root.querySelector(sel); }

  /* ---------- связь со старыми метками сайта ---------- */
  function markers() {
    return host ? Array.from(host.querySelectorAll(":scope > button[aria-label]")) : [];
  }
  function markerFor(name) {
    return markers().find((b) => b.getAttribute("aria-label") === name);
  }
  function activeMarkerName() {
    // у выбранной метки сайт рисует красный градиент (#ff5468 → rgb(255, 84, 104))
    const m = markers().find((b) => b.style.display !== "none" &&
      Array.from(b.querySelectorAll("span")).some((s) => /255,\s*84,\s*104|#ff5468/i.test(s.getAttribute("style") || "")));
    return m ? m.getAttribute("aria-label") : null;
  }
  function markerNumber(name) {
    const m = markerFor(name);
    if (!m) return "";
    const s = Array.from(m.querySelectorAll("span")).find((x) => !x.children.length && /^\d+$/.test(x.textContent.trim()));
    return s ? s.textContent.trim() : "";
  }
  function seenByBundle(m) {
    return !!m.querySelector('span[class*="h-[7px]"]');
  }

  /* ---------- состояние ---------- */
  function createGame(root) {
    return {
      root, cv: root.querySelector(".pxm-cv"), ctx: root.querySelector(".pxm-cv").getContext("2d"),
      mini: root.querySelector(".pxm-mini"), world: null, key: null,
      cw: 300, ch: 300, dpr: 1,
      cam: { x: 0, y: 0, z: 2 }, follow: false, view: true, tween: null,
      player: { x: 0, y: 0, dir: 0, frame: 0, anim: 0, moving: false, path: null, run: false, stuck: 0 },
      char: "human", // всегда человек с фонарём — выбора персонажа нет
      fovK: 1, fovNow: 1.1, yawVel: 0, lookedOnPath: false, mouse: null,
      keys: new Set(), joy: { on: false, x: 0, y: 0, id: null },
      pointers: new Map(), drag: null, pinch: null, hover: null,
      target: null, inside: null, lastActive: null, nums: {}, seen: {}, hidden: {}, pollT: 0,
      t: 0, last: 0, visible: false, introDone: false, hintOff: false, raf: 0,
      cars: [], bats: null, batT: 4 + Math.random() * 6, cardFor: null,
      locked: false, unlockedAt: 0, snap: null,
      mode: "map", yaw: -Math.PI / 2, pitch: 0, look: null, street: null, diveAt: 0, revealAt: 0, walkPh: 0, faceLoc: null,
    };
  }

  /* ---------- размеры ---------- */
  function resize() {
    const r = G.root.getBoundingClientRect();
    G.cw = Math.max(50, r.width); G.ch = Math.max(50, r.height);
    // на щадящем уровне (perf.js) холст карты чуть меньше по плотности — пиксель-арту это не вредит
    const perf = window.OnplasPerf;
    G.dpr = Math.min(perf && perf.level > 1 ? 1.25 : 2, window.devicePixelRatio || 1);
    G.cv.width = Math.round(G.cw * G.dpr); G.cv.height = Math.round(G.ch * G.dpr);
    G.cv.style.width = G.cw + "px"; G.cv.style.height = G.ch + "px";
    clampCam();
  }
  const zFit = () => (G.world ? Math.min(G.cw / G.world.W, G.ch / G.world.H) : 1);
  const zMin = () => (G.world ? Math.max(G.cw / G.world.W, G.ch / G.world.H) : 1); // без пустых полос
  const zMax = () => 6;
  const zDefault = () => Math.max(Math.ceil(zFit() * 1.6), G.cw < 560 ? 2 : 3);
  // целый масштаб — каждый пиксель карты одного размера, картинка не рябит
  const zStepIn = (z) => Math.min(zMax(), Math.max(2, Math.floor(z + 0.01) + 1));
  const zStepOut = (z) => { const n = Math.ceil(z - 0.01) - 1; return n < 2 ? zMin() : Math.max(zMin(), n); };
  function clampCam() {
    if (!G.world) return;
    if (G.view) {
      G.cam.x = G.world.W / 2; G.cam.y = G.world.H / 2;
      G.cam.z = zFit(); G.tween = null; G.snap = null; G.follow = false;
      return;
    }
    const z = (G.cam.z = Math.max(zMin(), Math.min(zMax(), G.cam.z)));
    const hw = G.cw / z / 2, hh = G.ch / z / 2;
    const W = G.world.W, H = G.world.H;
    G.cam.x = hw * 2 >= W ? W / 2 : Math.max(hw, Math.min(W - hw, G.cam.x));
    G.cam.y = hh * 2 >= H ? H / 2 : Math.max(hh, Math.min(H - hh, G.cam.y));
  }
  const toWorld = (sx, sy) => ({ x: G.cam.x + (sx - G.cw / 2) / G.cam.z, y: G.cam.y + (sy - G.ch / 2) / G.cam.z });
  const toScreen = (wx, wy) => ({ x: (wx - G.cam.x) * G.cam.z + G.cw / 2, y: (wy - G.cam.y) * G.cam.z + G.ch / 2 });

  function tweenTo(x, y, z, dur) {
    G.tween = { fx: G.cam.x, fy: G.cam.y, fz: G.cam.z, tx: x, ty: y, tz: z, t0: G.t, dur: reduceMotion ? 0.01 : dur };
  }
  function zoomAt(factor, sx, sy) {
    if (G.view) return;
    G.tween = null;
    const before = toWorld(sx, sy);
    G.cam.z = Math.max(zMin(), Math.min(zMax(), G.cam.z * factor));
    const after = toWorld(sx, sy);
    G.cam.x += before.x - after.x; G.cam.y += before.y - after.y;
    if (G.follow && factor > 1) { /* при приближении держим персонажа */ }
    clampCam();
  }

  /* ---------- мир ---------- */
  function currentKey() {
    const src = mapImg ? mapImg.getAttribute("src") || "" : "";
    return src.includes("map-west") ? "west" : "north";
  }
  function setWorld(key, first) {
    const loading = q(".pxm-loading");
    loading.classList.add("on");
    G.key = key;
    const go = () => {
      G.world = getWorld(key);
      if (G.key !== key) return;
      loading.classList.remove("on");
      const w = G.world;
      // персонаж — у выбранного места, иначе у въезда
      const act = activeMarkerName();
      const at = w.locs.find((l) => l.name === act);
      const p = at || w.spawn;
      Object.assign(G.player, { x: p.x, y: p.y + 2, path: null, dir: 0, moving: false });
      // с места появления карточку не открываем — только когда персонаж дойдёт
      const startNear = w.locs.reduce((b, l) => (Math.hypot(l.x - p.x, l.y - p.y) < (b ? Math.hypot(b.x - p.x, b.y - p.y) : 30) ? l : b), null);
      G.inside = at ? at.name : startNear ? startNear.name : null;
      G.lastActive = act;
      G.target = null;
      hideCard(true);
      setupCars();
      drawMiniBase();
      if (G.mode === "street") { window.OnplasStreet.prepare(w); G.revealAt = G.t; }
      q(".pxm-plate-k").textContent = key === "west" ? "Запад" : "Север";
      resize();
      if (first && !G.introDone) {
        G.cam.z = zMin(); G.cam.x = w.W / 2; G.cam.y = w.H / 2;
        clampCam();
        if (G.visible) startIntro();
      } else {
        G.cam.z = zMin();
        G.cam.x = w.W / 2; G.cam.y = w.H / 2;
        clampCam();
        if (!G.view) { tweenTo(G.player.x, G.player.y, zDefault(), 1.4); G.follow = true; }
      }
      // второй мир — заранее, когда браузер свободен
      const other = key === "west" ? "north" : "west";
      if (!worlds[other]) (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => getWorld(other), { timeout: 4000 });
    };
    if (worlds[key]) go();
    else setTimeout(go, 40);
  }
  function startIntro() {
    if (G.introDone || !G.world) return;
    G.introDone = true;
    // в режиме «смотреть» карта открывается целиком, без наезда на персонажа
    if (G.view) { G.follow = false; return; }
    G.follow = true;
    setTimeout(() => tweenTo(G.player.x, G.player.y, zDefault(), 1.9), reduceMotion ? 0 : 500);
  }

  function setupCars() {
    // Routes still describe the roads; neither map spawns moving traffic.
    G.cars = [];
  }

  /* ---------- мини-карта ---------- */
  let miniBase = null;
  function drawMiniBase() {
    const w = G.world;
    const mw = 156, mh = Math.round((156 * w.H) / w.W);
    G.mini.width = mw * 2; G.mini.height = mh * 2;
    G.mini.style.width = mw + "px"; G.mini.style.height = mh + "px";
    miniBase = document.createElement("canvas");
    miniBase.width = mw * 2; miniBase.height = mh * 2;
    const g = miniBase.getContext("2d");
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(w.canvas, 0, 0, mw * 2, mh * 2);
  }
  function drawMini() {
    if (!miniBase) return;
    const g = G.mini.getContext("2d");
    const w = G.world, s = G.mini.width / w.W;
    g.drawImage(miniBase, 0, 0);
    // видимая область
    const vw = G.cw / G.cam.z, vh = G.ch / G.cam.z;
    g.strokeStyle = G.mode === "street" ? "rgba(0,0,0,0)" : "rgba(255,211,216,0.9)";
    g.lineWidth = 2;
    g.strokeRect(Math.round((G.cam.x - vw / 2) * s) + 1, Math.round((G.cam.y - vh / 2) * s) + 1, Math.round(vw * s) - 2, Math.round(vh * s) - 2);
    for (const l of w.locs) {
      if (G.hidden[l.name]) continue;
      g.fillStyle = l.name === G.lastActive ? "#ff3b54" : "#ffd6da";
      g.fillRect(Math.round(l.x * s) - 2, Math.round(l.y * s) - 2, 4, 4);
    }
    if (G.mode === "street") {
      // конус взгляда
      g.fillStyle = "rgba(255,211,216,0.28)";
      g.beginPath();
      g.moveTo(G.player.x * s, G.player.y * s);
      g.arc(G.player.x * s, G.player.y * s, 26, G.yaw - 0.55, G.yaw + 0.55);
      g.closePath();
      g.fill();
    }
    const blink = Math.sin(G.t * 6) > 0;
    g.fillStyle = blink ? "#ffffff" : "#ffcf7a";
    g.fillRect(Math.round(G.player.x * s) - 3, Math.round(G.player.y * s) - 3, 6, 6);
  }

  /* ---------- карточка места («как в Street View») ---------- */
  let revealTimer = 0;
  function showCard(loc) {
    const card = q(".pxm-card");
    G.cardFor = loc.name;
    card.querySelector("b").textContent = loc.name;
    card.querySelector(".pxm-card-n").textContent = G.nums[loc.name] || markerNumber(loc.name) || "";
    card.querySelector(".pxm-card-more").textContent = isStacked() ? "Описание ниже ↓" : "Описание рядом →";
    card.hidden = false;
    card.classList.remove("on");
    void card.offsetWidth;
    card.classList.add("on");
    const cv = card.querySelector("canvas");
    const cw = cv.clientWidth || 140, ch = cv.clientHeight || 96;
    cv.width = Math.round(cw * G.dpr); cv.height = Math.round(ch * G.dpr);
    const g = cv.getContext("2d");
    g.fillStyle = "#0b0710"; g.fillRect(0, 0, cv.width, cv.height);
    const im = new Image();
    im.decoding = "async";
    im.src = IMG + (PHOTOS[loc.name] || "");
    clearInterval(revealTimer);
    im.onload = () => {
      if (G.cardFor !== loc.name) return;
      const steps = reduceMotion ? [1] : [48, 28, 16, 9, 5, 3, 1];
      let i = 0;
      const small = document.createElement("canvas");
      const sg = small.getContext("2d");
      const drawStep = () => {
        const px = steps[i] * G.dpr;
        const sw = Math.max(1, Math.round(cv.width / px)), sh = Math.max(1, Math.round(cv.height / px));
        small.width = sw; small.height = sh;
        // обрезка «cover»
        const r = Math.max(sw / im.width, sh / im.height);
        const dw = im.width * r, dh = im.height * r;
        sg.imageSmoothingEnabled = true;
        sg.drawImage(im, (sw - dw) / 2, (sh - dh) / 2, dw, dh);
        g.imageSmoothingEnabled = steps[i] === 1;
        g.clearRect(0, 0, cv.width, cv.height);
        g.drawImage(small, 0, 0, cv.width, cv.height);
        if (steps[i] === 1) {
          // финальный кадр — в полном качестве
          const R = Math.max(cv.width / im.width, cv.height / im.height);
          g.drawImage(im, (cv.width - im.width * R) / 2, (cv.height - im.height * R) / 2, im.width * R, im.height * R);
        }
        i++;
        if (i >= steps.length) clearInterval(revealTimer);
      };
      drawStep();
      if (i < steps.length) revealTimer = setInterval(drawStep, 85);
    };
  }
  function hideCard(instant) {
    const card = q(".pxm-card");
    G.cardFor = null;
    if (instant) { card.hidden = true; card.classList.remove("on"); return; }
    card.classList.remove("on");
    setTimeout(() => { if (!G.cardFor) card.hidden = true; }, 260);
  }
  function isStacked() {
    const grid = host && host.closest(".grid");
    if (!grid || grid.children.length < 2) return true;
    const a = grid.children[0].getBoundingClientRect(), b = grid.children[1].getBoundingClientRect();
    return b.top > a.top + 40;
  }
  function detailPanel() {
    const grid = host && host.closest(".grid");
    return grid ? grid.children[1] : null;
  }

  /* ---------- место открыто ---------- */
  // Сайт после выбора места прокручивает страницу к описанию. Когда место открыл
  // сам персонаж, страницу не дёргаем: фото уже видно в карточке на карте.
  let quietScroll = 0;
  const nativeScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (...args) {
    if (quietScroll > performance.now() && host && this === detailPanel()) return;
    return nativeScrollIntoView.apply(this, args);
  };
  function openLoc(loc) {
    const m = markerFor(loc.name);
    if (m) {
      G.lastActive = loc.name;
      quietScroll = performance.now() + 400;
      m.click();
    }
    G.seen[loc.name] = true;
    if (G.mode === "street") G.faceLoc = loc;
    showCard(loc);
    burst(loc.x, loc.y);
  }
  let bursts = [];
  function burst(x, y) {
    if (reduceMotion) return;
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.283, s = 20 + Math.random() * 40;
      bursts.push({ x, y: y - 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 25, life: 0.6 + Math.random() * 0.5, t: 0, c: i % 3 ? "#ff3b54" : "#ffd3d8" });
    }
  }

  /* ---------- два режима карты: «смотреть» (сначала) и «гулять» ---------- */
  function setView(on, quiet) {
    G.view = !!on;
    G.root.classList.toggle("pxm-view", G.view);
    const d = q(".pxm-dive");
    d.querySelector("span").textContent = G.view ? "Гулять" : "На улицу";
    d.title = G.view ? "Включить прогулку: персонаж пойдёт по карте" : "Спуститься на улицу и идти от первого лица (M)";
    q(".pxm-card-k").textContent = G.view ? "Место" : "Вы на месте";
    G.keys.clear();
    const p = G.player, w = G.world;
    if (G.view) {
      p.path = null; p.moving = false; G.target = null; G.goingTo = null; G.follow = false;
      G.joy.on = false; G.joy.x = G.joy.y = 0;
      G.pointers.clear(); G.drag = G.pinch = null;
      clampCam();
    } else if (w) {
      // прогулка начинается у открытого места
      const at = G.cardFor && w.locs.find((l) => l.name === G.cardFor);
      if (at) { Object.assign(p, { x: at.x, y: at.y + 2, path: null, moving: false }); G.inside = at.name; }
      G.follow = true;
      if (!quiet) tweenTo(p.x, p.y, Math.max(G.cam.z, zDefault()), reduceMotion ? 0.01 : 0.7);
    }
    if (!quiet) { G.hintOff = false; hint(true); }
  }
  // «смотреть»: место открывается сразу, никто никуда не идёт
  function viewLoc(loc, pan) {
    G.follow = false;
    openLoc(loc);
    // Selecting from the list must not move the overview either.
  }

  function travelTo(x, y, isLoc) {
    const w = G.world;
    // по пути к выбранному месту другие места не открываются — только цель
    const dest = isLoc ? w.locs.find((q) => Math.hypot(q.x - x, q.y - y) < 1) : null;
    G.goingTo = dest || null;
    if (dest && G.mode === "street") { const v = viewpoint(dest); x = v.x; y = v.y; G.faceLoc = null; }
    const path = findPath(w, G.player.x, G.player.y, x, y);
    if (!path || !path.length) { toast("Туда не пройти"); return false; }
    G.player.path = path;
    G.lookedOnPath = false;
    let len = 0, px = G.player.x, py = G.player.y;
    path.forEach((p) => { len += Math.hypot(p.x - px, p.y - py); px = p.x; py = p.y; });
    G.player.run = len > (G.mode === "street" ? 110 : 260);
    // длинный обход (через мост) на улице — быстрее, чтобы дорога не тянулась минуту
    G.player.far = G.mode === "street" && len > 500;
    G.player.stuck = 0;
    G.player.repathed = false;
    G.target = { x: path[path.length - 1].x, y: path[path.length - 1].y, t: G.t, loc: isLoc };
    G.follow = true;
    hint(false);
    return true;
  }

  /* ---------- подсказки ---------- */
  let toastTimer = 0;
  function toast(text) {
    const t = q(".pxm-toast");
    t.textContent = text;
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("on"), 1600);
  }
  // подсказка — небольшая карточка под плашкой, сама прячется
  let hintTimer = 0;
  const row = (k, v) => `<span class="pxm-hint-r"><kbd>${k}</kbd><em>${v}</em></span>`;
  function hint(show) {
    const h = q(".pxm-hint");
    if (show) {
      let rows;
      if (G.mode === "street") rows = coarse
        ? [row("тяните", "осмотреться"), row("касание", "идти к точке или метке"), row("джойстик", "идти"), row("два пальца", "приблизить")]
        : [row("щелчок", "мышь становится взглядом"), row("W A S D", "идти · Shift — бегом"), row("клик", "идти туда, куда смотрите"), row("колесо", "приблизить"), row("Esc", "отпустить мышь · M — карта")];
      else if (G.view) rows = coarse
        ? [row("касание", "открыть место"), row("карта", "целиком · без перемещения")]
        : [row("клик", "открыть место"), row("карта", "целиком · без перемещения"), row("F", "во весь экран")];
      else rows = coarse
        ? [row("касание", "персонаж дойдёт сам"), row("джойстик", "идти"), row("два пальца", "масштаб")]
        : [row("W A S D", "идти · Shift — бегом"), row("клик", "дойти до места"), row("колесо", "масштаб"), row("M", "на улицу"), row("F", "во весь экран")];
      h.innerHTML = rows.join("");
      h.classList.add("on");
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => h.classList.remove("on"), 9000);
    } else if (!G.hintOff) {
      G.hintOff = true;
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => h.classList.remove("on"), 2500);
    }
  }

  /* ---------- шаг игры ---------- */
  function update(dt) {
    const p = G.player, w = G.world;
    const K = G.keys;
    if (G.mode === "street") moveStreet(dt);
    else {
    let ix = 0, iy = 0;
    if (K.has("ArrowLeft") || K.has("KeyA")) ix -= 1;
    if (K.has("ArrowRight") || K.has("KeyD")) ix += 1;
    if (K.has("ArrowUp") || K.has("KeyW")) iy -= 1;
    if (K.has("ArrowDown") || K.has("KeyS")) iy += 1;
    if (G.joy.on) { ix += G.joy.x; iy += G.joy.y; }
    const manual = Math.abs(ix) > 0.15 || Math.abs(iy) > 0.15;
    let vx = 0, vy = 0;
    const terrain = w.costAt(p.x, p.y);
    const slow = terrain > 1.6 ? 0.82 : 1;
    if (manual) {
      p.path = null; G.target = null; G.goingTo = null;
      const l = Math.hypot(ix, iy);
      const run = K.has("ShiftLeft") || K.has("ShiftRight") || (G.joy.on && l > 0.92);
      const sp = (run ? 92 : 50) * slow * Math.min(1, l);
      vx = (ix / l) * sp; vy = (iy / l) * sp;
      G.follow = true; G.tween = null;
      hint(false);
    } else if (p.path && p.path.length) {
      const n = p.path[0];
      const dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy);
      const sp = (p.run ? 96 : 52) * slow;
      if (d < 2) {
        // встаём точно в точку маршрута: следующий отрезок проверен именно от неё
        if (footOk(w, n.x, n.y)) { p.x = n.x; p.y = n.y; }
        p.path.shift();
        if (!p.path.length) { p.path = null; G.target = null; }
      }
      else { vx = (dx / d) * sp; vy = (dy / d) * sp; }
    }
    p.moving = false;
    if (vx || vy) {
      const ox = p.x, oy = p.y;
      const nx = p.x + vx * dt, ny = p.y + vy * dt;
      if (footOk(w, nx, ny)) { p.x = nx; p.y = ny; }
      else if (footOk(w, nx, p.y)) p.x = nx;
      else if (footOk(w, p.x, ny)) p.y = ny;
      const moved = Math.hypot(p.x - ox, p.y - oy);
      p.moving = moved > 0.01;
      if (p.path && moved < 0.2 * dt * 50) {
        p.stuck += dt;
        if (p.stuck > 0.35) {
          // упёрлись в угол — прокладываем путь заново от текущей точки
          const goal = p.path[p.path.length - 1];
          const again = !p.repathed && findPath(w, p.x, p.y, goal.x, goal.y);
          p.stuck = 0;
          if (again && again.length) { p.path = again; p.repathed = true; }
          else { p.path = null; G.target = null; }
        }
      }
      else p.stuck = 0;
      if (Math.abs(vx) > Math.abs(vy) * 1.1) p.dir = vx < 0 ? 1 : 2;
      else p.dir = vy < 0 ? 3 : 0;
    }
    if (p.moving) {
      p.anim += dt * (p.run || K.has("ShiftLeft") ? 13 : 8);
      p.frame = Math.floor(p.anim) % 4;
    } else { p.frame = 0; p.anim = 0; }
    }

    // дошёл до места?
    let near = null, nd = Infinity;
    for (const l of w.locs) {
      if (G.hidden[l.name]) continue;
      const d = Math.hypot(l.x - p.x, l.y - p.y);
      if (d < nd) { nd = d; near = l; }
    }
    const street = G.mode === "street";
    // на улице место открывается, когда до него рукой подать, а в пути к цели — по прибытии
    const arriveR = G.goingTo && G.player.path ? 0 : street ? 30 : 12;
    if (!G.view && near && nd < arriveR && G.inside !== near.name) { G.inside = near.name; openLoc(near); }
    if (G.goingTo && !G.player.path) {
      const gl = G.goingTo; G.goingTo = null;
      if (G.inside !== gl.name && Math.hypot(gl.x - p.x, gl.y - p.y) < (street ? 45 : 20)) { G.inside = gl.name; openLoc(gl); }
      else if (G.inside === gl.name && street) G.faceLoc = gl;
    }
    if (G.inside && !G.view) {
      const cur = w.locs.find((l) => l.name === G.inside);
      if (!cur || Math.hypot(cur.x - p.x, cur.y - p.y) > (street ? 48 : 34)) { G.inside = null; if (G.cardFor) hideCard(); }
    }
    G.near = near; G.nearD = nd;

    // камера (на карте)
    if (G.mode === "street") { /* камера — глаза персонажа */ }
    else if (G.tween) {
      const tw = G.tween;
      let k = (G.t - tw.t0) / tw.dur;
      if (k >= 1) { k = 1; G.tween = null; }
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      // при следовании цель — живая позиция персонажа
      const tx = G.follow ? p.x : tw.tx, ty = G.follow ? p.y : tw.ty;
      G.cam.x = tw.fx + (tx - tw.fx) * e;
      G.cam.y = tw.fy + (ty - tw.fy) * e;
      G.cam.z = Math.exp(Math.log(tw.fz) + (Math.log(tw.tz) - Math.log(tw.fz)) * e);
    } else if (G.follow && !G.view) {
      const k = 1 - Math.exp(-dt * 5);
      G.cam.x += (p.x - G.cam.x) * k;
      G.cam.y += (p.y - 6 - G.cam.y) * k;
    }
    // после колеса масштаб мягко доезжает до целого
    if (G.snap && G.mode !== "street" && G.t > G.snap.at) {
      const z = G.cam.z;
      const tz = z < 1.5 ? z : Math.max(zMin(), Math.min(zMax(), Math.round(z)));
      if (Math.abs(tz - z) < 0.003) { if (tz !== z) zoomAt(tz / z, G.snap.x, G.snap.y); G.snap = null; }
      else zoomAt(Math.exp(Math.log(tz / z) * Math.min(1, dt * 14)), G.snap.x, G.snap.y);
    }
    if (G.mode !== "street") clampCam();

    // машины
    for (const c of G.cars) {
      c.d += c.dirn * c.speed * dt;
      if (c.d > c.len) { c.d = c.len; c.dirn = -1; }
      if (c.d < 0) { c.d = 0; c.dirn = 1; }
    }
    // летучие мыши
    G.batT -= dt;
    if (G.batT <= 0 && !G.bats && !reduceMotion) {
      const fromLeft = Math.random() < 0.5;
      const y = G.cam.y + (Math.random() - 0.5) * (G.ch / G.cam.z) * 0.6;
      const x = G.cam.x + (fromLeft ? -1 : 1) * (G.cw / G.cam.z) * 0.6;
      G.bats = { x, y, vx: fromLeft ? 70 : -70, vy: (Math.random() - 0.5) * 20, t: 0, n: 4 + Math.floor(Math.random() * 4), seed: Math.random() * 10 };
      G.batT = 9 + Math.random() * 12;
    }
    if (G.bats) {
      G.bats.x += G.bats.vx * dt; G.bats.y += G.bats.vy * dt; G.bats.t += dt;
      if (G.bats.t > 8) G.bats = null;
    }
    bursts = bursts.filter((b) => (b.t += dt) < b.life);
    bursts.forEach((b) => { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 60 * dt; });

    // раз в 0,3 с — сверяемся с сайтом: вдруг место выбрали в списке
    G.pollT -= dt;
    if (G.pollT <= 0) {
      G.pollT = 0.3;
      for (const l of w.locs) {
        G.nums[l.name] = markerNumber(l.name);
        const m = markerFor(l.name);
        if (m && seenByBundle(m)) G.seen[l.name] = true;
        G.hidden[l.name] = !m || m.style.display === "none";
      }
      const act = activeMarkerName();
      if (act && act !== G.lastActive) {
        G.lastActive = act;
        const loc = w.locs.find((l) => l.name === act);
        if (loc && G.view) viewLoc(loc, true);
        else if (loc && Math.hypot(loc.x - p.x, loc.y - p.y) > 12) {
          G.inside = null;
          travelTo(loc.x, loc.y, true);
        }
      }
      const pn = q(".pxm-plate-near");
      if (near) {
        const m = Math.max(1, Math.round(nd * 0.9 / 5) * 5);
        const ang = Math.atan2(near.y - p.y, near.x - p.x);
        const arrows = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];
        const ar = arrows[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
        pn.textContent = nd < 14 || (G.mode === "street" && G.inside === near.name) ? `Вы у места: ${near.name}` : `${ar} ${near.name} · ${m} м`;
      }
    }
  }

  /* ---------- отрисовка ---------- */
  function render() {
    const { ctx, world: w, cam, dpr } = G;
    const W = G.cv.width, H = G.cv.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#05040a";
    ctx.fillRect(0, 0, W, H);
    const s = cam.z * dpr;
    const ox = Math.round(W / 2 - cam.x * s), oy = Math.round(H / 2 - cam.y * s);
    ctx.setTransform(s, 0, 0, s, ox, oy);
    ctx.imageSmoothingEnabled = cam.z < 0.999;
    ctx.drawImage(w.canvas, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const vx0 = cam.x - G.cw / cam.z / 2 - 20, vx1 = cam.x + G.cw / cam.z / 2 + 20;
    const vy0 = cam.y - G.ch / cam.z / 2 - 30, vy1 = cam.y + G.ch / cam.z / 2 + 30;
    const inView = (x, y, m = 0) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m;
    const t = G.t;
    const F = (x, y, ww, hh, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, ww, hh); };

    // искры на воде
    for (const sp of w.sparkles) {
      if (!inView(sp.x, sp.y)) continue;
      const v = Math.sin(t * sp.sp * 0.6 + sp.ph);
      if (v > 0.93) F(sp.x, sp.y, 1, 1, v > 0.985 ? "#dff2ee" : "#7fc9c4");
    }
    // эффекты под персонажем
    const lightsNow = [];
    for (const e of w.emitters) {
      if (!inView(e.x, e.y, (e.w || 0) + (e.rx ? 600 : 0))) continue;
      emitUnder(e, t, F, lightsNow);
    }
    // машины
    for (const c of G.cars) {
      let sg = c.segs[0];
      for (const sgm of c.segs) if (c.d >= sgm.from && c.d <= sgm.from + sgm.l) { sg = sgm; break; }
      const k = (c.d - sg.from) / sg.l;
      const x = sg.ax + (sg.bx - sg.ax) * k, y = sg.ay + (sg.by - sg.ay) * k;
      const dx = (sg.bx - sg.ax) * c.dirn, dy = (sg.by - sg.ay) * c.dirn;
      const horiz = Math.abs(dx) > Math.abs(dy);
      // правостороннее движение — смещаемся вправо по ходу
      const L = Math.hypot(dx, dy) || 1;
      const px = x + (-dy / L) * -2.5, py = y + (dx / L) * -2.5;
      if (!inView(px, py, 30)) continue;
      const X = Math.round(px), Y = Math.round(py);
      if (horiz) {
        F(X - 4, Y - 2 + 1, 9, 5, "rgba(0,0,0,0.5)"); F(X - 5, Y - 3, 9, 5, c.color);
        F(dx > 0 ? X + 1 : X - 4, Y - 2, 2, 3, "#1a2338");
        F(dx > 0 ? X + 3 : X - 5, Y - 3, 1, 1, "#fff2c0"); F(dx > 0 ? X + 3 : X - 5, Y + 1, 1, 1, "#fff2c0");
        F(dx > 0 ? X - 5 : X + 3, Y - 3, 1, 1, "#ff2a3a"); F(dx > 0 ? X - 5 : X + 3, Y + 1, 1, 1, "#ff2a3a");
      } else {
        F(X - 2 + 1, Y - 4, 5, 9, "rgba(0,0,0,0.5)"); F(X - 3, Y - 5, 5, 9, c.color);
        F(X - 2, dy > 0 ? Y + 1 : Y - 4, 3, 2, "#1a2338");
        F(X - 3, dy > 0 ? Y + 3 : Y - 5, 1, 1, "#fff2c0"); F(X + 1, dy > 0 ? Y + 3 : Y - 5, 1, 1, "#fff2c0");
      }
      lightsNow.push({ x: px + (dx / L) * 12, y: py + (dy / L) * 12, rgb: [255, 236, 190], size: 34, a: 0.8 });
    }

    // цель
    if (G.target) {
      const k = (Math.sin((t - G.target.t) * 8) + 1) / 2;
      const r = 3 + Math.round(k * 2);
      const c = G.target.loc ? "#ff3b54" : "#ffd3d8";
      F(G.target.x - r, G.target.y, 2, 1, c); F(G.target.x + r - 1, G.target.y, 2, 1, c);
      F(G.target.x, G.target.y - r, 1, 2, c); F(G.target.x, G.target.y + r - 1, 1, 2, c);
      // точки маршрута
      if (G.player.path) {
        let ax = G.player.x, ay = G.player.y, acc = 0;
        for (const n of G.player.path) {
          const d = Math.hypot(n.x - ax, n.y - ay);
          for (let u = 6 - (acc % 6); u < d; u += 6) {
            const x = Math.round(ax + ((n.x - ax) * u) / d), y = Math.round(ay + ((n.y - ay) * u) / d);
            F(x, y, 1, 1, "rgba(255,211,216,0.55)");
          }
          acc += d; ax = n.x; ay = n.y;
        }
      }
    }

    // персонаж
    const p = G.player;
    const sheet = getSheet(G.char);
    const row = p.dir;
    const fx = p.frame * PW.CHAR_W, fy = row * PW.CHAR_H;
    const PX = Math.round(p.x - PW.CHAR_W / 2), PY = Math.round(p.y - PW.CHAR_H + 1);
    // свой свет персонажа — под спрайтом, чтобы не засвечивать его
    const ch = CHARS.find((c) => c.id === G.char);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.8 + Math.sin(t * 9) * 0.04;
    if (!G.view) ctx.drawImage(glow(ch.glow, 72), Math.round(p.x - 36), Math.round(p.y - 44));
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    if (!G.view) F(PX + 3, Math.round(p.y) - 1, 8, 2, "rgba(0,0,0,0.55)");
    if (!G.view) ctx.drawImage(sheet, fx, fy, PW.CHAR_W, PW.CHAR_H, PX, PY, PW.CHAR_W, PW.CHAR_H);

    // эффекты над персонажем
    for (const e of w.emitters) {
      if (!inView(e.x, e.y, (e.w || 0) + 40)) continue;
      emitOver(e, t, F, lightsNow);
    }
    // светлячки
    for (const f of w.flies) {
      const x = f.x + Math.sin(t * 0.7 + f.ph) * f.r, y = f.y + Math.cos(t * 0.9 + f.ph * 1.3) * f.r * 0.6;
      if (!inView(x, y)) continue;
      const v = Math.sin(t * 2.2 + f.ph * 3);
      if (v > 0.2) {
        F(Math.round(x), Math.round(y), 1, 1, v > 0.7 ? "#f4ffb0" : "#a8c860");
        if (v > 0.7) lightsNow.push({ x, y, rgb: [200, 255, 120], size: 12, a: 0.6 });
      }
    }
    // искры на месте прибытия
    for (const b of bursts) F(Math.round(b.x), Math.round(b.y), 1, 1, b.c);
    // летучие мыши
    if (G.bats) {
      const B = G.bats;
      for (let i = 0; i < B.n; i++) {
        const bx = Math.round(B.x + Math.sin(i * 2.1 + B.seed) * 14 - i * 6 * Math.sign(B.vx)), by = Math.round(B.y + Math.cos(i * 1.7 + B.seed) * 8 + Math.sin(t * 5 + i) * 2);
        const up = Math.sin(t * 22 + i) > 0;
        F(bx, by, 1, 1, "#0a0710");
        if (up) { F(bx - 2, by - 1, 2, 1, "#0a0710"); F(bx + 1, by - 1, 2, 1, "#0a0710"); }
        else { F(bx - 2, by + 1, 2, 1, "#0a0710"); F(bx + 1, by + 1, 2, 1, "#0a0710"); }
        F(bx - 1, by, 3, 1, "#120c16");
      }
    }

    // свет: персонаж, фары, огоньки
    ctx.globalCompositeOperation = "lighter";
    for (const L of lightsNow) {
      if (!inView(L.x, L.y, 40)) continue;
      ctx.globalAlpha = L.a;
      const g2 = glow(L.rgb, L.size);
      ctx.drawImage(g2, Math.round(L.x - L.size / 2), Math.round(L.y - L.size / 2));
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // туман
    if (fogTex) {
      if (!G.fogPat) G.fogPat = ctx.createPattern(fogTex, "repeat");
      const m = new DOMMatrix().translateSelf((t * 3) % 768, (t * 1.1) % 768).scaleSelf(12, 12);
      G.fogPat.setTransform(m);
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = G.fogPat;
      ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = false;
    }

    // метки мест — в экранных координатах
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPins(ctx, t);
  }

  function emitUnder(e, t, F, L) {
    switch (e.type) {
      case "falls": {
        // струи бегут вниз по течению, внизу — пена
        const fp = G.world.fallsPx || [];
        for (let i = 0; i < fp.length; i += 2) {
          const ph = (t * 1.6 + PW.hash(i, 1, 7)) % 1;
          const x = fp[i] + ph * 5, y = fp[i + 1] + ph * 7;
          F(Math.round(x), Math.round(y), 1, 2, ph < 0.5 ? "#ffffff" : "#b8d4f0");
        }
        L.push({ x: e.x, y: e.y + 6, rgb: [170, 210, 255], size: 70, a: 0.35 });
        break;
      }
      case "pool": {
        for (let i = 0; i < 70; i++) {
          const x = e.x + PW.hash(i, 1, 5) * e.w, y = e.y + PW.hash(i, 2, 5) * e.h;
          const v = Math.sin(t * 1.5 + i);
          if (v > 0.6) F(Math.round(x + Math.sin(t + i) * 3), Math.round(y), 3, 1, "#bde3de");
        }
        break;
      }
      case "fountain": {
        // струи разлетаются от белого султана к борту: заметно и при сильном отдалении
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * 6.283 + t * 0.6, r = 2 + ((t * 7 + i * 1.3) % 5.5);
          F(Math.round(e.x + Math.cos(a) * r), Math.round(e.y + Math.sin(a) * r * 0.85), 1, 1, r < 4 ? "#ffffff" : "#d6f4ff");
        }
        const pulse = 0.5 + Math.sin(t * 3) * 0.5;
        F(Math.round(e.x) - 1, Math.round(e.y) - 2 - Math.round(pulse), 3, 2, "#ffffff");
        break;
      }
      case "chase": {
        const per = 2 * (e.w + e.h);
        for (let d = 0; d < per; d += 3) {
          let x, y;
          if (d < e.w) { x = e.x + d; y = e.y; }
          else if (d < e.w + e.h) { x = e.x + e.w - 1; y = e.y + d - e.w; }
          else if (d < 2 * e.w + e.h) { x = e.x + e.w - 1 - (d - e.w - e.h); y = e.y + e.h - 1; }
          else { x = e.x; y = e.y + e.h - 1 - (d - 2 * e.w - e.h); }
          const on = (Math.floor(d / 3) + Math.floor(t * 2.5)) % 3 === 0;
          F(Math.round(x), Math.round(y), 1, 1, on ? e.color || "#ffd86a" : "#5a4420");
        }
        L.push({ x: e.x + e.w / 2, y: e.y + e.h / 2, rgb: [255, 210, 110], size: Math.min(160, e.w * 1.2), a: 0.2 });
        break;
      }
      case "garland": {
        const n = 110;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.283;
          const x = e.x + Math.cos(a) * (e.rx * 1.6 / 1.6), y = e.y + Math.sin(a) * e.ry;
          const v = Math.sin(t * 2 + i * 1.3);
          F(Math.round(x), Math.round(y) - 1, 1, 1, v > 0 ? "#ffe9a8" : "#a8843a");
          if (v > 0.75 && i % 3 === 0) L.push({ x, y, rgb: [255, 220, 140], size: 16, a: 0.5 });
        }
        break;
      }
      case "police": {
        const red = Math.floor(t * 2) % 2 === 0;
        F(e.x - 1, e.y - 1, 1, 1, red ? "#ff2a3a" : "#3a1018");
        F(e.x + 1, e.y - 1, 1, 1, red ? "#10183a" : "#3a6aff");
        L.push({ x: e.x, y: e.y, rgb: red ? [255, 40, 60] : [60, 110, 255], size: 34, a: 0.45 });
        break;
      }
      case "neon": {
        const c = e.color || [1, 0.3, 0.4];
        L.push({ x: e.x, y: e.y + 3, rgb: c.map((v) => Math.round(v * 255)), size: Math.max(28, e.w * 2.4), a: 0.26 + Math.sin(t * 1.3 + e.x) * 0.03 });
        break;
      }
      case "flicker-lamp": {
        if (PW.hash(Math.floor(t * 3), Math.round(e.x), Math.round(e.y)) < 0.25) {
          F(e.x, e.y - 6, 1, 1, "#ffe7a8");
          L.push({ x: e.x, y: e.y, rgb: [255, 200, 120], size: 40, a: 0.5 });
        }
        break;
      }
      default:
    }
  }
  function emitOver(e, t, F, L) {
    switch (e.type) {
      case "smoke": {
        const rate = e.rate || 0.2;
        for (let k = 0; k < 7; k++) {
          const ph = (t * rate + k / 7) % 1;
          const x = e.x + Math.sin(ph * 7 + k) * 3 + ph * 6, y = e.y - ph * 26;
          const sz = ph < 0.5 ? 2 : 3;
          F(Math.round(x), Math.round(y), sz, sz, (e.color || "rgba(170,160,180,") + ((1 - ph) * 0.45).toFixed(2) + ")");
        }
        break;
      }
      case "fire": {
        const cols = ["#ffd36a", "#ff8a2a", "#ff4a2a"];
        for (let k = 0; k < 9; k++) {
          const ph = (t * 1.6 + k / 9) % 1;
          F(Math.round(e.x + Math.sin(k * 3 + t * 6) * 2), Math.round(e.y - 2 - ph * 9), 1, 1, cols[Math.floor(ph * 3)]);
        }
        L.push({ x: e.x, y: e.y, rgb: [255, 150, 60], size: 56 + Math.round(Math.sin(t * 17) * 4), a: 0.65 });
        break;
      }
      case "mist": {
        for (let k = 0; k < 26; k++) {
          const ph = (t * 0.25 + PW.hash(k, 1, 4)) % 1;
          const x = e.x - e.w / 2 + PW.hash(k, 2, 4) * e.w + Math.sin(t + k) * 3, y = e.y - ph * e.h;
          F(Math.round(x), Math.round(y), 2, 2, `rgba(220,235,255,${((1 - ph) * 0.35).toFixed(2)})`);
        }
        break;
      }
      case "ghostfog": {
        for (let k = 0; k < 14; k++) {
          const x = e.x - e.w / 2 + ((PW.hash(k, 1, 6) * e.w + t * (3 + k % 3)) % e.w);
          const y = e.y - e.h / 2 + PW.hash(k, 2, 6) * e.h + Math.sin(t * 0.6 + k) * 3;
          const a = 0.1 + 0.08 * Math.sin(t * 0.8 + k);
          F(Math.round(x), Math.round(y), 6, 2, `rgba(190,170,230,${a.toFixed(2)})`);
          F(Math.round(x) + 2, Math.round(y) - 1, 3, 1, `rgba(190,170,230,${(a * 0.7).toFixed(2)})`);
        }
        break;
      }
      default:
    }
  }

  // пиксельная метка: восьмиугольник 11×11 с хвостиком
  const PIN = ["...#####...", "..#ooooo#..", ".#ooooooo#.", "#ooooooooo#", "#ooooooooo#", "#ooooooooo#", "#ooooooooo#", "#ooooooooo#",
    ".#ooooooo#.", "..#ooooo#..", "...##o##...", "....#o#....", ".....#....."];
  const pinCache = {};
  function pinSprite(kind) {
    if (pinCache[kind]) return pinCache[kind];
    const c = document.createElement("canvas");
    c.width = 11; c.height = 13;
    const g = c.getContext("2d");
    const col = {
      active: ["#ffd3d8", "#c2142c"], normal: ["#ff9ba4", "#140a16"], seen: ["#8a5a62", "#100810"], hover: ["#ffffff", "#5a0f1e"],
    }[kind];
    PIN.forEach((r, y) => [...r].forEach((ch, x) => {
      if (ch === ".") return;
      g.fillStyle = ch === "#" ? col[0] : col[1];
      g.fillRect(x, y, 1, 1);
    }));
    g.fillStyle = "rgba(255,255,255,0.25)";
    g.fillRect(3, 2, 3, 1);
    return (pinCache[kind] = c);
  }
  function pinScreenList() {
    const out = [];
    for (const l of G.world.locs) {
      if (G.hidden[l.name]) continue;
      const s = toScreen(l.x, l.y);
      out.push({ l, s });
    }
    return out;
  }
  function drawPins(ctx, t) {
    const u = 2; // CSS-пикселей на пиксель метки
    const list = pinScreenList();
    const showAll = G.cam.z >= 1.9;
    ctx.imageSmoothingEnabled = false;
    ctx.textBaseline = "middle";
    for (const { l, s } of list) {
      if (s.x < -60 || s.y < -60 || s.x > G.cw + 60 || s.y > G.ch + 60) continue;
      const active = l.name === G.lastActive;
      const hov = G.hover === l.name;
      const kind = active ? "active" : hov ? "hover" : G.seen[l.name] ? "seen" : "normal";
      const bob = 0; // метки стоят спокойно
      // над персонажем, который стоит у двери, метку поднимаем выше — чтобы его было видно
      const lift = 10 + (G.cam.z > 2 ? 10 : 4) + (l.name === G.inside ? Math.round(14 * Math.min(2.5, G.cam.z)) : 0);
      const px = Math.round(s.x - (11 * u) / 2), py = Math.round(s.y - 13 * u - lift + bob);
      if (active && !reduceMotion) {
        const k = (t * 0.9) % 1;
        const r = 6 + k * 18;
        ctx.strokeStyle = `rgba(255,59,84,${(1 - k) * 0.8})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(Math.round(s.x), Math.round(s.y), r, r * 0.55, 0, 0, 6.283);
        ctx.stroke();
      }
      // ножка к двери
      ctx.fillStyle = active ? "rgba(255,59,84,0.8)" : "rgba(255,155,164,0.45)";
      ctx.fillRect(Math.round(s.x) - 1, py + 13 * u, 2, Math.max(0, Math.round(s.y) - (py + 13 * u)));
      ctx.fillRect(Math.round(s.x) - 2, Math.round(s.y) - 1, 4, 2);
      ctx.drawImage(pinSprite(kind), px, py, 11 * u, 13 * u);
      drawPinNum(ctx, G.nums[l.name] || "", px + (11 * u) / 2, py + 5.5 * u, active, 1);
      // подпись: справа от метки, у края экрана — слева
      const near = G.player && Math.hypot(l.x - G.player.x, l.y - G.player.y) < 90;
      if (showAll || hov || active || near) drawLabel(ctx, l.name, px + 11 * u + 6, py + 5.5 * u, active, hov, px - 6);
    }
  }
  /* Надписи на холсте (номера меток, названия, буквы компаса) рисуются один раз
     в маленькую картинку и дальше просто копируются: вывод текста шрифтом на каждом
     кадре — самая дорогая мелочь в цикле карты. */
  const textCache = new Map();
  function textSprite(text, font, color) {
    const dpr = G.dpr || 1;
    const key = dpr + "|" + font + "|" + color + "|" + text;
    let sp = textCache.get(key);
    if (sp) return sp;
    if (textCache.size > 400) textCache.clear();
    const probe = textSprite.probe || (textSprite.probe = document.createElement("canvas").getContext("2d"));
    probe.font = font;
    const tw = Math.ceil(probe.measureText(text).width);
    const w = tw + 6, h = Math.ceil(parseFloat((/([\d.]+)px/.exec(font) || [0, 14])[1]) * 1.5) + 4;
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.ceil(w * dpr)); cv.height = Math.max(1, Math.ceil(h * dpr));
    const g = cv.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.font = font; g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = color;
    g.fillText(text, 3, h / 2);
    sp = { cv, tw, w: cv.width / dpr, h: cv.height / dpr, hh: h / 2 };
    textCache.set(key, sp);
    return sp;
  }
  // (x, y) — левый край текста и его середина по высоте, как у fillText с baseline "middle"
  function blitText(ctx, sp, x, y) {
    const dpr = G.dpr || 1;
    ctx.drawImage(sp.cv, Math.round((x - 3) * dpr) / dpr, Math.round((y - sp.hh) * dpr) / dpr, sp.w, sp.h);
  }
  // пока веб-шрифт не загрузился, надписи нарисованы запасным — после загрузки рисуем заново
  if (document.fonts) {
    if (document.fonts.ready) document.fonts.ready.then(() => textCache.clear());
    if (document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", () => textCache.clear());
  }
  function drawPinNum(ctx, num, x, y, active, alpha) {
    if (!num) return;
    const sp = textSprite(num, `700 ${num.length > 1 ? 11 : 12}px ${UI_FONT}`, active ? "#fff" : `rgba(255,226,229,${alpha})`);
    blitText(ctx, sp, Math.round(x) - sp.tw / 2, Math.round(y) + 0.5);
  }
  // аккуратная плашка с названием места; left — правый край для варианта «слева»
  function drawLabel(ctx, text, x, y, active, hov, left) {
    const sp = textSprite(text, `600 15px ${UI_FONT}`, active || hov ? "#fff" : "rgba(246,239,226,0.94)");
    const tw = sp.tw;
    const bw = tw + 18, bh = 22;
    let lx = Math.round(x);
    if (left != null && lx + bw > G.cw - 62) lx = Math.round(left - bw);
    lx = Math.max(8, Math.min(G.cw - bw - 8, lx));
    const ly = Math.round(Math.max(bh / 2 + 6, Math.min(G.ch - bh / 2 - 6, y)));
    ctx.fillStyle = active ? "rgba(96,12,28,0.94)" : "rgba(12,7,15,0.86)";
    ctx.fillRect(lx, ly - bh / 2, bw, bh);
    ctx.fillStyle = active ? "rgba(255,140,152,0.9)" : hov ? "rgba(255,170,178,0.7)" : "rgba(255,120,135,0.32)";
    ctx.fillRect(lx, ly - bh / 2, bw, 1); ctx.fillRect(lx, ly + bh / 2 - 1, bw, 1);
    ctx.fillRect(lx, ly - bh / 2 + 1, 1, bh - 2); ctx.fillRect(lx + bw - 1, ly - bh / 2 + 1, 1, bh - 2);
    blitText(ctx, sp, lx + 9, ly + 1);
  }
  function pinAt(sx, sy) {
    let best = null, bd = 26;
    for (const { l, s } of pinScreenList()) {
      const lift = 10 + (G.cam.z > 2 ? 10 : 4);
      const cy = s.y - 13 - lift - 6;
      const d = Math.min(Math.hypot(sx - s.x, sy - cy), Math.hypot(sx - s.x, sy - s.y) + 4);
      if (d < bd) { bd = d; best = l; }
    }
    return best;
  }


  /* ================= вид с улицы (от первого лица) ================= */
  // Каждый персонаж видит ночь по-своему: человек — в круге фонаря, вампир — в багровом,
  // оборотень — дальше всех, в холодном лунном свете.
  const VISION = {
    human: { tint: [1, 1, 1], fog: [12, 8, 20], fogD: 160, lantern: [255, 190, 110], lanternR: 18 },
    vampire: { tint: [1.1, 0.84, 0.9], fog: [26, 4, 12], fogD: 205, lantern: [255, 60, 90], lanternR: 12 },
    wolf: { tint: [0.84, 0.98, 1.2], fog: [6, 12, 28], fogD: 250, lantern: [140, 170, 255], lanternR: 10 },
  };
  const DIR_YAW = [Math.PI / 2, Math.PI, 0, -Math.PI / 2];
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  const canStreet = () => !!window.OnplasStreet;

  function goStreet() {
    if (G.mode === "street" || G.diveAt || !G.world || !canStreet()) return;
    if (G.view) setView(false, true);
    G.follow = true;
    hideCard(true);
    tweenTo(G.player.x, G.player.y, zMax(), reduceMotion ? 0.01 : 0.7);
    G.diveAt = G.t + (reduceMotion ? 0.02 : 0.74);
    G.root.classList.add("pxm-diving");
  }
  function startStreet() {
    window.OnplasStreet.prepare(G.world);
    if (!G.street) G.street = window.OnplasStreet.createRenderer();
    G.mode = "street";
    G.yaw = DIR_YAW[G.player.dir] != null ? DIR_YAW[G.player.dir] : -Math.PI / 2;
    // стоим у места — смотрим на него
    const at = G.inside && G.world.locs.find((l) => l.name === G.inside);
    if (at) {
      const v = viewpoint(at);
      G.player.x = v.x; G.player.y = v.y;
      const c = buildingCenter(at);
      G.yaw = Math.atan2(c.y - G.player.y, c.x - G.player.x);
    }
    G.pitch = 0; G.fovK = 1; G.yawVel = 0;
    G.revealAt = G.t;
    G.root.classList.remove("pxm-diving");
    G.root.classList.add("pxm-street");
    G.hintOff = false;
    hint(true);
    G.root.focus({ preventScroll: true });
  }
  function goMap() {
    if (G.mode !== "street") return;
    unlockMouse();
    G.mode = "map";
    G.root.classList.remove("pxm-street");
    const a = G.yaw;
    G.player.dir = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? (Math.cos(a) < 0 ? 1 : 2) : (Math.sin(a) < 0 ? 3 : 0);
    G.cam.x = G.player.x; G.cam.y = G.player.y; G.cam.z = zMax();
    clampCam();
    G.follow = true;
    tweenTo(G.player.x, G.player.y, zDefault(), reduceMotion ? 0.01 : 0.8);
    G.hintOff = false;
    hint(true);
  }
  // точка, откуда фасад места виден целиком (как кадр в Street View): не у стены и без ствола перед глазами
  function treesInView(S, x, y, look) {
    const la = Math.atan2(look.y - y, look.x - x);
    let n = 0;
    for (const t of S.sprites) {
      if (!t.tree) continue;
      const dx = t.x - x, dy = t.y - y, d = Math.hypot(dx, dy);
      if (d > 9) continue;
      if (d < 3.5) n += 2;
      else if (Math.abs(angDiff(Math.atan2(dy, dx), la)) < 0.5) n += 1;
    }
    return n;
  }
  function viewpoint(loc) {
    const S = window.OnplasStreet.prepare(G.world);
    const m = S.B.find((x) => x && x.front.loc === loc.name);
    const look = buildingCenter(loc);
    const good = (x, y) => footOk(G.world, x, y) && clearance(G.world, x, y) >= 2.7;
    if (m) {
      const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[m.front.side];
      const far = m.b.viewDist || Math.min(40, 12 + m.h * 1.8);
      let fallback = null;
      for (let k = far; k >= 6; k -= 2) {
        const x = loc.x + n[0] * k, y = loc.y + n[1] * k;
        if (!good(x, y)) { if (!fallback && footOk(G.world, x, y)) fallback = { x, y }; continue; }
        if (!treesInView(S, x, y, look)) return { x, y };
        if (!fallback) fallback = { x, y };
      }
      return fallback || { x: loc.x, y: loc.y };
    }
    let best = null, bs = Infinity;
    for (const r of [0, 3, 6, 9, 12])
      for (let a = 0; a < (r ? 12 : 1); a++) {
        const x = loc.x + Math.cos(a * 0.5236) * r, y = loc.y + Math.sin(a * 0.5236) * r;
        if (!good(x, y)) continue;
        const sc = r + treesInView(S, x, y, look) * 8;
        if (sc < bs) { bs = sc; best = { x, y }; }
      }
    return best || { x: loc.x, y: loc.y };
  }
  function buildingCenter(loc) {
    const S = window.OnplasStreet.prepare(G.world);
    const m = S.B.find((x) => x && x.front.loc === loc.name);
    if (loc.look) return loc.look;
    if (m) return { x: m.b.x + m.b.w / 2, y: m.b.y + m.b.h / 2 };
    return { x: loc.x, y: loc.y - 10 };
  }

  function moveStreet(dt) {
    const p = G.player, w = G.world, K = G.keys;
    let fwd = 0, strafe = 0, turn = 0;
    if (K.has("ArrowUp") || K.has("KeyW")) fwd += 1;
    if (K.has("ArrowDown") || K.has("KeyS")) fwd -= 1;
    if (K.has("ArrowLeft") || K.has("KeyQ")) turn -= 1;
    if (K.has("ArrowRight") || K.has("KeyE")) turn += 1;
    if (K.has("KeyA")) strafe -= 1;
    if (K.has("KeyD")) strafe += 1;
    if (G.joy.on) { fwd -= G.joy.y; turn += G.joy.x * 0.95; }
    if (Math.abs(turn) > 0.05) { G.yaw += turn * 2.2 * dt; G.faceLoc = null; G.yawVel = 0; }
    // инерция после резкого свайпа
    if (G.yawVel) {
      G.yaw += G.yawVel * dt;
      G.yawVel *= Math.exp(-dt * 4.5);
      if (Math.abs(G.yawVel) < 0.03) G.yawVel = 0;
    }
    const manual = Math.abs(fwd) > 0.12 || Math.abs(strafe) > 0.12;
    const run = K.has("ShiftLeft") || K.has("ShiftRight") || (G.joy.on && Math.hypot(G.joy.x, G.joy.y) > 0.92);
    let vx = 0, vy = 0;
    if (manual) {
      p.path = null; G.target = null; G.faceLoc = null; G.goingTo = null;
      const sp = run ? 24 : 12;
      const cx = Math.cos(G.yaw), cy = Math.sin(G.yaw);
      const l = Math.max(1, Math.hypot(fwd, strafe));
      vx = ((cx * fwd - cy * strafe) / l) * sp; vy = ((cy * fwd + cx * strafe) / l) * sp;
      hint(false);
    } else if (p.path && p.path.length) {
      const n = p.path[0];
      const dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy);
      if (d < 1.2) {
        if (footOk(w, n.x, n.y)) { p.x = n.x; p.y = n.y; }
        p.path.shift();
        if (!p.path.length) { p.path = null; G.target = null; }
      } else {
        const da = angDiff(Math.atan2(dy, dx), G.yaw);
        // пока человек сам не повернул взгляд, камера смотрит по ходу движения;
        // если повернул — идём дальше, а смотрим туда, куда он хочет
        if (!G.lookedOnPath) G.yaw += Math.max(-3.4 * dt, Math.min(3.4 * dt, da));
        const goal = p.path[p.path.length - 1];
        const left = Math.hypot(goal.x - p.x, goal.y - p.y);
        const sp = (p.run ? (left > 160 ? (p.far ? 64 : 42) : 26) : 14) * (G.lookedOnPath || Math.abs(da) < 0.8 ? 1 : 0.3);
        vx = (dx / d) * sp; vy = (dy / d) * sp;
      }
    } else if (G.faceLoc) {
      const c = buildingCenter(G.faceLoc);
      const da = angDiff(Math.atan2(c.y - p.y, c.x - p.x), G.yaw);
      if (Math.abs(da) < 0.02) G.faceLoc = null;
      else G.yaw += Math.max(-2.6 * dt, Math.min(2.6 * dt, da));
      G.pitch *= 0.9;
    }
    p.moving = false;
    if (vx || vy) {
      const ox = p.x, oy = p.y;
      const nx = p.x + vx * dt, ny = p.y + vy * dt;
      const c0 = manual ? clearance(w, p.x, p.y) : 0;
      const ok = (x, y) => footOk(w, x, y) && (!manual || clearance(w, x, y) >= Math.min(2.7, c0));
      if (ok(nx, ny)) { p.x = nx; p.y = ny; }
      // по проложенному пути узкий выступ сбоку (ствол, камень) не останавливает: достаточно, что под ногами земля
      else if (!manual && w.costAt(nx, ny) > 0) { p.x = nx; p.y = ny; }
      else if (ok(nx, p.y)) p.x = nx;
      else if (ok(p.x, ny)) p.y = ny;
      const moved = Math.hypot(p.x - ox, p.y - oy);
      p.moving = moved > 0.005;
      if (p.path && moved < 0.05 * dt * 50) {
        p.stuck += dt;
        if (p.stuck > 0.5) {
          const goal = p.path[p.path.length - 1];
          const again = !p.repathed && findPath(w, p.x, p.y, goal.x, goal.y);
          p.stuck = 0;
          if (again && again.length) { p.path = again; p.repathed = true; } else { p.path = null; G.target = null; }
        }
      } else p.stuck = 0;
      if (p.moving) G.walkPh += dt * Math.hypot(vx, vy) * 0.75;
    }
  }

  function carPos(c) {
    let sg = c.segs[0];
    for (const sgm of c.segs) if (c.d >= sgm.from && c.d <= sgm.from + sgm.l) { sg = sgm; break; }
    const k = (c.d - sg.from) / sg.l;
    const x = sg.ax + (sg.bx - sg.ax) * k, y = sg.ay + (sg.by - sg.ay) * k;
    const dx = (sg.bx - sg.ax) * c.dirn, dy = (sg.by - sg.ay) * c.dirn, L = Math.hypot(dx, dy) || 1;
    return { x: x + (-dy / L) * -2.5, y: y + (dx / L) * -2.5 };
  }

  let revealCv = null;
  let streetCoarse = 1, streetMs = 0, streetHold = 0;
  function tuneStreet(ms) {
    streetMs = streetMs ? streetMs * 0.9 + ms * 0.1 : ms;
    if (streetHold > 0) { streetHold -= 1; return; }
    if (streetMs > 13 && streetCoarse < 1.7) { streetCoarse = Math.min(1.7, streetCoarse * 1.15); streetHold = 45; streetMs = 0; }
    else if (streetMs < 5 && streetCoarse > 1) { streetCoarse = Math.max(1, streetCoarse / 1.15); streetHold = 180; streetMs = 0; }
  }
  function renderStreet() {
    const { ctx, dpr } = G;
    const p = G.player;
    // Вид с улицы считается процессором попиксельно. Если кадр не укладывается во время,
    // «пиксели» становятся чуть крупнее (до 1,7 раза), а когда запас появляется — возвращаются.
    const pxs = (G.cw < 560 ? 2.6 : 3) * streetCoarse;
    let iw = Math.round(G.cw / pxs), ih = Math.round(G.ch / pxs);
    const maxW = Math.round(420 / streetCoarse);
    if (iw > maxW) { ih = Math.round((ih * maxW) / iw); iw = maxW; }
    const renderStart = performance.now();
    const sc = G.cw / iw;
    const vis = VISION[G.char] || VISION.human;
    const fov0 = Math.max(0.95, Math.min(1.3, 2 * Math.atan(Math.tan(0.5) * (iw / ih) * 1.25)));
    // приближение колесом / двумя пальцами — как в Street View, сужением угла обзора
    const fov = 2 * Math.atan(Math.tan(fov0 / 2) * G.fovK);
    G.fovNow = fov;
    const SP = window.OnplasStreet.sprites;
    const dyn = [];
    for (const l of G.world.locs) {
      if (G.hidden[l.name] || l.name === G.inside) continue;
      const active = l.name === G.lastActive;
      const pz = (G.world.street && G.world.street.pinZ && G.world.street.pinZ[l.name]) || 3.4;
      dyn.push({ x: l.x, y: l.y, s: active ? SP.pin() : SP.pinDim(), h: 2.6, z: pz + Math.sin(G.t * 2.4 + l.x) * 0.3, pin: l.name, active });
    }
    for (const c of G.cars) { const cp = carPos(c); dyn.push({ x: cp.x, y: cp.y, s: SP.car(), h: 1.7, z: 0, head: true }); }
    const moving = p.moving;
    const view = Object.assign({
      x: p.x, y: p.y, yaw: G.yaw, pitch: G.pitch, t: G.t, fov,
      bob: moving ? Math.sin(G.walkPh * 2) * 0.09 : 0,
      hand: G.char, handBob: moving ? Math.abs(Math.sin(G.walkPh)) * 3 : Math.sin(G.t * 1.6) * 0.8,
      dyn,
    }, vis);
    const cv = G.street.render(G.world, view, iw, ih);
    tuneStreet(performance.now() - renderStart);
    const W = G.cv.width, H = G.cv.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    const rk = Math.min(1, (G.t - G.revealAt) / 0.75);
    if (rk < 1 && !reduceMotion) {
      // «нырок»: картинка собирается из крупных пикселей
      const block = Math.max(1, Math.round((1 - rk) * 14));
      if (!revealCv) revealCv = document.createElement("canvas");
      revealCv.width = Math.max(1, Math.ceil(iw / block)); revealCv.height = Math.max(1, Math.ceil(ih / block));
      const g = revealCv.getContext("2d");
      g.imageSmoothingEnabled = true;
      g.drawImage(cv, 0, 0, revealCv.width, revealCv.height);
      ctx.drawImage(revealCv, 0, 0, W, H);
      ctx.fillStyle = `rgba(5,3,10,${(1 - rk) * 0.8})`;
      ctx.fillRect(0, 0, W, H);
    } else ctx.drawImage(cv, 0, 0, W, H);

    // подписи мест и компас — уже в чётком разрешении
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = "middle";
    const rects = G.street.last.pinRects.slice().sort((a, b) => b.dist - a.dist);
    ctx.imageSmoothingEnabled = false;
    for (const r of rects) {
      // метка места — чёткая, в экранных пикселях, одинаково читается вблизи и вдали
      const x = Math.round(r.x * sc), y = Math.round(r.y * sc);
      const u = r.dist < 40 ? 3 : 2;
      const hov = r.name === G.hover;
      const kind = r.active ? "active" : hov ? "hover" : G.seen[r.name] ? "seen" : "normal";
      const pw = 11 * u, ph = 13 * u;
      ctx.globalAlpha = r.ghost && !hov ? 0.5 : 1;
      ctx.drawImage(pinSprite(kind), x - Math.round(pw / 2), y - Math.round(ph / 2), pw, ph);
      drawPinNum(ctx, G.nums[r.name] || "", x, y - ph / 2 + 5.5 * u, r.active, 1);
      if (r.dist < 70 || r.active || hov) {
        const tw = textSprite(r.name, `600 15px ${UI_FONT}`, r.active || hov ? "#fff" : "rgba(246,239,226,0.94)").tw;
        drawLabel(ctx, r.name, x - (tw + 18) / 2, y - ph / 2 - 16, r.active, hov, null);
      }
      ctx.globalAlpha = 1;
    }
    // прицел: мышь «захвачена» — идём туда, куда смотрим
    if (G.locked) {
      const cx = Math.round(G.cw / 2), cy = Math.round(G.ch / 2);
      ctx.fillStyle = G.hover ? "#ffffff" : "rgba(255,226,229,0.85)";
      ctx.fillRect(cx - 1, cy - 1, 2, 2);
      ctx.fillStyle = "rgba(255,226,229,0.45)";
      ctx.fillRect(cx - 9, cy, 4, 1); ctx.fillRect(cx + 6, cy, 4, 1); ctx.fillRect(cx, cy - 9, 1, 4); ctx.fillRect(cx, cy + 6, 1, 4);
    }
    if (G.locked) {
      const hit = G.street.pick(iw / 2, ih / 2);
      G.hover = hit && hit.pin ? hit.pin : null;
      G.mouse = hit && !hit.pin ? { x: G.cw / 2, y: G.ch / 2 } : null;
    }
    // кольцо на земле под курсором — куда пойдёт персонаж (как в Street View)
    if (G.mouse && !G.drag && !G.hover) {
      const hz = G.street.last.horizon * sc, my = G.mouse.y;
      if (my > hz + 6) {
        const rx = Math.min(70, (my - hz) * 0.42), ry = Math.max(2, rx * Math.min(0.5, (my - hz) / Math.max(1, G.ch)));
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = "#ffd9a0"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(G.mouse.x, my, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 0.14; ctx.fillStyle = "#ffcf7a";
        ctx.beginPath(); ctx.ellipse(G.mouse.x, my, rx * 0.55, ry * 0.55, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
    drawCompass(ctx);
  }

  function drawCompass(ctx) {
    const mobile = G.cw < 560;
    const wdt = Math.min(340, G.cw - (mobile ? 76 : 260));
    const cx = mobile ? 10 + wdt / 2 : G.cw / 2, y = mobile ? 80 : 22, hh = 26;
    ctx.fillStyle = "rgba(11,7,16,0.82)";
    ctx.fillRect(cx - wdt / 2, y - hh / 2, wdt, hh);
    ctx.fillStyle = "rgba(255,90,110,0.4)";
    ctx.fillRect(cx - wdt / 2, y - hh / 2, wdt, 2); ctx.fillRect(cx - wdt / 2, y + hh / 2 - 2, wdt, 2);
    const span = Math.PI * 0.6;
    const toX = (a) => cx + (angDiff(a, G.yaw) / span) * wdt;
    ctx.save();
    ctx.beginPath(); ctx.rect(cx - wdt / 2 + 2, y - hh / 2, wdt - 4, hh); ctx.clip();
    for (let deg = 0; deg < 360; deg += 15) {
      const a = (deg * Math.PI) / 180 - Math.PI / 2; // 0° = север
      const x = toX(a);
      if (Math.abs(x - cx) > wdt / 2) continue;
      const big = deg % 90 === 0;
      ctx.fillStyle = big ? "#ffd6da" : "rgba(255,214,218,0.35)";
      if (big) {
        const sp = textSprite({ 0: "С", 90: "В", 180: "Ю", 270: "З" }[deg], `700 15px "Cormorant Garamond", serif`, "#ffd6da");
        blitText(ctx, sp, Math.round(x) - sp.tw / 2, y + 1);
      } else ctx.fillRect(Math.round(x), y - 3, 2, 6);
    }
    for (const l of G.world.locs) {
      if (G.hidden[l.name]) continue;
      const a = Math.atan2(l.y - G.player.y, l.x - G.player.x);
      const x = toX(a);
      if (Math.abs(x - cx) > wdt / 2 - 6) continue;
      const act = l.name === G.lastActive;
      ctx.fillStyle = act ? "#ff3b54" : "#c2142c";
      ctx.fillRect(Math.round(x) - 3, y - hh / 2 + 3, 6, 4);
    }
    ctx.restore();
    ctx.fillStyle = "#ff3b54";
    ctx.fillRect(Math.round(cx) - 1, y - hh / 2 - 4, 2, 6);
  }

  /* ---------- цикл ---------- */
  function frame(now) {
    G.raf = 0;
    if (!G.root.isConnected) return;
    const dt = Math.min(0.05, (now - (G.last || now)) / 1000);
    G.last = now;
    G.t += dt;
    if (G.world) {
      const k = currentKey();
      if (k !== G.key && worlds[G.key]) setWorld(k);
      update(dt);
      if (G.mode === "street") renderStreet();
      else render();
      drawMini();
      if (G.diveAt && G.t >= G.diveAt) { G.diveAt = 0; startStreet(); }
    }
    schedule();
  }
  function schedule() {
    if (!G.raf && G.visible && !document.hidden) G.raf = requestAnimationFrame(frame);
  }

  /* ---------- мышь как взгляд (Pointer Lock) ---------- */
  const canLock = !coarse && typeof Element !== "undefined" && "requestPointerLock" in Element.prototype;
  function lockMouse() {
    if (!canLock || !G || G.mode !== "street" || G.locked) return;
    try {
      const r = G.cv.requestPointerLock();
      if (r && typeof r.catch === "function") r.catch(() => {});
    } catch (e) { /* браузер не дал — остаётся осмотр перетаскиванием */ }
  }
  function unlockMouse() {
    if (G && G.locked && document.exitPointerLock) document.exitPointerLock();
  }
  document.addEventListener("pointerlockchange", () => {
    if (!G) return;
    const was = G.locked;
    G.locked = document.pointerLockElement === G.cv;
    G.root.classList.toggle("pxm-locked", !!G.locked);
    if (was && !G.locked) { G.unlockedAt = performance.now(); G.hover = null; G.mouse = null; if (G.mode === "street") toast("Щёлкните по виду — мышь снова станет взглядом"); }
    if (G.locked) hint(false);
  });
  document.addEventListener("pointerlockerror", () => {});

  /* ---------- ввод ---------- */
  function bindInput() {
    const root = G.root, cv = G.cv;
    const local = (e) => {
      const r = root.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    cv.addEventListener("pointerdown", (e) => {
      root.focus({ preventScroll: true });
      if (G.locked && G.mode === "street") {
        // мышь — взгляд: клик ведёт туда, куда смотрит прицел
        if (e.button !== 0) return;
        const hit = G.street.pick(G.street.last.w / 2, G.street.last.h / 2);
        if (hit && hit.pin) { const l = G.world.locs.find((x) => x.name === hit.pin); if (l) travelTo(l.x, l.y, true); }
        else if (hit) travelTo(hit.x, hit.y, false);
        return;
      }
      cv.setPointerCapture(e.pointerId);
      const p = local(e);
      G.pointers.set(e.pointerId, p);
      G.yawVel = 0;
      if (G.pointers.size === 1) G.drag = { sx: p.x, sy: p.y, cx: G.cam.x, cy: G.cam.y, moved: false, vy: 0, lt: performance.now() };
      if (G.pointers.size === 2) {
        const [a, b] = [...G.pointers.values()];
        G.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: G.cam.z, fk: G.fovK, w: toWorld((a.x + b.x) / 2, (a.y + b.y) / 2) };
        if (G.drag) G.drag.moved = true;
      }
    });
    cv.addEventListener("pointermove", (e) => {
      if (G.locked && G.mode === "street") {
        // взгляд мышью без зажатой кнопки
        const k = 0.0023 * G.fovK;
        G.yaw += (e.movementX || 0) * k;
        G.pitch = Math.max(-0.28, Math.min(0.28, G.pitch - (e.movementY || 0) * 0.0016));
        G.faceLoc = null; G.yawVel = 0;
        if (G.player.path) G.lookedOnPath = true;
        return;
      }
      const p = local(e);
      if (!G.pointers.has(e.pointerId)) {
        if (e.pointerType === "mouse" && G.world && G.mode === "street" && G.street) {
          const sc = G.cw / G.street.last.w;
          const hit = G.street.pick(p.x / sc, p.y / sc);
          G.hover = hit && hit.pin ? hit.pin : null;
          G.mouse = hit && !hit.pin ? { x: p.x, y: p.y } : null;
          cv.style.cursor = G.hover ? "pointer" : "grab";
        } else if (e.pointerType === "mouse" && G.world) {
          const pin = pinAt(p.x, p.y);
          G.hover = pin ? pin.name : null;
          cv.style.cursor = pin ? "pointer" : "crosshair";
        }
        return;
      }
      G.pointers.set(e.pointerId, p);
      if (G.view) {
        if (G.drag && Math.hypot(p.x - G.drag.sx, p.y - G.drag.sy) > 7) G.drag.moved = true;
        return;
      }
      if (G.mode === "street") {
        G.mouse = null;
        if (G.pointers.size >= 2 && G.pinch) {
          // два пальца — приблизить/отдалить взгляд
          const [a, b] = [...G.pointers.values()];
          const dd = Math.hypot(a.x - b.x, a.y - b.y);
          G.fovK = Math.max(0.4, Math.min(1, (G.pinch.fk * G.pinch.d) / Math.max(20, dd)));
          return;
        }
        const d = G.drag;
        if (!d) return;
        if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) > 6) { d.moved = true; d.lx = p.x; d.ly = p.y; cv.style.cursor = "grabbing"; }
        if (d.moved) {
          // как в Street View: точка под пальцем/курсором остаётся под ним
          const perPx = (2 * Math.tan(G.fovNow / 2)) / Math.max(1, G.cw);
          const dyaw = -(p.x - d.lx) * perPx;
          G.yaw += dyaw;
          G.pitch = Math.max(-0.3, Math.min(0.3, G.pitch + (p.y - d.ly) / Math.max(1, G.ch)));
          const now = performance.now(), dtm = Math.max(1, now - d.lt);
          d.vy = d.vy * 0.5 + (dyaw / dtm) * 1000 * 0.5;
          d.lt = now;
          d.lx = p.x; d.ly = p.y;
          G.faceLoc = null;
          if (G.player.path) G.lookedOnPath = true;
          hint(false);
        }
        return;
      }
      if (G.pointers.size >= 2 && G.pinch) {
        const [a, b] = [...G.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        G.tween = null; G.follow = false;
        G.cam.z = Math.max(zMin(), Math.min(zMax(), (G.pinch.z * d) / G.pinch.d));
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        G.cam.x = G.pinch.w.x - (mx - G.cw / 2) / G.cam.z;
        G.cam.y = G.pinch.w.y - (my - G.ch / 2) / G.cam.z;
        clampCam();
        return;
      }
      const d = G.drag;
      if (!d) return;
      const dx = p.x - d.sx, dy = p.y - d.sy;
      if (!d.moved && Math.hypot(dx, dy) > 7) { d.moved = true; G.follow = false; G.tween = null; cv.style.cursor = "grabbing"; }
      if (d.moved) {
        G.cam.x = d.cx - dx / G.cam.z;
        G.cam.y = d.cy - dy / G.cam.z;
        clampCam();
      }
    });
    const up = (e) => {
      if (!G.pointers.has(e.pointerId)) return;
      const p = local(e);
      G.pointers.delete(e.pointerId);
      if (G.pointers.size < 2) G.pinch = null;
      if (G.pointers.size === 0) {
        const d = G.drag;
        G.drag = null;
        cv.style.cursor = G.mode === "street" ? "grab" : "crosshair";
        if (d && d.moved && G.mode === "street" && performance.now() - d.lt < 60 && !reduceMotion)
          G.yawVel = Math.max(-6, Math.min(6, d.vy));
        if (d && !d.moved && e.type === "pointerup" && G.world && G.mode === "street" && G.street) {
          const sc = G.cw / G.street.last.w;
          const hit = G.street.pick(p.x / sc, p.y / sc);
          if (hit && hit.pin) { const l = G.world.locs.find((x) => x.name === hit.pin); if (l) travelTo(l.x, l.y, true); if (e.pointerType === "mouse") lockMouse(); }
          else if (e.pointerType === "mouse" && canLock) lockMouse();
          else if (hit) travelTo(hit.x, hit.y, false);
        } else if (d && !d.moved && e.type === "pointerup" && G.world) {
          const pin = pinAt(p.x, p.y);
          if (G.view) {
            // «смотреть»: клик по метке или по самому зданию открывает место
            const cw = toWorld(p.x, p.y);
            let hit = pin, hd = 26;
            if (!hit) for (const l of G.world.locs) { if (G.hidden[l.name]) continue; const dd = Math.hypot(l.x - cw.x, l.y - 8 - cw.y); if (dd < hd) { hd = dd; hit = l; } }
            if (hit) viewLoc(hit, false);
          }
          else if (pin) travelTo(pin.x, pin.y, true);
          else {
            const w = toWorld(p.x, p.y);
            travelTo(w.x, w.y, false);
          }
        }
        if (d && d.moved && G.mode !== "street") showMeButton();
      }
    };
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("pointerleave", () => { if (!G.pointers.size) { G.hover = null; G.mouse = null; } });

    root.addEventListener("wheel", (e) => {
      if (!G.world || G.view) return;
      const focused = root.contains(document.activeElement) || root.classList.contains("pxm-full");
      if (!focused && !e.ctrlKey) {
        toast(G.mode === "street" ? "Нажмите на улицу, чтобы приближать колесом" : "Нажмите на карту, чтобы приближать колесом");
        return;
      }
      e.preventDefault();
      if (G.mode === "street") {
        G.fovK = Math.max(0.4, Math.min(1, G.fovK * Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0025)));
        return;
      }
      const p = local(e);
      const f = Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0022);
      zoomAt(f, p.x, p.y);
      G.snap = { x: p.x, y: p.y, at: G.t + 0.22 };
      if (f < 1) G.follow = G.follow && G.cam.z > zMin() * 1.05;
    }, { passive: false });

    root.addEventListener("keydown", (e) => {
      const code = e.code;
      if (code === "KeyM") { if (G.mode === "street") goMap(); else goStreet(); return; }
      if (code === "Escape" && G.mode === "street") {
        // первый Esc только отпускает мышь (это делает браузер), второй — к карте
        if (G.locked || performance.now() - G.unlockedAt < 250) return;
        goMap(); return;
      }
      if (G.mode === "street" && (code === "KeyQ" || code === "KeyE")) { G.keys.add(code); return; }
      // на улице клавиши не прокручивают страницу под ногами
      if (G.mode === "street" && ["Space", "PageUp", "PageDown", "Home", "End"].includes(code)) { e.preventDefault(); if (code !== "Space" || !G.near) return; }
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyW", "KeyA", "KeyS", "KeyD", "ShiftLeft", "ShiftRight"].includes(code)) {
        if (G.view && G.mode !== "street") return;
        G.keys.add(code);
        if (code.startsWith("Arrow")) e.preventDefault();
      } else if (code === "Equal" || code === "NumpadAdd") { if (G.mode === "street") G.fovK = Math.max(0.4, G.fovK * 0.8); else zoomAt(zStepIn(G.cam.z) / G.cam.z, G.cw / 2, G.ch / 2); }
      else if (code === "Minus" || code === "NumpadSubtract") { if (G.mode === "street") G.fovK = Math.min(1, G.fovK / 0.8); else zoomAt(zStepOut(G.cam.z) / G.cam.z, G.cw / 2, G.ch / 2); }
      else if (code === "KeyF") toggleFull();
      else if (code === "Escape" && root.classList.contains("pxm-full")) toggleFull();
      else if ((code === "Enter" || code === "KeyE" || code === "Space") && G.near && !G.view) {
        e.preventDefault();
        if (G.nearD < 14) openLoc(G.near); else travelTo(G.near.x, G.near.y, true);
      }
    });
    root.addEventListener("keyup", (e) => G.keys.delete(e.code));
    root.addEventListener("blur", () => G.keys.clear());

    // кнопки
    root.querySelector(".pxm-tools").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const a = b.dataset.a;
      if (G.view && ["in", "out", "me"].includes(a)) return;
      if (a === "in") tweenTo(G.follow ? G.player.x : G.cam.x, G.follow ? G.player.y : G.cam.y, zStepIn(G.cam.z), 0.35);
      if (a === "out") tweenTo(G.cam.x, G.cam.y, zStepOut(G.cam.z), 0.35);
      if (a === "help") { const hEl = q(".pxm-hint"); if (hEl.classList.contains("on")) hEl.classList.remove("on"); else { G.hintOff = false; hint(true); } }
      if (a === "me") { G.follow = true; tweenTo(G.player.x, G.player.y, G.cam.z < zDefault() * 0.7 ? zDefault() : G.cam.z, 0.7); }
      if (a === "full") toggleFull();
      if (a === "map") goMap();
    });
    root.querySelector(".pxm-dive").addEventListener("click", () => { if (G.view) setView(false); else goStreet(); });
    root.querySelector(".pxm-look").addEventListener("click", () => setView(true));
    // мини-карта: клик — посмотреть туда
    G.mini.addEventListener("click", (e) => {
      if (G.view) return;
      const r = G.mini.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * G.world.W, y = ((e.clientY - r.top) / r.height) * G.world.H;
      if (G.mode === "street") {
        // на улице клик по мини-карте — идти туда
        const l = G.world.locs.find((q) => !G.hidden[q.name] && Math.hypot(q.x - x, q.y - y) < 18);
        if (l) travelTo(l.x, l.y, true); else travelTo(x, y, false);
        return;
      }
      G.follow = false;
      tweenTo(x, y, Math.max(G.cam.z, zDefault() * 0.8), 0.6);
      showMeButton();
    });
    // карточка
    root.querySelector(".pxm-card-x").addEventListener("click", () => hideCard());
    root.querySelector(".pxm-card-street").addEventListener("click", () => goStreet());
    root.querySelector(".pxm-card-more").addEventListener("click", () => {
      const panel = detailPanel();
      if (!panel) return;
      if (root.classList.contains("pxm-full")) toggleFull();
      if (isStacked()) panel.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      panel.classList.remove("pxm-flash"); void panel.offsetWidth; panel.classList.add("pxm-flash");
    });

    // джойстик
    const joy = root.querySelector(".pxm-joy"), knob = joy.querySelector(".pxm-joy-knob");
    const joyMove = (e) => {
      const r = joy.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const max = r.width / 2 - 10;
      const d = Math.hypot(dx, dy);
      if (d > max) { dx = (dx / d) * max; dy = (dy / d) * max; }
      G.joy.x = dx / max; G.joy.y = dy / max;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    joy.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      joy.setPointerCapture(e.pointerId);
      G.joy.on = true; G.joy.id = e.pointerId;
      joy.classList.add("on");
      joyMove(e);
    });
    joy.addEventListener("pointermove", (e) => { if (G.joy.on && e.pointerId === G.joy.id) joyMove(e); });
    const joyEnd = (e) => {
      if (e.pointerId !== G.joy.id) return;
      G.joy.on = false; G.joy.x = G.joy.y = 0;
      joy.classList.remove("on");
      knob.style.transform = "";
    };
    joy.addEventListener("pointerup", joyEnd);
    joy.addEventListener("pointercancel", joyEnd);
    joy.addEventListener("lostpointercapture", joyEnd);
  }

  function showMeButton() {
    const b = G.root.querySelector('[data-a="me"]');
    b.classList.remove("pxm-ping"); void b.offsetWidth; b.classList.add("pxm-ping");
  }

  /* ---------- во весь экран ---------- */
  let fullPlaceholder = null;
  function toggleFull() {
    const root = G.root;
    if (!root.classList.contains("pxm-full")) {
      fullPlaceholder = document.createComment("pxm");
      root.parentNode.insertBefore(fullPlaceholder, root);
      document.body.appendChild(root);
      root.classList.add("pxm-full");
      document.documentElement.classList.add("pxm-lock");
    } else {
      root.classList.remove("pxm-full");
      document.documentElement.classList.remove("pxm-lock");
      if (fullPlaceholder && fullPlaceholder.parentNode) {
        fullPlaceholder.parentNode.insertBefore(root, fullPlaceholder);
        fullPlaceholder.remove();
      } else if (host) host.appendChild(root);
      fullPlaceholder = null;
    }
    root.querySelector('[data-a="full"]').title = root.classList.contains("pxm-full") ? "Свернуть" : "Во весь экран";
    root.focus({ preventScroll: true });
    requestAnimationFrame(resize);
  }

  /* ---------- подключение к странице ---------- */
  function mount() {
    mapImg = document.querySelector(MAP_IMG);
    if (!mapImg) return;
    const h = mapImg.parentElement;
    if (G && G.root.isConnected && (host === h || G.root.classList.contains("pxm-full"))) return;
    host = h;
    host.classList.add("pxm-host");
    if (G && !G.root.isConnected) G = null;
    if (!G) {
      const root = buildUI();
      G = createGame(root);
      window.__onplasPixelMap = () => G; // для отладки из консоли
      host.appendChild(root);
      if (!fogTex) fogTex = makeFog();
      bindInput();
      new ResizeObserver(() => resize()).observe(root);
      const io = new IntersectionObserver((ents) => {
        G.visible = ents[0].isIntersecting;
        if (G.visible) {
          G.last = 0;
          if (G.world && !G.introDone) startIntro();
          schedule();
        }
      }, { threshold: 0.15 });
      io.observe(root);
      resize();
      hint(true);
      setWorld(currentKey(), true);
    } else {
      host.appendChild(G.root);
    }
  }

  let queued = false;
  function watch() {
    const root = document.getElementById("root");
    if (!root) return;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; mount(); });
    }).observe(root, { childList: true, subtree: true });
    mount();
  }
  document.addEventListener("visibilitychange", () => { if (G) { G.last = 0; schedule(); } });
  // perf.js сменил уровень плавности — пересчитать плотность холста
  window.addEventListener("onplas:quality", () => { if (G && G.root.isConnected) resize(); });
  // холст рисует подписи шрифтом сам — заранее подгружаем исправленную «К»
  try { if (document.fonts) ["400", "600", "700"].forEach((w) => document.fonts.load(w + ' 12px "PxmFixK"', "К")); } catch (e) {}
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch, { once: true });
  else watch();
})();

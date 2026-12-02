/* Onplas — пиксельные карты, часть 1: из чего строится мир.
   Карты рисуются кодом, пиксель за пикселем: земля, река, дороги, дома, деревья
   и ночной свет фонарей. Сами карты (что где стоит) описаны в pixel-map-places.js,
   прогулка по ним — в pixel-map.js. */
(function () {
  "use strict";

  /* ---------- материалы земли ---------- */
  const M = {
    GRASS: 0, FOREST: 1, WATER: 2, DEEP: 3, ROAD: 4, WALK: 5, LOT: 6, PATH: 7,
    ROCK: 8, SAND: 9, PLAZA: 10, LAWN: 11, BRIDGE: 12, HEDGE: 13, POOL: 14,
    FIELD: 15, BLOCK: 16, YARD: 17, COURT: 18, GRAVE: 19, FALLS: 20, GRAVEL: 21, FENCE: 22, PARKPATH: 23, PUDDLE: 24, PARKRAIL: 25, MESH: 26,
    PARAPET: 27, PLANK: 28, // каменный парапет моста; дощатый настил пешеходного мостика
  };
  // Цена шага по материалу; 0 — пройти нельзя
  const COST = new Float32Array(32);
  COST[M.GRASS] = 2.2; COST[M.ROAD] = 1; COST[M.WALK] = 1; COST[M.LOT] = 1.15;
  COST[M.PATH] = 1; COST[M.SAND] = 1.8; COST[M.PLAZA] = 1; COST[M.LAWN] = 1.9;
  COST[M.BRIDGE] = 1; COST[M.FIELD] = 1.9; COST[M.YARD] = 2.4; COST[M.COURT] = 1.4;
  COST[M.GRAVE] = 2.6; COST[M.GRAVEL] = 1; COST[M.PARKPATH] = 1; COST[M.PUDDLE] = 1.15; COST[M.PLANK] = 1;
  const isWater = (m) => m === M.WATER || m === M.DEEP || m === M.FALLS;

  /* ---------- шум ---------- */
  function hash(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function rng(seed) {
    let t = seed >>> 0;
    return function () {
      t += 0x6d2b79f5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- цвета ---------- */
  function hex(c) {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function pack(c) {
    const [r, g, b] = hex(c);
    return (255 << 24) | (b << 16) | (g << 8) | r;
  }
  const P = (list) => list.map(pack);
  const WATER_RGB = [[23, 69, 77], [31, 95, 102], [44, 123, 124]];
  function waterColor(value) {
    const n = Math.max(0, Math.min(1, value)) * 2;
    const i = Math.min(1, Math.floor(n)), k = n - i;
    return WATER_RGB[i].map((v, j) => Math.round(v + (WATER_RGB[i + 1][j] - v) * k));
  }
  const PAL = {
    grass: P(["#16241d", "#1b2b22", "#1f3127", "#24372c"]),
    forest: P(["#0b130f", "#0e1813", "#111c16"]),
    water: P(["#17454d", "#1b525a", "#1f5f66", "#256d71", "#2c7b7c"]),
    deep: P(["#17454d", "#1f5f66"]),
    road: P(["#201f27", "#24232b", "#292830"]),
    curb: pack("#3a3640"),
    walk: P(["#2f2c35", "#35313b", "#3a3640"]),
    lot: P(["#232229", "#27262d"]),
    path: P(["#2f2822", "#3a3029", "#433730"]),
    gravel: P(["#3a3640", "#433e47", "#4b4650"]),
    rock: P(["#24242b", "#2e2e37", "#3a3a45", "#484856"]),
    sand: P(["#332f25", "#3b362a"]),
    plaza: P(["#34303b", "#3a3541", "#2b2832"]),
    lawn: P(["#1b2f22", "#1f3527"]),
    bridge: P(["#3b3641", "#47414e", "#514b59", "#5a5463"]),
    parapet: P(["#7a7484", "#9a94a4", "#b4aebd"]),
    plank: P(["#3b2a1c", "#4e3826", "#5c4430", "#684d36"]),
    hedge: P(["#0f2116", "#16301f", "#1f3f29"]),
    pool: P(["#17454d", "#1f5f66", "#2c7b7c", "#7fc9c4"]),
    field: P(["#1a3d26", "#1d4429"]),
    block: pack("#0e0c12"),
    yard: P(["#18281e", "#1c2e23"]),
    court: P(["#3a2633", "#43293a"]),
    grave: P(["#141f19", "#18241d", "#1c2a21"]),
    falls: P(["#8fb4d8", "#c6dcef", "#e8f2fb", "#6f97c2"]),
    shore: P(["#2c7b7c", "#7fc9c4"]),
  };

  /* ---------- геометрия ---------- */
  function pointInPoly(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function distSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l = dx * dx + dy * dy;
    let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + t * dx - px, ey = ay + t * dy - py;
    return [Math.sqrt(ex * ex + ey * ey), t];
  }

  /* ---------- маленький пиксельный шрифт для вывесок ---------- */
  const GLYPHS = {
    "А": [".#.", "#.#", "###", "#.#", "#.#"], "Б": ["###", "#..", "###", "#.#", "###"],
    "В": ["##.", "#.#", "##.", "#.#", "##."], "Д": [".##.", ".#.#", ".#.#", "####", "#..#"],
    "Е": ["###", "#..", "##.", "#..", "###"], "З": ["##.", "..#", ".#.", "..#", "##."],
    "И": ["#..#", "#.##", "##.#", "#..#", "#..#"], "К": ["#.#", "#.#", "##.", "#.#", "#.#"],
    "Л": [".##", "#.#", "#.#", "#.#", "#.#"], "М": ["#...#", "##.##", "#.#.#", "#...#", "#...#"],
    "Н": ["#.#", "#.#", "###", "#.#", "#.#"], "О": ["###", "#.#", "#.#", "#.#", "###"],
    "П": ["###", "#.#", "#.#", "#.#", "#.#"], "Р": ["##.", "#.#", "##.", "#..", "#.."],
    "С": ["###", "#..", "#..", "#..", "###"], "Т": ["###", ".#.", ".#.", ".#.", ".#."],
    "У": ["#.#", "#.#", ".##", "..#", "##."], "Ц": ["#.#.", "#.#.", "#.#.", "####", "...#"],
    "Ч": ["#.#", "#.#", "###", "..#", "..#"], "Ь": ["#..", "#..", "##.", "#.#", "##."],
    "Я": ["###", "#.#", "###", ".##", "#.#"], "Ш": ["#.#.#", "#.#.#", "#.#.#", "#.#.#", "#####"],
    "Г": ["###", "#..", "#..", "#..", "#.."], "Х": ["#.#", "#.#", ".#.", "#.#", "#.#"],
    "2": ["##.", "..#", ".#.", "#..", "###"], "4": ["#.#", "#.#", "###", "..#", "..#"],
    "7": ["###", "..#", ".#.", ".#.", ".#."], "/": ["..#", "..#", ".#.", "#..", "#.."],
    " ": ["..", "..", "..", "..", ".."], "+": [".#.", "###", ".#."],
  };
  function textWidth(t) {
    let w = 0;
    for (const ch of t) w += (GLYPHS[ch] || GLYPHS[" "])[0].length + 1;
    return w - 1;
  }
  function drawText(ctx, t, x, y, color) {
    ctx.fillStyle = color;
    let cx = x;
    for (const ch of t) {
      const g = GLYPHS[ch] || GLYPHS[" "];
      for (let r = 0; r < g.length; r++)
        for (let c = 0; c < g[r].length; c++) if (g[r][c] === "#") ctx.fillRect(cx + c, y + r, 1, 1);
      cx += g[0].length + 1;
    }
  }

  /* ---------- спрайты деревьев ---------- */
  const TREE_PAL = {
    pine: ["#08110c", "#0d1913", "#13241a", "#1b3223", "#26432f"],
    oak: ["#0d1810", "#132317", "#1b311f", "#264329", "#315636"],
    crimson: ["#1d0a0f", "#2e0f17", "#431620", "#5c1f2b", "#7a2a37"],
    autumn: ["#29271a", "#454025", "#635331", "#8c713d", "#ac8a4a"],
    willow: ["#0e1a16", "#14261f", "#1c352b", "#264738", "#315a47"],
  };
  function makeTree(kind, r, seed) {
    const size = r * 2 + 6;
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    const g = c.getContext("2d");
    const cx = size / 2 - 1, cy = size / 2 - 1;
    // тень
    g.fillStyle = "rgba(2,2,6,0.5)";
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const dx = x - cx - 2, dy = y - cy - 2.5;
        if (dx * dx + dy * dy * 1.3 <= r * r * 0.95) g.fillRect(x, y, 1, 1);
      }
    if (kind === "dead") {
      const col = ["#2a2428", "#3a3236", "#4a4046"];
      g.fillStyle = col[1];
      const branches = 6 + ((seed * 7) % 3);
      for (let i = 0; i < branches; i++) {
        const a = (i / branches) * Math.PI * 2 + seed;
        const len = r * (0.7 + hash(i, seed, 3) * 0.4);
        for (let t = 0; t < len; t += 0.7) {
          const bx = Math.round(cx + Math.cos(a + t * 0.08) * t), by = Math.round(cy + Math.sin(a + t * 0.08) * t);
          g.fillStyle = col[t < len * 0.4 ? 2 : 1];
          g.fillRect(bx, by, 1, 1);
          if (t > len * 0.6 && hash(i, t * 10, seed) < 0.3) {
            g.fillStyle = col[0];
            g.fillRect(bx + 1, by - 1, 1, 1);
          }
        }
      }
      g.fillStyle = col[2];
      g.fillRect(cx - 1, cy - 1, 2, 2);
      return c;
    }
    const pal = TREE_PAL[kind] || TREE_PAL.pine;
    const lobes = kind === "pine" ? 9 : 5;
    const sharp = kind === "pine" ? 0.22 : 0.12;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const dx = x - cx, dy = y - cy;
        const d = Math.sqrt(dx * dx + dy * dy);
        const a = Math.atan2(dy, dx);
        const edge = r * (1 - sharp + sharp * Math.cos(a * lobes + seed)) + (hash(x, y, seed) - 0.5) * 0.5;
        if (d > edge) continue;
        let light = (-dx - dy) / (r * 1.6) + 0.5 - (d / r) * 0.25 + (vnoise(x / 2, y / 2, seed + 9) - 0.5) * 0.3;
        if (kind === "pine") light += Math.cos(d * 1.6) * 0.08; // ярусы хвои
        if (d > edge - 1) light -= 0.25;
        const i = Math.max(0, Math.min(pal.length - 1, Math.floor(light * pal.length)));
        g.fillStyle = pal[i];
        g.fillRect(x, y, 1, 1);
      }
    return c;
  }

  /* ---------- спрайты персонажей ---------- */
  const CHAR_PAL = {
    human: { skin: "#e3b58e", skinD: "#b98a68", hair: "#4a3022", coat: "#4b5d82", coatD: "#34425e", pants: "#262a38", shoe: "#140f12", eye: "#1a1214", acc: "#ffd27a" },
    vampire: { skin: "#ddd8ea", skinD: "#aaa3bf", hair: "#0e0b12", coat: "#1b1522", coatD: "#0f0b14", pants: "#141018", shoe: "#060408", eye: "#ff2d4a", acc: "#a3132c" },
    wolf: { skin: "#86705a", skinD: "#5e4c3d", hair: "#4a3a2e", coat: "#86705a", coatD: "#5e4c3d", pants: "#2e2b36", shoe: "#2b211b", eye: "#ffe14a", acc: "#c4ae94" },
  };
  // Кадр 14×20; ноги внизу на строке 19
  function drawChar(g, ox, oy, type, dir, frame) {
    const p = CHAR_PAL[type];
    const rc = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(ox + x, oy + y, w, h); };
    const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
    const by = step ? 1 : 0;
    const OL = "#07050a";
    if (dir === 0 || dir === 3) {
      const front = dir === 0;
      const lL = step === 1 ? 3 : 4, lR = step === -1 ? 3 : 4;
      // ноги
      rc(4, 15, 2, lL, p.pants); rc(8, 15, 2, lR, p.pants);
      rc(4, 15 + lL, 2, 1, p.shoe); rc(8, 15 + lR, 2, 1, p.shoe);
      if (type === "wolf" && !front) { rc(6, 13 + by, 2, 4, p.coatD); rc(6, 17, 2, 1, p.acc); } // хвост
      if (type === "vampire" && !front) { rc(2, 8 + by, 10, 10, OL); rc(3, 8 + by, 8, 9, "#1a0e16"); rc(3, 16 + by, 8, 1, p.acc); }
      // тело
      rc(3, 8 + by, 8, 8, p.coat); rc(3, 8 + by, 1, 8, p.coatD); rc(10, 8 + by, 1, 8, p.coatD);
      if (type === "human" && front) { rc(6, 9 + by, 2, 6, "#2f3a54"); rc(5, 8 + by, 4, 1, "#d8cfc0"); }
      if (type === "vampire" && front) { rc(2, 7 + by, 2, 3, p.acc); rc(10, 7 + by, 2, 3, p.acc); rc(6, 9 + by, 2, 5, "#e8e2ef"); rc(6, 10 + by, 2, 1, p.acc); }
      if (type === "wolf" && front) { rc(5, 9 + by, 4, 5, p.acc); }
      // руки
      const a = step;
      rc(2, 9 + by - a, 1, 5, p.coatD); rc(2, 14 + by - a, 1, 1, p.skin);
      rc(11, 9 + by + a, 1, 5, p.coatD); rc(11, 14 + by + a, 1, 1, p.skin);
      if (type === "human") { rc(11, 15 + by + a, 2, 2, p.acc); rc(11, 15 + by + a, 2, 1, "#fff4cf"); }
      if (type === "wolf") { rc(2, 14 + by - a, 1, 1, "#e9e1d6"); rc(11, 14 + by + a, 1, 1, "#e9e1d6"); }
      // голова
      rc(4, 2 + by, 6, 6, p.skin); rc(9, 3 + by, 1, 4, p.skinD);
      if (type === "wolf") {
        rc(3, 0 + by, 2, 3, p.coatD); rc(9, 0 + by, 2, 3, p.coatD); rc(4, 1 + by, 1, 1, p.acc); rc(9, 1 + by, 1, 1, p.acc);
        rc(4, 2 + by, 6, 2, p.hair);
        if (front) { rc(5, 5 + by, 4, 3, p.acc); rc(6, 5 + by, 2, 1, "#1a1214"); rc(5, 4 + by, 1, 1, p.eye); rc(8, 4 + by, 1, 1, p.eye); }
        else rc(4, 2 + by, 6, 6, p.hair);
      } else {
        rc(4, 1 + by, 6, 2, p.hair); rc(3, 2 + by, 1, 4, p.hair); rc(10, 2 + by, 1, 4, p.hair);
        if (type === "vampire") { rc(6, 1 + by, 2, 2, p.hair); rc(4, 3 + by, 1, 1, p.hair); rc(9, 3 + by, 1, 1, p.hair); }
        if (front) {
          rc(5, 4 + by, 1, 2, p.eye); rc(8, 4 + by, 1, 2, p.eye);
          if (type === "vampire") { rc(6, 7 + by, 1, 1, "#fff"); rc(7, 7 + by, 1, 1, "#fff"); }
        } else rc(4, 2 + by, 6, 5, p.hair);
      }
    } else {
      // профиль, смотрит вправо
      const s = step;
      // ноги
      if (s) {
        rc(7, 15, 2, 4, p.pants); rc(9, 18, 2, 1, p.shoe);
        rc(4, 15, 2, 3, p.pants); rc(3, 18, 2, 1, p.shoe);
      } else {
        rc(6, 15, 2, 4, p.pants); rc(6, 19, 3, 1, p.shoe);
      }
      if (type === "wolf") { rc(2, 12 + by, 3, 2, p.coatD); rc(1, 11 + by, 2, 1, p.acc); }
      if (type === "vampire") { rc(2, 8 + by, 3, 10, OL); rc(3, 8 + by, 2, 9, "#1a0e16"); rc(3, 9 + by, 1, 8, p.acc); }
      rc(4, 8 + by, 6, 8, p.coat); rc(4, 8 + by, 1, 8, p.coatD);
      if (type === "wolf") rc(8, 9 + by, 2, 5, p.acc);
      if (type === "vampire") rc(8, 7 + by, 2, 3, p.acc);
      // рука
      const ax = s === 1 ? 8 : s === -1 ? 5 : 6;
      rc(ax, 9 + by, 2, 5, p.coatD); rc(ax, 14 + by, 2, 1, p.skin);
      if (type === "human") { rc(ax + 1, 15 + by, 2, 2, p.acc); rc(ax + 1, 15 + by, 2, 1, "#fff4cf"); }
      // голова
      rc(5, 2 + by, 6, 6, p.skin);
      if (type === "wolf") {
        rc(5, 0 + by, 2, 3, p.coatD); rc(5, 2 + by, 4, 6, p.hair);
        rc(10, 4 + by, 3, 3, p.acc); rc(12, 4 + by, 1, 1, "#1a1214"); rc(9, 3 + by, 1, 1, p.eye);
      } else {
        rc(5, 1 + by, 6, 2, p.hair); rc(4, 2 + by, 3, 5, p.hair);
        rc(9, 4 + by, 1, 2, p.eye); rc(11, 5 + by, 1, 1, p.skinD);
        if (type === "vampire") rc(10, 7 + by, 1, 1, "#fff");
      }
    }
  }
  const CHAR_W = 14, CHAR_H = 20;
  function makeCharSheet(type) {
    const c = document.createElement("canvas");
    c.width = CHAR_W * 4; c.height = CHAR_H * 4;
    const g = c.getContext("2d");
    const rows = [0, 2, 2, 3]; // вниз, влево (зеркально), вправо, вверх
    for (let r = 0; r < 4; r++)
      for (let f = 0; f < 4; f++) {
        if (r === 1) continue;
        drawChar(g, f * CHAR_W, r * CHAR_H, type, rows[r], f);
      }
    // влево = зеркало правого ряда
    g.save();
    g.scale(-1, 1);
    for (let f = 0; f < 4; f++) g.drawImage(c, f * CHAR_W, 2 * CHAR_H, CHAR_W, CHAR_H, -(f + 1) * CHAR_W, CHAR_H, CHAR_W, CHAR_H);
    g.restore();
    return c;
  }

  /* ---------- палитры зданий ---------- */
  const ROOFS = {
    red: ["#3b151b", "#561f27", "#6e2a33"], slate: ["#1e222c", "#2c313e", "#3a4152"],
    blue: ["#18223a", "#233254", "#2e4270"], brown: ["#2c1f18", "#43301f", "#5a412b"],
    grey: ["#26262e", "#33333c", "#42424c"], white: ["#55555e", "#6f6f78", "#8a8a93"],
    stone: ["#4a443b", "#655e52", "#7f776a"], black: ["#0f0d13", "#19161f", "#25212c"],
    purple: ["#21142d", "#33203f", "#463056"], green: ["#16241e", "#22362c", "#2e4a3b"],
    copper: ["#1f3a36", "#2b5049", "#3c6a60"], tan: ["#3d352b", "#51473a", "#655949"],
  };
  const WALLS = {
    brick: "#4f2a25", siding: "#3e4250", stone: "#6a6356", white: "#77777f", wood: "#4a3324",
    dark: "#1d1a22", blue: "#2b3550", cream: "#6d6553", purple: "#2e2236",
  };
  const WIN_COLS = ["#ffcf7a", "#ffb35c", "#ffe3a3", "#ffc06a"];

  /* ================= сборка мира ================= */
  function buildWorld(def) {
    const k = def.k;
    const W = Math.round(def.vw * k), H = Math.round(def.vh * k);
    const mat = new Uint8Array(W * H).fill(def.base);
    const objects = []; // {y, draw(ctx)}
    const flats = []; // плоские рисунки поверх земли (разметка, линии полей)
    const shadows = [];
    const lights = [];
    const emitters = [];
    const locs = [];
    const routes = [];
    const blocks = []; // прямоугольники, которые надо пометить непроходимыми
    let spawn = null;
    const R = rng(def.seed || 7);
    const S = (v) => v * k;

    const overMask = (list) => {
      if (!list) return null;
      const m = new Uint8Array(32);
      list.forEach((v) => (m[v] = 1));
      return m;
    };

    const api = {
      M, k, rnd: R,
      fill(m) { mat.fill(m); },
      poly(pts, m, o = {}) {
        const sp = pts.map(([x, y]) => [S(x), S(y)]);
        const rough = S(o.rough || 0), ov = overMask(o.over), seed = o.seed || 11;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        sp.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
        x0 = Math.max(0, Math.floor(x0 - rough)); y0 = Math.max(0, Math.floor(y0 - rough));
        x1 = Math.min(W - 1, Math.ceil(x1 + rough)); y1 = Math.min(H - 1, Math.ceil(y1 + rough));
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            let px = x + 0.5, py = y + 0.5;
            if (rough) {
              px += (vnoise(x / 11, y / 11, seed) - 0.5) * 2 * rough;
              py += (vnoise(x / 11, y / 11, seed + 5) - 0.5) * 2 * rough;
            }
            if (!pointInPoly(px, py, sp)) continue;
            const i = y * W + x;
            if (ov && !ov[mat[i]]) continue;
            mat[i] = m;
          }
      },
      line(pts, w, m, o = {}) {
        const rough = S(o.rough || 0), ov = overMask(o.over), seed = o.seed || 23;
        for (let s = 0; s < pts.length - 1; s++) {
          const a = pts[s], b = pts[s + 1];
          const ax = S(a[0]), ay = S(a[1]), bx = S(b[0]), by = S(b[1]);
          const wa = S(a[2] || w) / 2, wb = S(b[2] || w) / 2;
          const pad = Math.max(wa, wb) + rough + 1;
          const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - pad)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + pad));
          const y0 = Math.max(0, Math.floor(Math.min(ay, by) - pad)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + pad));
          for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
              const [d, t] = distSeg(x + 0.5, y + 0.5, ax, ay, bx, by);
              let lim = wa + (wb - wa) * t;
              if (rough) lim += (vnoise(x / 9, y / 9, seed) - 0.5) * 2 * rough;
              if (d > lim) continue;
              const i = y * W + x;
              if (ov && !ov[mat[i]]) continue;
              mat[i] = m;
            }
        }
      },
      rect(x, y, w, h, m, o = {}) {
        const ov = overMask(o.over);
        const x0 = Math.max(0, Math.round(S(x))), y0 = Math.max(0, Math.round(S(y)));
        const x1 = Math.min(W, Math.round(S(x + w))), y1 = Math.min(H, Math.round(S(y + h)));
        for (let yy = y0; yy < y1; yy++)
          for (let xx = x0; xx < x1; xx++) {
            const i = yy * W + xx;
            if (ov && !ov[mat[i]]) continue;
            mat[i] = m;
          }
      },
      ellipse(cx, cy, rx, ry, m, o = {}) {
        const rough = S(o.rough || 0), ov = overMask(o.over), ring = o.ring ? S(o.ring) : 0, seed = o.seed || 31;
        const X = S(cx), Y = S(cy), RX = S(rx), RY = S(ry);
        const x0 = Math.max(0, Math.floor(X - RX - rough)), x1 = Math.min(W - 1, Math.ceil(X + RX + rough));
        const y0 = Math.max(0, Math.floor(Y - RY - rough)), y1 = Math.min(H - 1, Math.ceil(Y + RY + rough));
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const dx = (x + 0.5 - X) / RX, dy = (y + 0.5 - Y) / RY;
            let d = Math.sqrt(dx * dx + dy * dy);
            const rad = 1 + (rough ? ((vnoise(x / 9, y / 9, seed) - 0.5) * 2 * rough) / Math.min(RX, RY) : 0);
            if (d > rad) continue;
            if (ring && d < rad - ring / Math.min(RX, RY)) continue;
            const i = y * W + x;
            if (ov && !ov[mat[i]]) continue;
            mat[i] = m;
          }
      },
      /* Заборчик вокруг двора: только по траве и двору, с калиткой на стороне gate */
      fence(x, y, w, h, gate, gw = 6) {
        fences.push({ x0: Math.round(S(x)), y0: Math.round(S(y)), x1: Math.round(S(x + w)) - 1, y1: Math.round(S(y + h)) - 1, gate, gw: S(gw) / 2 });
      },
      /* Здание: x,y,w,h — весь след с южной стеной */
      building(b) {
        const bb = Object.assign({}, b, { x: Math.round(S(b.x)), y: Math.round(S(b.y)), w: Math.round(S(b.w)), h: Math.round(S(b.h)) });
        blocks.push(bb);
        shadows.push(bb);
        bb.id = buildings.length + 1;
        buildings.push(bb);
        objects.push({ y: b.sortY != null ? S(b.sortY) : bb.y + bb.h, draw: (ctx) => drawBuilding(ctx, bb, lights, R) });
        return bb;
      },
      tree(x, y, kind = "oak", r = 5) {
        const X = Math.round(S(x)), Y = Math.round(S(y));
        treeList.push({ x: X, y: Y, kind, r, block: true });
      },
      trees(area, n, kinds = ["oak"], o = {}) {
        // разбросать деревья в многоугольнике по проходимой траве
        let placed = 0, tries = 0;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        area.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
        const allowed = overMask(o.on || [M.GRASS, M.LAWN, M.YARD, M.GRAVE]);
        while (placed < n && tries < n * 30) {
          tries++;
          const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0);
          if (!pointInPoly(x, y, area)) continue;
          const X = Math.round(S(x)), Y = Math.round(S(y));
          if (!allowed[mat[Y * W + X]]) continue;
          if (treeList.some((t) => Math.abs(t.x - X) < 7 && Math.abs(t.y - Y) < 7)) continue;
          treeList.push({ x: X, y: Y, kind: kinds[Math.floor(R() * kinds.length)], r: (o.r || 5) + Math.floor(R() * 2), block: true });
          placed++;
        }
      },
      prop(type, x, y, o = {}) {
        // No vehicles in either world: omit their art, collision blocks and
        // police flash emitters together, before registering a prop.
        if (type === "car" || type === "police" || type === "truck") return null;
        const X = Math.round(S(x)), Y = Math.round(S(y));
        const p = Object.assign({ type, x: X, y: Y }, o);
        propList.push(p);
        if (PROP_FLAT[type]) flats.push((ctx) => PROPS[type](ctx, p, api2));
        else objects.push({ y: Y + (o.sortOffset || 0), draw: (ctx) => PROPS[type](ctx, p, api2) });
        if (PROP_BLOCK[type]) blocks.push(PROP_BLOCK[type](p));
        return p;
      },
      mark(pts, kind = "dash", o = {}) {
        // разметка только по асфальту и настилу моста: не по тротуару, газону и площади
        const onRoad = (x, y) => x >= 0 && y >= 0 && x < W && y < H && (mat[y * W + x] === M.ROAD || mat[y * W + x] === M.BRIDGE);
        flats.push((ctx) => drawMarking(ctx, pts.map(([x, y]) => [S(x), S(y)]), kind, o, onRoad));
      },
      lot(x, y, w, h, o = {}) {
        api.rect(x, y, w, h, M.LOT);
        const X = Math.round(S(x)), Y = Math.round(S(y)), WW = Math.round(S(w)), HH = Math.round(S(h));
        flats.push((ctx, marks) => drawLot(ctx, X, Y, WW, HH, o, marks ? () => 1 : R));
      },
      at(x, y) {
        const X = Math.round(S(x)), Y = Math.round(S(y));
        if (X < 0 || Y < 0 || X >= W || Y >= H) return 255;
        return mat[Y * W + X];
      },
      /* свободно ли место под здание: земля подходящая и нет других построек */
      free(x, y, w, h, allowed) {
        const ok = overMask(allowed || [M.GRASS, M.YARD]);
        for (let yy = y; yy <= y + h; yy += Math.max(1, h / 4))
          for (let xx = x; xx <= x + w; xx += Math.max(1, w / 4)) if (!ok[api.at(xx, yy)]) return false;
        const X = S(x), Y = S(y), WW = S(w), HH = S(h);
        return !blocks.some((b) => X < b.x + b.w + 2 && X + WW + 2 > b.x && Y < b.y + b.h + 2 && Y + HH + 2 > b.y);
      },
      light(x, y, r, color, i = 0.5) { lights.push({ x: S(x), y: S(y), r: S(r), c: color, i }); },
      emit(type, x, y, o = {}) { emitters.push(Object.assign({ type, x: S(x), y: S(y) }, o, o.w ? { w: S(o.w), h: S(o.h) } : {})); },
      loc(name, x, y, o = {}) { locs.push({ name, x: S(x), y: S(y), look: o.look ? { x: S(o.look[0]), y: S(o.look[1]) } : null }); },
      spawn(x, y) { spawn = { x: S(x), y: S(y) }; },
      route(pts, o = {}) { routes.push(Object.assign({ pts: pts.map(([x, y]) => [S(x), S(y)]) }, o)); },
      /* Каменный мост: кладка, парапеты по краям, круглые балконы с фонарями посередине, быки в воде */
      bridge(pts, w = 14, o = {}) {
        const before = mat.slice();
        api.line(pts, w, M.BRIDGE, { over: o.over || [M.WATER, M.DEEP, M.GRASS, M.SAND, M.FOREST, M.ROAD, M.WALK, M.PATH] });
        const half = w / 2, pw = o.parapetW || 1.5;
        // торцы моста ровные, а не круглые: за концами оси возвращаем прежнюю землю
        const P0 = pts[0], P1 = pts[pts.length - 1];
        squareEnd(before, P0, pts[1], w); squareEnd(before, P1, pts[pts.length - 2], w);
        for (let s = 0; s < pts.length - 1; s++) {
          const [ax, ay] = pts[s], [bx, by] = pts[s + 1];
          const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, nx = -uy, ny = ux;
          const t0 = o.trim != null ? o.trim : 2, t1 = len - t0;
          for (const side of [1, -1]) {
            const off = (half - pw / 2) * side;
            api.line([[ax + ux * t0 + nx * off, ay + uy * t0 + ny * off], [ax + ux * t1 + nx * off, ay + uy * t1 + ny * off]], pw, M.PARAPET, { over: [M.BRIDGE] });
          }
          // балконы и быки: по одному на каждые ~34 единицы длины, не ближе 12 к концам
          const n = o.bays != null ? o.bays : Math.max(1, Math.round((len - 24) / 34));
          for (let j = 0; j < n; j++) {
            const t = len / 2 + (j - (n - 1) / 2) * 34;
            if (t < 12 || t > len - 12) continue;
            const cx = ax + ux * t, cy = ay + uy * t;
            for (const side of [1, -1]) {
              const bxc = cx + nx * (half + 1.6) * side, byc = cy + ny * (half + 1.6) * side, br = o.bayR || 4.6;
              // настил балкона стирает парапет внутри себя, кольцо парапета — только снаружи основного полотна
              api.ellipse(bxc, byc, br, br, M.BRIDGE, { over: [M.WATER, M.DEEP, M.GRASS, M.SAND, M.FOREST, M.PARAPET, M.WALK, M.PATH] });
              const X = S(bxc), Y = S(byc), R2 = S(br), Rin = S(br - pw);
              for (let y = Math.max(0, Math.floor(Y - R2 - 1)); y <= Math.min(H - 1, Math.ceil(Y + R2 + 1)); y++)
                for (let x = Math.max(0, Math.floor(X - R2 - 1)); x <= Math.min(W - 1, Math.ceil(X + R2 + 1)); x++) {
                  const d = Math.hypot(x + 0.5 - X, y + 0.5 - Y);
                  if (d > R2 || d < Rin) continue;
                  const along = Math.abs((x + 0.5 - S(ax)) * nx + (y + 0.5 - S(ay)) * ny);
                  if (along < S(half - pw / 2)) continue;
                  if (mat[y * W + x] === M.BRIDGE) mat[y * W + x] = M.PARAPET;
                }
              if (o.lamps !== false) api.lamp(bxc + nx * side * 0.2, byc + ny * side * 0.2, o.lampColor);
            }
            piers.push({ x: S(cx), y: S(cy), r: S(half + 2.2) });
          }
          if (o.endLamps !== false)
            for (const side of [1, -1]) for (const t of [t0 + 1.2, t1 - 1.2]) api.lamp(ax + ux * t + nx * (half - 0.9) * side, ay + uy * t + ny * (half - 0.9) * side, o.lampColor);
        }
      },
      /* Деревянный пешеходный мостик: доски поперёк, перила по краям */
      footbridge(pts, w = 6, o = {}) {
        const before = mat.slice();
        api.line(pts, w, M.PLANK, { over: o.over || [M.WATER, M.DEEP, M.GRASS, M.SAND, M.FOREST, M.PATH, M.WALK] });
        squareEnd(before, pts[0], pts[1], w); squareEnd(before, pts[pts.length - 1], pts[pts.length - 2], w);
        const half = w / 2, rw = 1.1;
        for (let s = 0; s < pts.length - 1; s++) {
          const [ax, ay] = pts[s], [bx, by] = pts[s + 1];
          const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, nx = -uy, ny = ux;
          plankAxes.push({ ax: S(ax), ay: S(ay), bx: S(bx), by: S(by), ux, uy, r: S(half) + 1 });
          const t0 = o.trim != null ? o.trim : 1.5, t1 = len - t0;
          for (const side of [1, -1]) {
            const off = (half - rw / 2) * side;
            api.line([[ax + ux * t0 + nx * off, ay + uy * t0 + ny * off], [ax + ux * t1 + nx * off, ay + uy * t1 + ny * off]], rw, M.PARKRAIL, { over: [M.PLANK] });
          }
        }
      },
      /* Отдельный фонарь (на мосту, у входа): столб на карте, спрайт в виде с улицы, тёплый свет */
      lamp(x, y, color) {
        const X = Math.round(S(x)), Y = Math.round(S(y));
        if (X < 2 || Y < 2 || X >= W - 2 || Y >= H - 2) return;
        lamps.push({ x: X, y: Y, broken: false });
        objects.push({ y: Y, draw: (ctx) => PROPS.lamp(ctx, { x: X, y: Y, broken: false }, api2) });
        lights.push({ x: X, y: Y + 3, r: S(18), c: color || [1, 0.72, 0.38], i: 0.4 });
      },
      /* дорога с тротуаром и разметкой */
      road(pts, w = 11, o = {}) {
        if (o.walk !== false) api.line(pts, w + (o.walkW || 5), M.WALK, { over: o.walkOver || [M.GRASS, M.FOREST, M.YARD, M.LAWN, M.SAND, M.PATH] });
        api.line(pts, w, M.ROAD, { over: o.over });
        if (o.mark) api.mark(pts, o.mark);
        if (o.lamps !== false) lampLine.push({ pts, w, every: o.lampEvery || 46, color: o.lampColor });
      },
    };
    const treeList = [];
    const lampLine = [];
    const plankAxes = []; // оси дощатых мостиков — для направления досок
    // точки за торцом отрезка (от end в сторону от next) — вернуть то, что было до моста
    const squareEnd = (before, end, next, w) => {
      const ex = S(end[0]), ey = S(end[1]), ux = S(next[0]) - ex, uy = S(next[1]) - ey, L = Math.hypot(ux, uy), r = S(w) / 2 + 1;
      for (let y = Math.max(0, Math.floor(ey - r)); y <= Math.min(H - 1, Math.ceil(ey + r)); y++)
        for (let x = Math.max(0, Math.floor(ex - r)); x <= Math.min(W - 1, Math.ceil(ex + r)); x++) {
          if (((x + 0.5 - ex) * ux + (y + 0.5 - ey) * uy) / L < 0) { const i = y * W + x; mat[i] = before[i]; }
        }
    };
    const piers = []; // быки каменных мостов — в воде под ними
    const buildings = [];
    const propList = [];
    const lamps = [];
    const api2 = { lights, emitters, R, mat, W, H, S };
    const fences = [];

    def.build(api);

    // фонари вдоль дорог
    lampLine.forEach(({ pts, w, every, color }) => {
      let acc = every * 0.5, side = 1;
      for (let s = 0; s < pts.length - 1; s++) {
        const [ax, ay] = pts[s], [bx, by] = pts[s + 1];
        const len = Math.hypot(bx - ax, by - ay);
        const nx = -(by - ay) / len, ny = (bx - ax) / len;
        while (acc < len) {
          const t = acc / len;
          const off = w / 2 + 2.2;
          const lx = ax + (bx - ax) * t + nx * off * side, ly = ay + (by - ay) * t + ny * off * side;
          const X = Math.round(S(lx)), Y = Math.round(S(ly));
          if (X > 1 && Y > 1 && X < W - 2 && Y < H - 2) {
            const m = mat[Y * W + X];
            if (m === M.WALK || m === M.GRASS || m === M.LAWN || m === M.YARD || m === M.PLAZA) {
              const broken = R() < 0.07;
              lamps.push({ x: X, y: Y, broken });
              objects.push({ y: Y, draw: (ctx) => PROPS.lamp(ctx, { x: X, y: Y, broken }, api2) });
              if (!broken) lights.push({ x: X, y: Y + 3, r: S(26), c: color || [1, 0.72, 0.38], i: 0.55 });
              else emitters.push({ type: "flicker-lamp", x: X, y: Y });
            }
          }
          acc += every;
          side = -side;
        }
        acc -= len;
      }
    });

    // заборчики: тонкая линия по краю двора, дорожки и калитка остаются открытыми
    const fenceOk = (m) => m === M.GRASS || m === M.YARD || m === M.LAWN;
    fences.forEach((f) => {
      const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
      for (let y = Math.max(1, f.y0); y <= Math.min(H - 2, f.y1); y++)
        for (let x = Math.max(1, f.x0); x <= Math.min(W - 2, f.x1); x++) {
          const side = y === f.y0 ? "N" : y === f.y1 ? "S" : x === f.x0 ? "W" : x === f.x1 ? "E" : null;
          if (!side) continue;
          if (side === f.gate && ((side === "N" || side === "S") ? Math.abs(x + 0.5 - cx) : Math.abs(y + 0.5 - cy)) < f.gw) continue;
          const i = y * W + x;
          if (fenceOk(mat[i])) mat[i] = M.FENCE;
        }
    });

    // земля без построек — для мостовой в виде с улицы
    const groundMat = mat.slice();
    // здания и непроходимые вещи — в карту материалов
    blocks.forEach((b) => {
      for (let y = Math.max(0, b.y); y < Math.min(H, b.y + b.h); y++)
        for (let x = Math.max(0, b.x); x < Math.min(W, b.x + b.w); x++) mat[y * W + x] = M.BLOCK;
    });

    // номер здания в каждой точке — для вида с улицы
    const bid = new Uint16Array(W * H);
    buildings.forEach((b) => {
      for (let y = Math.max(0, b.y); y < Math.min(H, b.y + b.h); y++)
        for (let x = Math.max(0, b.x); x < Math.min(W, b.x + b.w); x++) bid[y * W + x] = b.id;
    });

    // лес: деревья по сетке с разбросом
    const forestTrees = [];
    const step = def.treeStep || 7;
    for (let gy = 0; gy < H + step; gy += step)
      for (let gx = 0; gx < W + step; gx += step) {
        const x = Math.round(gx + (hash(gx, gy, 1) - 0.5) * step * 0.9);
        const y = Math.round(gy + (hash(gx, gy, 2) - 0.5) * step * 0.9);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        if (mat[y * W + x] !== M.FOREST) continue;
        const h = hash(gx, gy, 3);
        const kind = h < 0.009 ? "crimson" : h < 0.022 ? "dead" : h < 0.22 ? "oak" : "pine";
        forestTrees.push({ x, y, kind, r: 4 + Math.floor(hash(gx, gy, 4) * 3.2) });
      }
    // одиночные деревья блокируют проход ствола
    treeList.forEach((t) => {
      for (let y = t.y - 1; y <= t.y + 1; y++)
        for (let x = t.x - 1; x <= t.x + 1; x++) if (x >= 0 && y >= 0 && x < W && y < H) mat[y * W + x] = M.BLOCK;
    });

    /* ---------- раскраска земли ---------- */
    const waterfall = emitters.find((e) => e.type === "falls");
    const fallsPool = WATER_RGB;
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(W, H);
    const px = new Uint32Array(img.data.buffer);
    const pick = (arr, v) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(v * arr.length)))];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        // под реквизитом (фонтан, статуи) — та же земля, а не чёрный квадрат
        const m = mat[i] === M.BLOCK && !bid[i] ? groundMat[i] : mat[i];
        const h1 = hash(x, y, 5);
        let c;
        switch (m) {
          case M.GRASS: {
            const n = vnoise(x / 11, y / 11, 3) * 0.8 + vnoise(x / 4, y / 4, 33) * 0.2;
            c = pick(PAL.grass, n);
            break;
          }
          case M.FOREST: c = pick(PAL.forest, vnoise(x / 6, y / 6, 4) * 0.8 + vnoise(x / 2.5, y / 2.5, 34) * 0.2); break;
          case M.WATER: {
            const n = vnoise(x / 18 + y / 40, y / 6, 6) * 0.9 + vnoise(x / 5, y / 3, 35) * 0.1;
            c = pick(PAL.water.slice(0, 4), n);
            break;
          }
          case M.DEEP: c = pick(PAL.deep, vnoise(x / 9, y / 4, 7)); break;
          case M.PARKPATH: {
            const n = vnoise(x / 7, y / 7, 302);
            const v = 57 + n * 12;
            c = (255 << 24) | ((v - 1) << 16) | ((v - 2) << 8) | (v + 3);
            if (hash(x,y,303) > .986) c = pack("#8c713d");
            break;
          }
          case M.PUDDLE: c = pack(hash(x>>1,y,304)>.83 ? "#7ba8a1" : "#385e60"); break;
          case M.PARKRAIL: c = pack("#795d3d"); break;
          case M.MESH: c = pack((x+y)%3 ? "#65696a" : "#9b9d91"); break;
          case M.ROAD: c = pick(PAL.road, 0.2 + vnoise(x / 16, y / 16, 36) * 0.5); break;
          case M.WALK: c = (x % 6 === 0 || y % 6 === 0) ? PAL.walk[0] : hash((x / 6) | 0, (y / 6) | 0, 37) < 0.5 ? PAL.walk[1] : PAL.walk[2]; break;
          case M.LOT: c = pick(PAL.lot, vnoise(x / 12, y / 12, 8)); break;
          case M.PATH: c = pick(PAL.path, vnoise(x / 5, y / 5, 9) * 0.85 + h1 * 0.15); break;
          case M.GRAVEL: c = pick(PAL.gravel, vnoise(x / 3, y / 3, 38) * 0.8 + h1 * 0.2); break;
          case M.ROCK: {
            const n = vnoise(x / 5, y / 5, 10) * 0.85 + h1 * 0.15;
            c = pick(PAL.rock, n);
            break;
          }
          case M.SAND: c = pick(PAL.sand, vnoise(x / 5, y / 5, 39)); break;
          case M.PLAZA: c = (x % 6 === 0 || y % 6 === 0) ? PAL.plaza[2] : PAL.plaza[(((x / 6) | 0) + ((y / 6) | 0)) & 1]; break;
          case M.LAWN: c = PAL.lawn[(y / 8 | 0) & 1]; break;
          case M.BRIDGE: {
            // каменная кладка: плиты 4×4 со швами, чуть разного тона
            const joint = x % 4 === 0 || y % 4 === 0;
            c = joint ? PAL.bridge[0] : pick(PAL.bridge, 0.34 + hash((x / 4) | 0, (y / 4) | 0, 91) * 0.66);
            break;
          }
          case M.PARAPET: c = pick(PAL.parapet, hash(x >> 1, y >> 1, 92) < 0.3 ? 0.1 : 0.6); break;
          case M.PLANK: {
            // доски поперёк мостика: вдоль его оси через каждые 2.5 px — щель между досками
            let s = x;
            for (const a of plankAxes) {
              const [d] = distSeg(x + 0.5, y + 0.5, a.ax, a.ay, a.bx, a.by);
              if (d <= a.r) { s = (x + 0.5 - a.ax) * a.ux + (y + 0.5 - a.ay) * a.uy; break; }
            }
            const idx = Math.floor(s / 2.5), gap = s - idx * 2.5 < 0.55;
            c = gap ? PAL.plank[0] : pick(PAL.plank, 0.3 + hash(idx, 0, 93) * 0.7);
            break;
          }
          case M.HEDGE: c = pick(PAL.hedge, vnoise(x / 3, y / 3, 12)); break;
          case M.FENCE: c = pack((x + y) & 1 ? "#6b5640" : "#5e4b37"); break;
          case M.POOL: {
            const n = vnoise(x / 6 + y / 13, y / 3, 13);
            c = pick(PAL.pool.slice(0, 3), n);
            break;
          }
          case M.FIELD: c = PAL.field[(x / 7 | 0) & 1]; break;
          case M.BLOCK: c = PAL.block; break;
          case M.YARD: c = pick(PAL.yard, vnoise(x / 8, y / 8, 14)); break;
          case M.COURT: c = PAL.court[0]; break;
          case M.GRAVE: c = pick(PAL.grave, vnoise(x / 7, y / 7, 15)); break;
          case M.FALLS: c = pick(PAL.falls, vnoise(x / 2, y / 9, 16) * 0.8 + h1 * 0.2); break;
          default: c = PAL.block;
        }
        if (m === M.WATER || m === M.DEEP || m === M.POOL) {
          const col = waterColor(vnoise(x / 18 + y / 40, y / 6, 6));
          c = (255 << 24) | (col[2] << 16) | (col[1] << 8) | col[0];
          if (hash(x >> 1, y, 185) > .985) c = pack("#7fc9c4");
        }
        if (waterfall && (m === M.WATER || m === M.DEEP)) {
          const dx = x - waterfall.x, dy = y - waterfall.y;
          const along = dx * 0.964 - dy * 0.266, away = dx * 0.266 + dy * 0.964;
          if (Math.abs(along) < 80 && away > 0 && away < 140) {
            const shallow=Math.max(0,Math.min(1,(away-20)/75));
            const ix=shallow<.5?0:1,k=shallow<.5?shallow*2:(shallow-.5)*2;
            const col=fallsPool[ix].map((v,j)=>v+(fallsPool[ix+1][j]-v)*k);
            const fade=Math.max(0,Math.min(1,(away-95)/43+vnoise(x/13,y/11,184)*.25));
            const old=[c&255,(c>>>8)&255,(c>>>16)&255];
            const mix=col.map((v,j)=>Math.round(v+(old[j]-v)*fade));
            c=(255<<24)|(mix[2]<<16)|(mix[1]<<8)|mix[0];
            if (hash(x>>1,y,185)>.965 && away<100) c=pack(away<24?"#dff2ee":"#7fc9c4");
          }
        }
        px[i] = c;
      }
    }
    // берега, бордюры, перила мостов
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 255 : mat[y * W + x]);
    const isDeck = (v) => v === M.BRIDGE || v === M.PLANK || v === M.PARAPET;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x, m = mat[i];
        if (m === M.WATER || m === M.DEEP) {
          let land = 0;
          for (let d = 1; d <= 2 && !land; d++) {
            const a = at(x - d, y), b = at(x + d, y), c = at(x, y - d), e = at(x, y + d);
            if ((a !== 255 && !isWater(a) && !isDeck(a)) || (b !== 255 && !isWater(b) && !isDeck(b)) ||
                (c !== 255 && !isWater(c) && !isDeck(c)) || (e !== 255 && !isWater(e) && !isDeck(e))) land = d;
          }
          if (land === 1) px[i] = PAL.shore[1];
          else if (land === 2) px[i] = PAL.shore[0];
          // тень под мостом
          if (isDeck(at(x, y - 1)) || isDeck(at(x, y - 2))) px[i] = pack("#0a1222");
          // опоры каменного моста: тёмные быки в воде с пеной у кромки
          if (piers.some((q) => Math.hypot(x + 0.5 - q.x, (y + 0.5 - q.y) * 1.25) <= q.r)) px[i] = pack("#2a2a33");
          else if (piers.some((q) => Math.hypot(x + 0.5 - q.x, (y + 0.5 - q.y) * 1.25) <= q.r + 1.2) && hash(x, y, 94) > 0.45) px[i] = pack("#7fc9c4");
        } else if (m === M.ROAD) {
          const n = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
          if (n.some((v) => v !== M.ROAD && v !== M.BRIDGE && v !== 255 && v !== M.LOT)) px[i] = PAL.curb;
        } else if (m === M.BRIDGE || m === M.PLANK) {
          const n = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
          if (n.some((v) => isWater(v))) px[i] = m === M.PLANK ? PAL.plank[0] : PAL.bridge[2];
        } else if (m === M.PARAPET) {
          // парапет: светлая кромка сверху, тень снизу — читается как невысокая стенка
          const dn = at(x, y + 1), up = at(x, y - 1);
          if (dn !== M.PARAPET) px[i] = pack("#3c3744");
          else if (up !== M.PARAPET) px[i] = PAL.parapet[2];
        } else if (m === M.POOL) {
          const n = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
          if (n.some((v) => v !== M.POOL)) px[i] = PAL.pool[3];
        } else if (m === M.HEDGE) {
          if (at(x, y + 1) !== M.HEDGE && at(x, y + 1) !== 255) px[i] = pack("#0a160e");
          else if (at(x, y - 1) !== M.HEDGE) px[i] = PAL.hedge[2];
        } else if (m === M.ROCK) {
          const dn = at(x, y + 1), up = at(x, y - 1);
          if (dn !== M.ROCK && dn !== 255) px[i] = pack("#121217");
          else if (up !== M.ROCK && up !== 255) px[i] = pack("#5c5c6b");
          else if (vnoise(x / 9, y / 9, 41) > 0.7 && at(x + 1, y + 1) === M.ROCK) px[i] = pack("#4a4a57");
        } else if (m === M.FALLS) {
          const up = at(x, y - 1), dn = at(x, y + 1);
          if (up !== M.FALLS) px[i] = pack("#f4fbff");
          else if (dn !== M.FALLS) px[i] = hash(x, y, 43) < 0.5 ? pack("#ffffff") : pack("#cfe3f5");
        }
      }
    ctx.putImageData(img, 0, 0);

    /* ---------- предметы ---------- */
    ctx.imageSmoothingEnabled = false;
    flats.forEach((f) => f(ctx));
    // та же разметка отдельным слоем — для вида с улицы
    const marksCv = document.createElement("canvas");
    marksCv.width = W; marksCv.height = H;
    const mctx = marksCv.getContext("2d");
    mctx.imageSmoothingEnabled = false;
    flats.forEach((f) => f(mctx, true));
    const marks = new Uint32Array(mctx.getImageData(0, 0, W, H).data.buffer);
    // тени зданий
    ctx.fillStyle = "rgba(3,2,7,0.5)";
    shadows.forEach((b) => ctx.fillRect(b.x + 2, b.y + 2, b.w + 1, b.h + 1));
    // спрайты деревьев (кэш)
    const treeCache = new Map();
    const treeSprite = (kind, r, v) => {
      const key = kind + r + "_" + v;
      if (!treeCache.has(key)) treeCache.set(key, makeTree(kind, r, v * 1.7 + r));
      return treeCache.get(key);
    };
    const allTrees = forestTrees.concat(treeList);
    allTrees.forEach((t) => {
      objects.push({ y: t.y, draw: (c) => {
        const spr = treeSprite(t.kind, t.r, Math.floor(hash(t.x, t.y, 21) * 4));
        c.drawImage(spr, Math.round(t.x - spr.width / 2 + 1), Math.round(t.y - spr.height / 2 + 1));
      } });
    });
    objects.sort((a, b) => a.y - b.y);
    objects.forEach((o) => o.draw(ctx));

    /* ---------- ночной свет ---------- */
    const light = applyLights(ctx, W, H, lights);

    /* ---------- сетка для поиска пути ---------- */
    const CELL = 5;
    const gw = Math.ceil(W / CELL), gh = Math.ceil(H / CELL);
    const cost = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++)
      for (let gx = 0; gx < gw; gx++) {
        const cx = Math.min(W - 1, gx * CELL + 2), cy = Math.min(H - 1, gy * CELL + 2);
        cost[gy * gw + gx] = COST[mat[cy * W + cx]];
      }

    // искорки на воде и светлячки
    const sparkles = [];
    for (let n = 0; n < 4000 && sparkles.length < 900; n++) {
      const x = Math.floor(R() * W), y = Math.floor(R() * H);
      if (mat[y * W + x] === M.WATER || mat[y * W + x] === M.POOL) sparkles.push({ x, y, ph: R() * 6.28, sp: 0.6 + R() * 1.4 });
    }
    // пиксели водопада — для бегущих струй
    const fallsPx = [];
    for (let i = 0; i < W * H; i++) if (mat[i] === M.FALLS && hash(i, 0, 51) < 0.35) fallsPx.push(i % W, (i / W) | 0);
    const flies = [];
    for (let n = 0; n < 20000 && flies.length < 160; n++) {
      const x = Math.floor(R() * W), y = Math.floor(R() * H);
      const m = mat[y * W + x];
      if (m !== M.GRASS && m !== M.LAWN && m !== M.GRAVE && m !== M.FOREST) continue;
      // только у кромки леса
      const near = at(x + 10, y) === M.FOREST || at(x - 10, y) === M.FOREST || at(x, y + 10) === M.FOREST || at(x, y - 10) === M.FOREST;
      const nearGrass = at(x + 10, y) !== M.FOREST || at(x - 10, y) !== M.FOREST;
      if (near && nearGrass) flies.push({ x, y, ph: R() * 6.28, r: 4 + R() * 8 });
    }

    // проверить двери: должны стоять на проходимом месте
    const walkableAt = (x, y) => {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      return COST[mat[y * W + x]] > 0;
    };
    const snap = (p) => {
      if (walkableAt(p.x, p.y)) return p;
      for (let r = 1; r < 40; r++)
        for (let a = 0; a < 16; a++) {
          const x = p.x + Math.cos((a / 16) * 6.283) * r, y = p.y + Math.sin((a / 16) * 6.283) * r;
          if (walkableAt(x, y)) {
            if (def.debug) console.warn("pixel-map: точка сдвинута", p.name || "spawn", r);
            return Object.assign({}, p, { x, y });
          }
        }
      return p;
    };
    const fixedLocs = locs.map(snap);
    spawn = snap(spawn || { x: W / 2, y: H / 2 });

    return {
      key: def.key, title: def.title, W, H, canvas, mat, cost, CELL, gw, gh,
      locs: fixedLocs, spawn, routes, emitters, sparkles, flies, fallsPx, walkableAt,
      buildings, bid, lamps, props: propList, trees: treeList, groundMat, marks, light, plankAxes,
      costAt(x, y) {
        x = Math.round(x); y = Math.round(y);
        if (x < 0 || y < 0 || x >= W || y >= H) return 0;
        return COST[mat[y * W + x]];
      },
    };
  }

  /* ---------- свет: мягкие круги без дизеринга (спокойная картинка при любом масштабе) ---------- */
  function applyLights(ctx, W, H, lights) {
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const LR = new Float32Array(W * H), LG = new Float32Array(W * H), LB = new Float32Array(W * H);
    for (const L of lights) {
      const r = L.r, x0 = Math.max(0, Math.floor(L.x - r)), x1 = Math.min(W - 1, Math.ceil(L.x + r));
      const y0 = Math.max(0, Math.floor(L.y - r)), y1 = Math.min(H - 1, Math.ceil(L.y + r));
      const [cr, cg, cb] = L.c;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const dx = x - L.x, dy = (y - L.y) * 1.15;
          const t = 1 - Math.sqrt(dx * dx + dy * dy) / r;
          if (t <= 0) continue;
          const f = t * t * (3 - 2 * t) * t * L.i;
          const i = y * W + x;
          LR[i] += f * cr; LG[i] += f * cg; LB[i] += f * cb;
        }
    }
    // свет на улице: 0..255 ↔ 0..1.4, по каналам
    const out = new Uint8Array(W * H * 3);
    const soft = (v) => (v > 1 ? 1 + (1 - Math.exp(-(v - 1))) * 0.4 : v);
    for (let i = 0; i < W * H; i++) {
      let lr = LR[i], lg = LG[i], lb = LB[i];
      if (lr + lg + lb < 0.002) continue;
      lr = soft(lr); lg = soft(lg); lb = soft(lb);
      out[i * 3] = Math.min(255, lr * 182); out[i * 3 + 1] = Math.min(255, lg * 182); out[i * 3 + 2] = Math.min(255, lb * 182);
      const o = i * 4;
      d[o] = Math.min(255, d[o] * (1 + lr * 1.7) + lr * 62);
      d[o + 1] = Math.min(255, d[o + 1] * (1 + lg * 1.7) + lg * 46);
      d[o + 2] = Math.min(255, d[o + 2] * (1 + lb * 1.7) + lb * 30);
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }

  /* ---------- здания ---------- */
  function drawBuilding(ctx, b, lights, R) {
    const { x, y, w, h } = b;
    const roof = ROOFS[b.roof || "grey"];
    const wall = WALLS[b.wall || "siding"];
    const d = b.depth != null ? b.depth : Math.max(3, Math.min(9, Math.round(h * 0.24)));
    const rh = h - d;
    const F = (xx, yy, ww, hh, c) => { ctx.fillStyle = c; ctx.fillRect(xx, yy, ww, hh); };
    // стена
    F(x, y + rh, w, d, wall);
    F(x, y + h - 1, w, 1, "#0b0a0f");
    F(x, y + rh, w, 1, "rgba(0,0,0,0.35)");
    const lit = b.lit != null ? b.lit : 0.5;
    const winCol = b.winColor;
    if (d >= 4 && b.windows !== false) {
      const rows = d >= 8 ? [2, 5] : [Math.max(1, Math.floor(d / 2) - 1)];
      for (const ry of rows)
        for (let wx = x + 2; wx <= x + w - 4; wx += 4) {
          const on = R() < lit;
          const c = on ? (winCol ? winCol[Math.floor(R() * winCol.length)] : WIN_COLS[Math.floor(R() * 4)]) : "#121522";
          F(wx, y + rh + ry, 2, 2, c);
          if (on && ry === rows[rows.length - 1]) lights.push({ x: wx + 1, y: y + h + 3, r: 9, c: b.winLight || [1, 0.72, 0.38], i: 0.3 });
        }
    }
    if (b.door) {
      const dx = x + Math.floor(w / 2) - 2;
      F(dx, y + h - 4, 4, 4, b.doorColor || "#2a1810");
      F(dx + 1, y + h - 4, 2, 1, "#ffd27a");
      lights.push({ x: dx + 2, y: y + h + 3, r: 14, c: b.doorLight || [1, 0.7, 0.35], i: 0.55 });
    }
    // крыша
    const [dk, md, lt] = roof;
    const style = b.style || "flat";
    if (style === "flat") {
      F(x, y, w, rh, md);
      F(x, y, w, 1, lt); F(x, y, 1, rh, lt);
      F(x + 2, y + 2, w - 4, rh - 4, dk);
      F(x + 3, y + 3, w - 6, rh - 6, md);
      const n = Math.floor((w * rh) / 260);
      for (let i = 0; i < n; i++) { R(); R(); } // тот же ход случайных чисел, что и раньше
      // аккуратный ряд вентблоков по оси крыши
      const units = w >= 30 && rh >= 14 && !b.sign && !b.cross ? Math.min(3, Math.floor(w / 22)) : 0;
      const ay = y + Math.floor(rh / 2) - 2;
      for (let i = 0; i < units; i++) {
        const ax = x + Math.round(((i + 1) * w) / (units + 1)) - 2;
        F(ax + 1, ay + 1, 5, 4, "rgba(0,0,0,0.35)");
        F(ax, ay, 5, 4, md); F(ax, ay, 5, 1, lt); F(ax + 1, ay + 1, 3, 2, dk);
      }
    } else if (style === "gable") {
      const half = Math.floor(rh / 2);
      F(x, y, w, half, lt);
      F(x, y + half, w, rh - half, md);
      for (let yy = y + 2; yy < y + rh; yy += 3) F(x, yy, w, 1, "rgba(0,0,0,0.08)");
      F(x, y + half, w, 1, dk);
      F(x, y + half - 1, w, 1, "rgba(255,255,255,0.08)");
    } else if (style === "gableV") {
      const half = Math.floor(w / 2);
      F(x, y, half, rh, lt);
      F(x + half, y, w - half, rh, md);
      for (let xx = x + 2; xx < x + w; xx += 3) F(xx, y, 1, rh, "rgba(0,0,0,0.08)");
      F(x + half, y, 1, rh, dk);
    } else if (style === "hip") {
      F(x, y, w, rh, md);
      const half = Math.floor(rh / 2);
      F(x + 2, y, w - 4, half, lt);
      for (let i = 0; i < half; i++) { F(x + i, y + i, 1, rh - i * 2, lt); F(x + w - 1 - i, y + i, 1, rh - i * 2, dk); }
      F(x + half, y + half, w - half * 2, 1, dk);
    }
    // контур
    F(x, y, w, 1, "rgba(0,0,0,0.0)");
    ctx.strokeStyle = "#09080d";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    if (b.chimney) {
      const cx = x + Math.floor(w * 0.72), cy = y + 1;
      F(cx, cy, 3, 4, "#2b2026"); F(cx, cy, 3, 1, "#4a3a40");
    }
    if (b.cross) {
      const cx = x + Math.floor(w / 2) - 3, cy = y + Math.floor(rh / 2) - 3;
      F(cx - 1, cy - 1, 8, 8, "#e9e6ec"); F(cx + 2, cy, 2, 6, "#3f9a62"); F(cx, cy + 2, 6, 2, "#3f9a62");
      lights.push({ x: cx + 3, y: cy + 3, r: 14, c: [0.3, 1, 0.5], i: 0.35 });
    }
    if (b.sign) {
      // вместо крупного слова на крыше — тонкая неоновая полоса над входом
      const col = b.sign.color || "#ff4a64";
      const sw = Math.min(w - 6, Math.max(12, Math.round(w * 0.55)));
      const sx = x + Math.floor((w - sw) / 2);
      F(sx, y + rh, sw, 1, col);
      F(sx, y + rh + 1, sw, 1, "rgba(0,0,0,0.35)");
      const c = hex(col).map((v) => v / 255);
      lights.push({ x: x + w / 2, y: y + h + 2, r: Math.max(18, sw * 0.7), c, i: 0.32 });
    }
    if (b.glow) lights.push({ x: x + w / 2, y: y + h + 2, r: b.glow.r || 30, c: b.glow.c, i: b.glow.i || 0.5 });
    if (b.draw) b.draw(ctx, b, F, lights, R);
  }

  /* ---------- разметка и стоянки ---------- */
  function drawMarking(ctx, pts, kind, o, onRoad) {
    ctx.fillStyle = kind === "yellow" ? "#7d6a2c" : "#5f5a4c";
    let acc = 0;
    for (let s = 0; s < pts.length - 1; s++) {
      const [ax, ay] = pts[s], [bx, by] = pts[s + 1];
      const len = Math.hypot(bx - ax, by - ay);
      for (let t = 0; t < len; t += 1) {
        acc++;
        if (kind === "dash" && acc % 9 > 4) continue;
        const x = Math.round(ax + ((bx - ax) * t) / len), y = Math.round(ay + ((by - ay) * t) / len);
        if (onRoad && !onRoad(x, y)) continue;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const CAR_COLS = ["#5a1f26", "#2c3a55", "#3b3b44", "#6b6b72", "#2a3d33", "#4a3a26", "#1c1a20", "#7a2a2a"];
  function drawCar(ctx, x, y, vertical, col) {
    const F = (xx, yy, ww, hh, c) => { ctx.fillStyle = c; ctx.fillRect(xx, yy, ww, hh); };
    if (vertical) {
      F(x + 1, y + 1, 5, 9, "rgba(0,0,0,0.5)");
      F(x, y, 5, 9, col); F(x + 1, y + 2, 3, 2, "#1a2338"); F(x + 1, y + 6, 3, 1, "#151a28");
      F(x, y, 5, 1, "rgba(255,255,255,0.15)");
    } else {
      F(x + 1, y + 1, 9, 5, "rgba(0,0,0,0.5)");
      F(x, y, 9, 5, col); F(x + 5, y + 1, 2, 3, "#1a2338"); F(x + 2, y + 1, 1, 3, "#151a28");
      F(x, y, 9, 1, "rgba(255,255,255,0.15)");
    }
  }
  function drawLot(ctx, X, Y, W, H, o, R) {
    ctx.fillStyle = "#4a4652";
    const vertical = o.vertical !== false;
    const fill = 0; // Keep parking bays and markings, never populate vehicles.
    if (vertical) {
      const rows = H >= 22 ? [Y + 1, Y + H - 11] : [Y + 1];
      rows.forEach((ry) => {
        for (let x = X + 2; x < X + W - 6; x += 7) {
          ctx.fillStyle = "#3e3a46";
          ctx.fillRect(x, ry, 1, 10);
          if (R() < fill) drawCar(ctx, x + 1, ry, true, CAR_COLS[Math.floor(R() * CAR_COLS.length)]);
        }
      });
    } else {
      const cols = W >= 22 ? [X + 1, X + W - 11] : [X + 1];
      cols.forEach((cx) => {
        for (let y = Y + 2; y < Y + H - 6; y += 7) {
          ctx.fillStyle = "#3e3a46";
          ctx.fillRect(cx, y, 10, 1);
          if (R() < fill) drawCar(ctx, cx, y + 1, false, CAR_COLS[Math.floor(R() * CAR_COLS.length)]);
        }
      });
    }
  }

  /* ---------- реквизит ---------- */
  const F0 = (ctx) => (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  const PROP_FLAT = { pitch: 1, court: 1, crosswalk: 1, rail: 1 };
  const PROP_BLOCK = {
    parkTower: (p) => ({x:p.x-4,y:p.y-3,w:9,h:6}),
    parkSwings: (p) => ({x:p.x-8,y:p.y-2,w:17,h:4}),
    picnic: (p) => ({x:p.x-5,y:p.y-2,w:11,h:4}),
    parkBench: (p) => ({x:p.x-4,y:p.y-1,w:9,h:3}),
    basketHoop: (p) => ({x:p.x-1,y:p.y-1,w:2,h:2}),
    fountain: (p) => ({ x: p.x - 9, y: p.y - 9, w: 19, h: 19 }),
    truck: (p) => (p.vertical ? { x: p.x, y: p.y, w: 7, h: 22 } : { x: p.x, y: p.y, w: 22, h: 7 }),
    swings: (p) => ({ x: p.x, y: p.y, w: 14, h: 6 }),
    slide: (p) => ({ x: p.x, y: p.y, w: 6, h: 10 }),
    statue: (p) => ({ x: p.x - 2, y: p.y - 2, w: 5, h: 5 }),
    cauldron: (p) => ({ x: p.x - 3, y: p.y - 3, w: 7, h: 6 }),
    tank: (p) => ({ x: p.x - 5, y: p.y - 5, w: 11, h: 11 }),
  };
  const PROPS = {
    parkTower(ctx,p) {
      const F=F0(ctx),x=p.x,y=p.y;
      F(x-5,y-15,2,16,"#8b633e");F(x+4,y-15,2,16,"#8b633e");
      F(x-5,y-6,11,3,"#bd8c4e");
      for(let z=0;z<6;z++)F(x-7+z,y-23+z,15-z*2,1,"#345b56");
      F(x-6,y-17,13,1,"#547b6b");
      for(let z=-3;z<4;z+=3)F(x+z,y-15,1,9,"#cc9a55");
      for(let z=0;z<10;z++)F(x+6+z,y-6+z*.65,4,2,z%2?"#b75e37":"#d68547");
      F(x+13,y+1,6,1,"#6b4d35");
    },
    parkSwings(ctx,p) {
      const F=F0(ctx),x=p.x,y=p.y;
      F(x-9,y-13,19,2,"#b97743");
      for(let z=0;z<13;z++){F(x-8-z*.2,y-12+z,1,1,"#aa7046");F(x+8+z*.2,y-12+z,1,1,"#aa7046");}
      [-4,3].forEach(u=>{F(x+u,y-11,1,9,"#a6a291");F(x+u-1,y-2,4,1,"#314944")});
    },
    basketHoop(ctx,p) {
      const F=F0(ctx),x=p.x,y=p.y;
      F(x,y-13,1,14,"#b4b5a4");F(x-4,y-15,9,6,"#d4d0b7");F(x-2,y-13,5,3,"#af6849");
      F(x-1,y-12,3,1,"#d4d0b7");F(x,y-9,4,1,"#ca7047");F(x+1,y-8,1,2,"#c6c3ad");
    },
    picnic(ctx,p) {
      const F=F0(ctx),x=p.x,y=p.y;
      F(x-7,y-5,15,4,"#97784d");F(x-8,y-8,17,2,"#745d40");F(x-8,y+1,17,2,"#745d40");
      F(x-6,y-1,2,5,"#3e3829");F(x+5,y-1,2,5,"#3e3829");
      F(x-7,y-5,15,1,"#bea16d");
    },
    parkBench(ctx,p) {
      const F=F0(ctx),x=p.x,y=p.y;
      F(x-6,y-7,13,4,"#94683f");F(x-6,y-6,13,1,"#b08852");
      F(x-7,y-2,15,2,"#ad7b46");F(x-5,y,2,3,"#282f2b");F(x+4,y,2,3,"#282f2b");
    },
    lamp(ctx, p) {
      const F = F0(ctx);
      F(p.x, p.y - 5, 1, 6, "#141218");
      F(p.x - 1, p.y - 6, 3, 1, "#2a2630");
      F(p.x, p.y - 6, 1, 1, p.broken ? "#5a5040" : "#ffe7a8");
      F(p.x + 1, p.y + 1, 1, 1, "rgba(0,0,0,0.5)");
    },
    car(ctx, p) { drawCar(ctx, p.x, p.y, !!p.vertical, p.color || CAR_COLS[(p.x * 7 + p.y) % CAR_COLS.length]); },
    police(ctx, p, a) {
      const F = F0(ctx);
      drawCar(ctx, p.x, p.y, false, "#e4e2ea");
      F(p.x + 1, p.y + 1, 2, 3, "#14161f");
      a.emitters.push({ type: "police", x: p.x + 4, y: p.y + 2 });
    },
    truck(ctx, p) {
      const F = F0(ctx);
      const c = p.color || "#8a2a2a";
      if (p.vertical) {
        F(p.x + 1, p.y + 1, 7, 22, "rgba(0,0,0,0.5)");
        F(p.x, p.y, 7, 16, "#b8b4bc"); F(p.x, p.y, 7, 1, "#d6d2da"); F(p.x + 1, p.y + 2, 5, 12, c);
        F(p.x, p.y + 17, 7, 5, "#2b2e3a"); F(p.x + 1, p.y + 20, 5, 1, "#ffe7a8");
      } else {
        F(p.x + 1, p.y + 1, 22, 7, "rgba(0,0,0,0.5)");
        F(p.x, p.y, 16, 7, "#b8b4bc"); F(p.x, p.y, 16, 1, "#d6d2da"); F(p.x + 2, p.y + 1, 12, 5, c);
        F(p.x + 17, p.y, 5, 7, "#2b2e3a"); F(p.x + 21, p.y + 1, 1, 5, "#ffe7a8");
      }
    },
    swings(ctx, p) {
      const F = F0(ctx);
      F(p.x, p.y, 14, 1, "#6a5a4a"); F(p.x, p.y, 1, 6, "#4a3e34"); F(p.x + 13, p.y, 1, 6, "#4a3e34");
      [3, 7, 10].forEach((sx) => { F(p.x + sx, p.y + 1, 1, 3, "#8a8a92"); F(p.x + sx - 1, p.y + 4, 2, 1, "#a3283a"); });
    },
    slide(ctx, p) {
      const F = F0(ctx);
      F(p.x + 1, p.y + 1, 6, 10, "rgba(0,0,0,0.4)");
      F(p.x, p.y, 6, 4, "#5a4a3c"); F(p.x + 1, p.y + 4, 4, 6, "#2f6a8a"); F(p.x + 2, p.y + 4, 2, 6, "#4a8fb0");
    },
    sandbox(ctx, p) {
      const F = F0(ctx);
      F(p.x, p.y, 12, 10, "#4a3a2a"); F(p.x + 1, p.y + 1, 10, 8, "#6b5a3e"); F(p.x + 4, p.y + 3, 2, 2, "#8a3a3a");
    },
    roundabout(ctx, p) {
      const F = F0(ctx);
      F(p.x - 3, p.y - 1, 7, 3, "#7a2a33"); F(p.x - 1, p.y - 3, 3, 7, "#7a2a33"); F(p.x, p.y, 1, 1, "#c8c0b0");
    },
    bench(ctx, p) {
      const F = F0(ctx);
      if (p.vertical) { F(p.x, p.y, 2, 6, "#5a4030"); F(p.x + 2, p.y, 1, 6, "rgba(0,0,0,0.4)"); }
      else { F(p.x, p.y, 6, 2, "#5a4030"); F(p.x, p.y + 2, 6, 1, "rgba(0,0,0,0.4)"); }
    },
    pitch(ctx, p) {
      const F = F0(ctx);
      const { x, y } = p, w = Math.round(p.w * 1), h = Math.round(p.h * 1);
      const c = "#7d8a80";
      F(x, y, w, 1, c); F(x, y + h - 1, w, 1, c); F(x, y, 1, h, c); F(x + w - 1, y, 1, h, c);
      F(x + Math.floor(w / 2), y, 1, h, c);
      const cx = x + Math.floor(w / 2), cy = y + Math.floor(h / 2), r = Math.round(h / 6);
      for (let a = 0; a < 40; a++) F(cx + Math.round(Math.cos(a / 6.37) * r), cy + Math.round(Math.sin(a / 6.37) * r), 1, 1, c);
      const bh = Math.round(h / 2.2), bw = Math.round(w / 7);
      F(x, cy - bh / 2, bw, 1, c); F(x, cy + bh / 2, bw, 1, c); F(x + bw, cy - bh / 2, 1, bh, c);
      F(x + w - bw, cy - bh / 2, bw, 1, c); F(x + w - bw, cy + bh / 2, bw, 1, c); F(x + w - bw - 1, cy - bh / 2, 1, bh, c);
      F(x - 2, cy - 3, 2, 7, "#d8d4cc"); F(x + w, cy - 3, 2, 7, "#d8d4cc");
    },
    court(ctx, p) {
      const F = F0(ctx);
      const { x, y, w, h } = p;
      const c = "#8a7a86";
      F(x, y, w, 1, c); F(x, y + h - 1, w, 1, c); F(x, y, 1, h, c); F(x + w - 1, y, 1, h, c);
      F(x + Math.floor(w / 2), y, 1, h, c);
      F(x + 1, y + Math.floor(h / 2) - 1, 2, 3, "#c8642a"); F(x + w - 3, y + Math.floor(h / 2) - 1, 2, 3, "#c8642a");
    },
    fountain(ctx, p, a) {
      // Крупнее и контрастнее, чтобы читался и на дальней карте: светлый каменный
      // борт, тёмная вода с кольцом ряби, пьедестал и белый султан струй.
      const F = F0(ctx);
      for (let yy = -10; yy <= 10; yy++)
        for (let xx = -10; xx <= 10; xx++) {
          const d = Math.sqrt(xx * xx + yy * yy);
          if (d > 9.6) continue;
          let c;
          if (d > 8.8) c = "#55505e";
          else if (d > 7.3) c = (xx + yy) % 2 ? "#a39dae" : "#8f8999";
          else if (d > 5.2 && d < 6.1) c = "#2f8a90";
          else if (d > 2.4) c = "#1b5a62";
          else if (d > 1.4) c = "#8f8999";
          else c = "#d8e4ea";
          F(p.x + xx, p.y + yy, 1, 1, c);
        }
      F(p.x - 4, p.y, 9, 1, "#eaf8ff"); F(p.x, p.y - 4, 1, 9, "#eaf8ff");
      F(p.x - 1, p.y - 1, 3, 3, "#ffffff");
      [[-3,-3],[3,-3],[-3,3],[3,3]].forEach(([dx,dy]) => F(p.x + dx, p.y + dy, 1, 1, "#eaf8ff"));
      a.lights.push({ x: p.x, y: p.y, r: 16, c: [0.45, 0.85, 0.82], i: 0.3 });
      a.emitters.push({ type: "fountain", x: p.x, y: p.y });
    },
    statue(ctx, p) {
      const F = F0(ctx);
      F(p.x - 2, p.y - 1, 5, 4, "#4a4652"); F(p.x - 1, p.y - 5, 3, 5, "#8a8494"); F(p.x, p.y - 6, 1, 1, "#a8a2b0");
    },
    grave(ctx, p) {
      const F = F0(ctx);
      if (p.cross) { F(p.x, p.y - 4, 1, 6, "#8a8494"); F(p.x - 1, p.y - 3, 3, 1, "#8a8494"); }
      else { F(p.x - 1, p.y - 3, 3, 4, "#6a6572"); F(p.x - 1, p.y - 3, 3, 1, "#8a8494"); }
      F(p.x - 1, p.y + 1, 3, 1, "rgba(0,0,0,0.45)");
    },
    cauldron(ctx, p, a) {
      const F = F0(ctx);
      F(p.x - 3, p.y - 2, 7, 5, "#151218"); F(p.x - 2, p.y - 2, 5, 2, "#58c26a"); F(p.x - 1, p.y - 2, 2, 1, "#a4f0a0");
      a.lights.push({ x: p.x, y: p.y, r: 18, c: [0.35, 1, 0.45], i: 0.5 });
      a.emitters.push({ type: "smoke", x: p.x, y: p.y - 3, color: "rgba(120,220,140,", rate: 0.35 });
    },
    candle(ctx, p, a) {
      const F = F0(ctx);
      F(p.x, p.y - 2, 1, 3, "#d8d0c0"); F(p.x, p.y - 3, 1, 1, "#ffcf5a");
      a.lights.push({ x: p.x, y: p.y - 2, r: 8, c: [1, 0.7, 0.3], i: 0.45 });
    },
    boulder(ctx, p) {
      const F = F0(ctx), r = Math.max(3, Math.round(p.size || 4));
      for (let yy = -r; yy <= r; yy++) for (let xx = -r - 2; xx <= r + 2; xx++) {
        if ((xx * xx) / ((r + 2) ** 2) + (yy * yy) / (r * r) > 1) continue;
        const n = vnoise(xx/3, yy/3, 177);
        F(p.x + xx, p.y + yy, 1, 1, yy < -r / 3 + n*1.4 ? (n>.5?"#7a8f3a":"#4f6a33") : xx + yy < -r*.3 ? "#7d838c" : xx+yy<r*.4?"#5a6069":"#363a42");
      }
    },
    rocks(ctx, p) {
      const F = F0(ctx);
      const n = p.n || 4;
      for (let i = 0; i < n; i++) {
        const rx = p.x + Math.round((hash(i, p.x, 1) - 0.5) * (p.spread || 10)), ry = p.y + Math.round((hash(i, p.y, 2) - 0.5) * (p.spread || 10));
        F(rx + 1, ry + 1, 3, 2, "rgba(0,0,0,0.5)"); F(rx, ry, 3, 2, "#4a4a56"); F(rx, ry, 2, 1, "#64646f");
      }
    },
    tank(ctx, p) {
      const F = F0(ctx);
      for (let yy = -5; yy <= 5; yy++)
        for (let xx = -5; xx <= 5; xx++) if (xx * xx + yy * yy <= 26) F(p.x + xx, p.y + yy, 1, 1, xx + yy < -2 ? "#8a8a94" : "#6a6a74");
    },
    rail(ctx, p) {
      // перила моста: две светлые линии
      const F = F0(ctx);
      F(p.x, p.y, p.w, 1, "#7a7380"); F(p.x, p.y + p.h - 1, p.w, 1, "#7a7380");
    },
    campfire(ctx, p) {
      const F = F0(ctx);
      F(p.x - 4, p.y + 1, 9, 2, "#3a2418"); F(p.x - 1, p.y - 3, 2, 7, "#4a2e1c");
      F(p.x - 2, p.y - 1, 5, 3, "#ff8a2a"); F(p.x - 1, p.y - 2, 3, 2, "#ffd36a");
    },
    spire() {},
    flag() {},
    usflag(ctx, p) {
      const F = F0(ctx);
      F(p.x - 2, p.y, 5, 2, "#77727e");
      F(p.x, p.y - 27, 1, 28, "#b8b4bc");
      for (let row = 0; row < 13; row++)
        F(p.x + 1, p.y - 26 + row, 20, 1, row % 2 ? "#eee7dc" : "#b33b49");
      F(p.x + 1, p.y - 26, 8, 7, "#263c70");
      for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++)
        if ((row + col) % 2 === 0) F(p.x + 2 + col * 2, p.y - 25 + row, 1, 1, "#eee7dc");
    },
    motelsign(ctx, p) {
      const F = F0(ctx);
      F(p.x, p.y - 2, 2, 4, "#2a2630"); F(p.x - 3, p.y - 4, 8, 3, "#5a1420"); F(p.x - 2, p.y - 3, 6, 1, "#ff3b54");
    },
    sign(ctx, p) {
      const F = F0(ctx);
      F(p.x, p.y - 6, 1, 8, "#3a2a1e"); F(p.x - 4, p.y - 7, 9, 3, "#5a4030"); F(p.x - 3, p.y - 6, 7, 1, "#8a6a4a");
      F(p.x + 1, p.y + 2, 1, 1, "rgba(0,0,0,0.5)");
    },
    flowers(ctx, p) {
      const F = F0(ctx);
      const cols = p.cols || ["#7a2a3a", "#5a3a6e", "#a8945a"];
      for (let i = 0; i < (p.n || 10); i++)
        F(p.x + Math.floor(hash(i, p.x, 4) * p.w), p.y + Math.floor(hash(i, p.y, 5) * p.h), 1, 1, cols[i % cols.length]);
    },
  };

  window.OnplasPixelWorlds = Object.assign(window.OnplasPixelWorlds || {}, {
    M, COST, WATER_RGB, waterColor, buildWorld, makeCharSheet, CHAR_W, CHAR_H, drawText, textWidth, hash, vnoise, rng,
    defs: (window.OnplasPixelWorlds && window.OnplasPixelWorlds.defs) || {},
  });
})();

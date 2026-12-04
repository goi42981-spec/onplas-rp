/* Onplas — пиксельные карты, часть 4: вид с улицы, от первого лица.
   Тот же город, что и на карте, только глазами персонажа: дома поднимаются в
   высоту, под ногами — та же мостовая и те же лужи света от фонарей, над
   головой — ночное небо с луной. Рисуется лучами (как в старых играх), в низком
   разрешении, поэтому выходит честный пиксель-арт и работает на телефоне. */
(function () {
  "use strict";
  const PW = window.OnplasPixelWorlds;
  if (!PW) return;
  const M = PW.M, hash = PW.hash, vnoise = PW.vnoise;
  const FOREST = 65001, ROCK = 65002, HEDGE = 65003, FALLS = 65004, RIM = 65005, FENCE = 65006, PARKRAIL = 65007, MESH = 65008, BALUSTRADE = 65009;
  const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const pk = (r, g, b) => (255 << 24) | ((b < 0 ? 0 : b > 255 ? 255 : b | 0) << 16) | ((g < 0 ? 0 : g > 255 ? 255 : g | 0) << 8) | (r < 0 ? 0 : r > 255 ? 255 : r | 0);

  const WALL_RGB = {
    brick: [92, 46, 40], siding: [66, 70, 86], stone: [112, 104, 92], white: [140, 140, 150], wood: [84, 58, 40],
    dark: [36, 32, 44], blue: [46, 60, 96], cream: [118, 108, 88], purple: [62, 40, 78],
  };
  const ROOF_RGB = {
    red: [96, 34, 42], slate: [46, 52, 66], blue: [36, 50, 84], brown: [70, 50, 32], grey: [54, 54, 62], white: [110, 110, 120],
    stone: [120, 112, 98], black: [26, 22, 32], purple: [52, 32, 66], green: [34, 54, 44], copper: [44, 86, 76], tan: [82, 72, 58],
  };
  const WARM = [[255, 207, 122], [255, 179, 92], [255, 227, 163], [255, 192, 106]];
  // мостовая в виде с улицы: спокойный цвет каждого материала (ночью, до света фонарей)
  const FLOOR_RGB = [];
  [[0, [30, 48, 38]], [1, [16, 26, 20]], [2, [31, 95, 102]], [3, [23, 69, 77]], [4, [38, 37, 45]], [5, [56, 52, 62]], [6, [40, 39, 46]],
    [7, [56, 46, 40]], [8, [48, 48, 58]], [9, [58, 54, 42]], [10, [60, 55, 66]], [11, [32, 54, 40]], [12, [70, 64, 76]], [13, [24, 48, 32]],
    [14, [44, 123, 124]], [15, [30, 62, 40]], [16, [24, 22, 28]], [17, [28, 44, 34]], [18, [62, 40, 54]], [19, [26, 38, 32]], [20, [140, 170, 210]],
    [21, [66, 62, 72]], [22, [30, 46, 36]], [23,[67,64,59]], [24,[56,94,96]], [25,[79,62,41]], [26,[95,102,98]], [27,[96,92,104]], [28,[92,66,44]]].forEach(([k, c]) => (FLOOR_RGB[k] = c));
  const STAINED = [[255, 59, 84], [74, 125, 255], [255, 207, 90], [176, 90, 255]];

  /* ---------- подготовка мира: стены, пол, вывески, спрайты ---------- */
  function prepare(world) {
    if (world.street) return world.street;
    const W = world.W, H = world.H;
    const wall = new Uint16Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const b = world.bid[i];
      if (b) { wall[i] = b; continue; }
      const m = world.mat[i];
      if (m === M.FOREST) wall[i] = FOREST;
      else if (m === M.ROCK) wall[i] = ROCK;
      else if (m === M.HEDGE) wall[i] = HEDGE;
      else if (m === M.FALLS) wall[i] = FALLS;
      else if (m === M.FENCE) wall[i] = FENCE;
      else if (m === M.PARKRAIL) wall[i] = PARKRAIL;
      else if (m === M.MESH) wall[i] = MESH;
      else if (m === M.PARAPET) wall[i] = BALUSTRADE;
    }
    // мостовая: земля без построек, разметка отдельным слоем, свет фонарей — мягкой картой
    const fm = new Uint8Array(world.groundMat || world.mat);
    // фонтаны: невысокий каменный бортик кольцом, внутри — вода
    for (const p of world.props) {
      if (p.type !== "fountain") continue;
      for (let yy = -10; yy <= 10; yy++)
        for (let xx = -10; xx <= 10; xx++) {
          const x = p.x + xx, y = p.y + yy;
          if (x < 0 || y < 0 || x >= W || y >= H || world.bid[y * W + x]) continue;
          const d = Math.sqrt(xx * xx + yy * yy);
          if (d <= 7.3) fm[y * W + x] = M.POOL;
          else if (d <= 9.6) { wall[y * W + x] = RIM; fm[y * W + x] = M.PLAZA; }
        }
    }
    // плавные пятна оттенка (без «плитки» из крупных пикселей)
    const tone = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) tone[y * W + x] = (vnoise(x / 9, y / 9, 81) * 0.7 + vnoise(x / 3.5, y / 3.5, 82) * 0.3) * 255;
    // бордюр: у тротуара — с какой стороны дорога
    const curb = new Uint8Array(W * H);
    const isRoad = (m) => m === M.ROAD || m === M.LOT;
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x, m = fm[i];
        if (m !== M.WALK && m !== M.PLAZA) continue;
        curb[i] = (isRoad(fm[i - 1]) ? 1 : 0) | (isRoad(fm[i + 1]) ? 2 : 0) | (isRoad(fm[i - W]) ? 4 : 0) | (isRoad(fm[i + W]) ? 8 : 0);
      }
    // разметка: в какую сторону идёт линия (чтобы рисовать её тонкой)
    const mk = world.marks;
    const mkDir = new Uint8Array(W * H);
    if (mk)
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if ((mk[i] >>> 24) < 100) continue;
          const hzt = (mk[i - 1] >>> 24) > 100 || (mk[i + 1] >>> 24) > 100;
          const vrt = (mk[i - W] >>> 24) > 100 || (mk[i + W] >>> 24) > 100;
          mkDir[i] = hzt && !vrt ? 1 : vrt && !hzt ? 2 : 3;
        }
    const B = [null];
    world.buildings.forEach((b) => { B[b.id] = meta(b, world); });
    // метка места висит над крышей своего здания — не закрывает вывеску
    const pinZ = {};
    for (const l of world.locs) {
      let best = 1e9, z = null;
      for (const m of B) {
        if (!m || m.front.loc !== l.name) continue;
        const b = m.b;
        const cx = Math.max(b.x, Math.min(b.x + b.w, l.x)), cy = Math.max(b.y, Math.min(b.y + b.h, l.y));
        const d = Math.hypot(l.x - cx, l.y - cy);
        if (d < best) { best = d; z = m.h + (m.style === "flat" ? 0.7 : Math.min(m.roofH, 6) * 0.6) + 1.4; }
      }
      if (z != null) pinZ[l.name] = z;
    }
    const sprites = buildSprites(world, B);
    const rockFoam = new Uint8Array(W*H);
    for (const p of world.props) if (p.type === "boulder") {
      const r = (p.size || 3)*0.65+1.5;
      for (let y=Math.max(0,Math.floor(p.y-r-2));y<Math.min(H,p.y+r+3);y++)
        for (let x=Math.max(0,Math.floor(p.x-r-2));x<Math.min(W,p.x+r+3);x++) {
          const d=Math.hypot(x-p.x,(y-p.y)*1.8);
          if (Math.abs(d-r)<0.7 && hash(x>>1,y,278)>.4) rockFoam[y*W+x]=1;
        }
    }
    return (world.street = { wall, fm, tone, curb, mk, mkDir, light: world.light, B, sprites, W, H, pinZ, rockFoam, plankAxes: world.plankAxes || [] });
  }

  function meta(b, world) {
    const area = b.w * b.h;
    const kind = b.kind || (area < 420 ? "house" : "shop");
    const h = b.fpH || (area < 420 ? 6.5 : area < 1600 ? 9 : area < 4000 ? 11 : 13);
    let style = b.style || "flat";
    if (kind === "tower" || kind === "churchtower") style = "pyramid";
    const roofH = style === "flat" ? 0.7 : style === "pyramid" ? (kind === "tower" ? 12 : 6) : Math.min(7, Math.min(b.w, b.h) * 0.32);
    // фасад с дверью — тот, что ближе всего к точке места; иначе южный
    const fs = b.frontSide || "S";
    let front = { side: fs, u: fs === "N" || fs === "S" ? b.x + b.w / 2 : b.y + b.h / 2 };
    let best = 30;
    for (const l of world.locs) {
      const cx = Math.max(b.x, Math.min(b.x + b.w, l.x)), cy = Math.max(b.y, Math.min(b.y + b.h, l.y));
      const d = Math.hypot(l.x - cx, l.y - cy);
      if (d < best) {
        best = d;
        const faces = [["N", Math.abs(l.y - b.y)], ["S", Math.abs(l.y - (b.y + b.h))], ["W", Math.abs(l.x - b.x)], ["E", Math.abs(l.x - (b.x + b.w))]];
        faces.sort((p, q) => p[1] - q[1]);
        front = { side: faces[0][0], u: faces[0][0] === "N" || faces[0][0] === "S" ? l.x : l.y, loc: l.name };
      }
    }
    // вывеска — неоновый короб над входом, без крупных букв
    const sign = b.sign ? {
      color: rgb(b.sign.color || "#ff4a64"),
      half: b.sign.half || Math.min(5, ((b.sign.text || "").length + 2) * 0.55),
      level: b.sign.level, height: b.sign.height || 1.05,
      // Настоящая маленькая вывеска на стене, не крупное название поверх вида.
      texture: kind === "motel" && b.sign.level != null ? signTexture(b.sign.text || "") : null,
    } : null;
    return {
      b, kind, h, style, roofH, front, sign,
      wall: WALL_RGB[b.wall || "siding"] || WALL_RGB.siding,
      roof: ROOF_RGB[b.roof || "grey"] || ROOF_RGB.grey,
      lit: b.lit != null ? b.lit : 0.5,
      win: b.winColor ? b.winColor.map(rgb) : WARM,
      seed: b.id * 13 + 7,
      // памятные здания подсвечены прожекторами снизу
      flood: ["manor", "tower", "portico", "church", "churchtower", "mayor", "library"].includes(kind),
    };
  }

  /* ---------- спрайты (рисуем в маленьких холстах, альфа 254 = светится) ---------- */
  const spriteCache = {};
  function signTexture(text) {
    return sprite("lettering:" + text, PW.textWidth(text) + 4, 9, (F, g) => {
      g.globalAlpha = 254 / 255;
      PW.drawText(g, text, 2, 2, "#ffffff");
      g.globalAlpha = 1;
    });
  }
  function sprite(key, w, h, draw) {
    if (spriteCache[key]) return spriteCache[key];
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    const F = (x, y, ww, hh, col, glow) => { g.fillStyle = col; g.globalAlpha = glow ? 254 / 255 : 1; g.fillRect(x, y, ww, hh); g.globalAlpha = 1; };
    draw(F, g, w, h);
    const d = new Uint32Array(g.getImageData(0, 0, w, h).data.buffer.slice(0));
    return (spriteCache[key] = { w, h, d });
  }
  function cliffHeight(x,y,falls) {
    const lateral=x-falls.x,depth=y-falls.y;
    const shoulder=Math.min(1,Math.max(0,(Math.abs(lateral)-falls.w*.45)/(falls.w*.8)));
    const rear=depth<0?Math.max(0,1-Math.abs(lateral)/(falls.w*.8)):0;
    const base=falls.height*(1.27+shoulder*.2)+vnoise(x/10,y/12,289)*2;
    return base*(1-rear)+(falls.height+1+vnoise(x/8,y/9,290)*2)*rear;
  }
  function cliffTexture() {
    return sprite("rounded-cliff",320,192,(F)=>{
      for(let y=0;y<192;y++) for(let x=0;x<320;x++){
        const ax=x/28+Math.sin(y*.037)*.27,ay=y/23+Math.sin(x*.031)*.2;
        const gx=Math.floor(ax),gy=Math.floor(ay);
        let d1=1e9,d2=1e9,bx=0,by=0,seed=0;
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
          const cx=gx+i,cy=gy+j;
          const dx=ax-cx-.2-hash(cx,cy,281)*.6,dy=ay-cy-.2-hash(cx,cy,282)*.6;
          const d=dx*dx+dy*dy;
          if(d<d1){d2=d1;d1=d;bx=dx;by=dy;seed=hash(cx,cy,283);}
          else if(d<d2)d2=d;
        }
        const grain=vnoise(x/5,y/5,284);
        let grey=(58+seed*35+grain*11)*Math.max(.75,Math.min(1.18,1-by*.45-bx*.12));
        if(d2-d1<.025+grain*.022)grey*=.7;
        const moss=seed<.42&&by<-.12+grain*.24&&grain>.33;
        const c=moss?[86+(grain-.5)*28,107+(grain-.5)*30,44+(grain-.5)*14]:[grey*.94,grey,grey*1.06];
        F(x,y,1,1,`rgb(${c.map(v=>Math.round(v)).join(",")})`);
      }
    });
  }
  function treeSprite(kind, v) {
    return sprite("tree" + kind + v, 18, 28, (F, g, w, h) => {
      const pal = {
        pine: ["#0a140f", "#11211a", "#1a3224", "#26452f"], cliffpine: ["#12261b","#1c3a28","#2a5237","#3a6a47"], oak: ["#0e1a12", "#172a1b", "#223c26", "#2f5434"],
        autumn: ["#3c3520","#64552e","#92733b","#b3904e"],
        willow: ["#0f1c17", "#172b22", "#21402f", "#2d553e"], crimson: ["#220b11", "#3a121b", "#521a26", "#6e2632"],
      }[kind];
      if (kind === "dead") {
        F(8, 10, 2, 18, "#2e272c");
        for (let i = 0; i < 7; i++) {
          const y = 4 + i * 3, len = 3 + ((i * 5 + v) % 5), dir = i % 2 ? 1 : -1;
          for (let k = 0; k < len; k++) F(9 + dir * k, y - (k >> 1), 1, 1, "#3d3438");
        }
        return;
      }
      F(8, 18, 2, 10, "#2a1d16"); F(8, 18, 1, 10, "#3a2a1e");
      for (let y = 0; y < 22; y++)
        for (let x = 0; x < w; x++) {
          let inside;
          if (kind === "pine" || kind === "cliffpine") { const half = 1 + (y % 6) * 0.9 + y * 0.28; inside = Math.abs(x - 8.5) < half && y > 0; }
          else { const cy = 9, rx = 8, ry = 9; inside = ((x - 8.5) ** 2) / (rx * rx) + ((y - cy) ** 2) / (ry * ry) < 1 + (hash(x, y, v) - 0.5) * 0.25; }
          if (!inside) continue;
          let l = 0.62 - y / 30 + (8.5 - x) / 26 + (vnoise(x / 2, y / 2, v + 3) - 0.5) * 0.4;
          F(x, y, 1, 1, pal[Math.max(0, Math.min(3, Math.floor(l * 4)))]);
        }
    });
  }
  function spraySprite() {
    return sprite("waterfall-spray", 96, 64, (F, g) => {
      for (let y = 0; y < 64; y++) for (let x = 0; x < 96; x++) {
        const d = ((x - 48) / 46) ** 2 + ((y - 34) / 29) ** 2;
        if (d >= 1) continue;
        const cloud = vnoise(x / 11, y / 9, 183);
        const a = Math.pow(1 - d, 1.7) * (0.25 + cloud * 0.7);
        g.fillStyle = `rgba(211,237,232,${a})`; g.fillRect(x, y, 1, 1);
      }
    });
  }
  const SPR = {
    parkTower: () => sprite("parkTower",45,38,(F)=>{
      F(8,17,3,21,"#9d7044");F(25,17,3,21,"#9d7044");
      F(8,24,20,3,"#c49554");F(8,17,20,2,"#c49554");
      [13,18,23].forEach(x=>F(x,18,2,6,"#c99b5c"));
      for(let y=0;y<15;y++)F(18-y*1.1,y,Math.max(1,y*2.2+2),1,y<8?"#416c60":"#527e6a");
      F(2,14,34,2,"#26463e");
      for(let y=0;y<13;y++){F(27+y,25+y,5,2,"#c17140");F(29+y,25+y,2,2,"#e5a561");}
      F(38,36,7,2,"#84643e");
      for(let y=27;y<37;y+=3)F(12,y,10,1,"#9c7848");
    }),
    parkSwings: () => sprite("parkSwings",42,30,(F)=>{
      F(4,1,34,3,"#b77e49");
      for(let y=3;y<30;y++){F(5-(y-3)*.18,y,2,1,"#b77e49");F(35+(y-3)*.18,y,2,1,"#b77e49");}
      [13,27].forEach(x=>{F(x,4,1,20,"#b3b2a0");F(x+6,4,1,20,"#b3b2a0");F(x-1,24,9,2,"#344c43")});
    }),
    basketHoop: () => sprite("basketHoop",19,36,(F)=>{
      F(9,9,2,27,"#a4b1a3");F(1,1,17,11,"#d7d2ba");F(6,5,8,6,"#b16c47");F(7,6,6,4,"#d7d2ba");
      F(7,12,10,2,"#ce774b");F(8,14,1,4,"#b4c0b2");F(15,14,1,4,"#b4c0b2");F(9,18,6,1,"#b4c0b2");
    }),
    picnic: () => sprite("picnic",36,19,(F)=>{
      F(3,2,30,4,"#a5824d");F(3,2,30,1,"#c0a36e");F(0,12,36,3,"#8b7048");
      for(let y=6;y<19;y++){F(11-(y-6)*.5,y,3,1,"#5e5338");F(22+(y-6)*.5,y,3,1,"#5e5338");}
      F(6,16,24,2,"#645338");
    }),
    parkBench: () => sprite("parkBench",34,21,(F)=>{
      F(2,1,30,4,"#9d7548");F(2,6,30,4,"#9d7548");F(0,12,34,4,"#af8450");
      F(5,5,2,16,"#293c34");F(27,5,2,16,"#293c34");F(2,1,30,1,"#c29b61");
    }),
    lamp: () => sprite("lamp", 5, 18, (F) => { F(2, 3, 1, 15, "#17141c"); F(0, 2, 5, 1, "#2a2630"); F(1, 1, 3, 2, "#ffe7a8", 1); F(1, 17, 3, 1, "#0d0b10"); }),
    lampOff: () => sprite("lampOff", 5, 18, (F) => { F(2, 3, 1, 15, "#17141c"); F(0, 2, 5, 1, "#2a2630"); F(1, 1, 3, 2, "#4a4236"); }),
    // фонтан: чаша на ножке и струя; бассейн с бортиком — сама мостовая
    fountain: () => sprite("fountain", 14, 20, (F) => {
      F(5, 12, 4, 8, "#6a6574"); F(5, 12, 1, 8, "#8a8494"); F(4, 18, 6, 2, "#57525f");
      F(1, 9, 12, 3, "#77727e"); F(1, 9, 12, 1, "#a8a2b0"); F(2, 12, 10, 1, "#4a4652");
      F(2, 8, 10, 1, "#7fc9c4", 1);
      F(6, 1, 2, 8, "#cfeaf2", 1); F(5, 3, 1, 4, "#9cc8d8", 1); F(8, 3, 1, 4, "#9cc8d8", 1); F(6, 0, 2, 1, "#ffffff", 1);
    }),
    statue: () => sprite("statue", 6, 14, (F) => { F(0, 10, 6, 4, "#4a4652"); F(1, 3, 4, 7, "#8a8494"); F(2, 0, 2, 3, "#a8a2b0"); F(0, 4, 1, 3, "#8a8494"); }),
    grave: () => sprite("grave", 5, 6, (F) => { F(0, 1, 5, 5, "#6a6572"); F(1, 0, 3, 1, "#8a8494"); F(0, 5, 5, 1, "#3a3640"); }),
    cross: () => sprite("cross", 5, 8, (F) => { F(2, 0, 1, 8, "#8a8494"); F(0, 2, 5, 1, "#8a8494"); }),
    candle: () => sprite("candle", 3, 6, (F) => { F(1, 2, 1, 4, "#d8d0c0"); F(1, 0, 1, 2, "#ffcf5a", 1); }),
    cauldron: () => sprite("cauldron", 10, 8, (F) => { F(1, 2, 8, 6, "#151218"); F(0, 2, 10, 1, "#2a2430"); F(2, 1, 6, 2, "#58c26a", 1); F(3, 0, 3, 1, "#a4f0a0", 1); }),
    truck: () => sprite("truck", 26, 11, (F) => { F(0, 0, 18, 8, "#b8b4bc"); F(1, 1, 16, 6, "#8a2a2a"); F(19, 2, 7, 6, "#2b2e3a"); F(20, 3, 3, 2, "#6a8ab0"); F(25, 5, 1, 2, "#fff2c0", 1); F(2, 8, 3, 3, "#111"); F(13, 8, 3, 3, "#111"); F(21, 8, 3, 3, "#111"); }),
    car: () => sprite("car", 12, 6, (F) => { F(0, 2, 12, 3, "#3a3a44"); F(2, 0, 7, 2, "#2a2a32"); F(3, 0, 5, 1, "#5a7090"); F(1, 5, 2, 1, "#111"); F(9, 5, 2, 1, "#111"); F(11, 3, 1, 1, "#fff2c0", 1); F(0, 3, 1, 1, "#ff2a3a", 1); }),
    police: () => sprite("police", 12, 7, (F) => { F(0, 3, 12, 3, "#e4e2ea"); F(2, 1, 7, 2, "#d0ccd8"); F(3, 1, 5, 1, "#5a7090"); F(4, 0, 2, 1, "#ff2a3a", 1); F(6, 0, 2, 1, "#3a6aff", 1); F(1, 6, 2, 1, "#111"); F(9, 6, 2, 1, "#111"); F(0, 4, 12, 1, "#1a2a60"); }),
    campfire: () => sprite("campfire", 10, 9, (F) => { F(0, 7, 10, 2, "#3a2418"); F(2, 6, 6, 1, "#4a2e1c"); F(3, 3, 4, 4, "#ff8a2a", 1); F(4, 1, 2, 3, "#ffd36a", 1); F(4, 0, 1, 1, "#fff2c0", 1); }),
    sign: () => sprite("sign", 9, 9, (F) => { F(4, 3, 1, 6, "#3a2a1e"); F(0, 1, 9, 3, "#5a4030"); F(1, 2, 7, 1, "#8a6a4a"); }),
    boulder: () => sprite("mossy-boulder", 48, 32, (F) => {
      for (let y = 1; y < 32; y++) for (let x = 1; x < 48; x++) {
        const n=vnoise(x/9,y/7,177);
        const edge = ((x - 24) / 23) ** 2 + ((y - 21) / 19) ** 2;
        if (edge > 1 + (n-.5)*.15) continue;
        const moss = y < 11 + vnoise(x/5,y/6,178)*5;
        const shade=Math.max(0,Math.min(1,.95-x/70-y/58+n*.2));
        const c = moss ? [79+shade*43,106+shade*37,51+shade*7] :
          [54+shade*71,58+shade*73,66+shade*74];
        F(x, y, 1, 1, `rgb(${c.map(Math.round).join(",")})`);
      }
    }),
    spire: () => sprite("spire", 11, 48, (F) => {
      for (let y = 7; y < 48; y++) {
        const half = Math.min(5, (y - 7) * 0.13 + 0.5);
        const x0 = Math.round(5.5 - half), wd = Math.max(1, Math.round(half * 2));
        F(x0, y, wd, 1, y % 5 === 0 ? "#4a5266" : "#353b4c");
        F(x0, y, 1, 1, "#8a94b0", 1); // край подсвечен луной
      }
      F(5, 0, 1, 8, "#ffe9b0", 1); F(3, 2, 5, 1, "#ffe9b0", 1);
    }),
    usflag: () => sprite("usflag", 23, 32, (F) => {
      F(0, 30, 5, 2, "#77727e"); F(2, 0, 1, 31, "#b8b4bc");
      for (let row = 0; row < 13; row++) F(3, 1 + row, 20, 1, row % 2 ? "#eee7dc" : "#b33b49");
      F(3, 1, 8, 7, "#263c70");
      for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++)
        if ((row + col) % 2 === 0) F(4 + col * 2, 2 + row, 1, 1, "#eee7dc");
    }),
    flag: () => sprite("flag", 10, 14, (F) => { F(0, 0, 1, 14, "#2a2630"); F(1, 1, 8, 5, "#8a1426"); F(1, 1, 8, 1, "#c3243a"); F(4, 3, 2, 1, "#d8c070"); }),
    motelsign: () => sprite("motelsign", 29, 30, (F, g) => {
      F(14, 10, 1, 20, "#2a2630"); F(13, 29, 3, 1, "#111");
      F(0, 0, 29, 10, "#1a0a10"); F(0, 0, 29, 1, "#ff3b54", 1); F(0, 9, 29, 1, "#ff3b54", 1); F(0, 0, 1, 10, "#ff3b54", 1); F(28, 0, 1, 10, "#ff3b54", 1);
      g.globalAlpha = 254 / 255;
      PW.drawText(g, "МОТЕЛЬ", 2, 2, "#ff6a7c");
      g.globalAlpha = 1;
    }),
    // радиоузел: решётчатая мачта с красным огнём и тарелка — как на карте сверху
    radiomast: () => sprite("radiomast", 7, 40, (F) => {
      F(1, 3, 1, 37, "#8a8698"); F(5, 3, 1, 37, "#8a8698");
      for (let y = 5; y < 40; y += 4) { F(2, y, 3, 1, "#6a6678"); F(3, y + 1, 1, 1, "#6a6678"); F(2, y + 2, 1, 1, "#6a6678"); F(4, y + 2, 1, 1, "#6a6678"); }
      F(0, 2, 7, 1, "#6a6674");
      F(2, 0, 3, 2, "#ff3b3b", 1);
    }),
    radiodish: () => sprite("radiodish", 9, 24, (F) => {
      F(1, 1, 7, 6, "#a09dab"); F(0, 2, 1, 4, "#a09dab"); F(2, 2, 5, 4, "#6e6b78"); F(4, 3, 1, 2, "#c4c1cc");
      F(4, 7, 1, 17, "#6a6678"); F(2, 23, 5, 1, "#46424f");
    }),
    pin: () => sprite("pin", 11, 13, (F) => {
      const P = ["...#####...", "..#ooooo#..", ".#ooooooo#.", "#ooooooooo#", "#ooooooooo#", "#ooooooooo#", "#ooooooooo#", "#ooooooooo#", ".#ooooooo#.", "..#ooooo#..", "...##o##...", "....#o#....", ".....#....."];
      P.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== ".") F(x, y, 1, 1, ch === "#" ? "#ffd3d8" : "#c2142c", 1); }));
    }),
    pinDim: () => sprite("pinDim", 11, 13, (F) => {
      const P = ["...#####...", "..#ooooo#..", ".#ooooooo#.", "#ooooooooo#", "#ooooooooo#", "#ooooooooo#", "#ooooooooo#", "#ooooooooo#", ".#ooooooo#.", "..#ooooo#..", "...##o##...", "....#o#....", ".....#....."];
      P.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== ".") F(x, y, 1, 1, ch === "#" ? "#ff9ba4" : "#2a0c16", 1); }));
    }),
  };
  const SPR_H = { parkTower:8.5, parkSwings:5.6, basketHoop:6.2, picnic:2, parkBench:1.7, lamp: 5.5, lampOff: 5.5, fountain: 3.4, statue: 3.2, grave: 1.1, cross: 1.6, candle: 0.6, cauldron: 1.3, truck: 4.2, car: 1.7, police: 1.9, campfire: 1.3, sign: 2, boulder: 3.6, spire: 34, flag: 5, usflag: 7, motelsign: 9, pin: 2.6, pinDim: 2.6 };

  // фонарь прямо перед вывеской заслоняет буквы — такие на улице не ставим
  function blocksSign(B, x, y) {
    for (const m of B) {
      if (!m || !m.sign) continue;
      const b = m.b, sd = m.front.side, half = m.sign.half + 4;
      let n, u;
      if (sd === "S") { n = y - (b.y + b.h); u = x; }
      else if (sd === "N") { n = b.y - y; u = x; }
      else if (sd === "W") { n = b.x - x; u = y; }
      else { n = x - (b.x + b.w); u = y; }
      if (n > -1 && n < 48 && Math.abs(u - m.front.u) < half) return true;
    }
    return false;
  }

  function buildSprites(world, B) {
    const list = [];
    const falls = world.emitters.find((e) => e.type === "falls");
    if (falls) {
      const k = world.W / 900;
      for(let row=0;row<2;row++) for(let x=169;x<=246;x+=5) {
        const y=144-row*9+Math.sin(x*.5)*2;
        const xx=x*k,yy=y*k;
        list.push({x:xx,y:yy,s:treeSprite("cliffpine",(x+row)%3|0),
          h:14+hash(x,row,291)*8,z:cliffHeight(xx,yy,falls)-.3,tree:true,cliffTree:true});
      }
    }
    if (falls) for (let i = 0; i < 9; i++) {
      const u = i<6?(i-2.5)*4:(i-7)*6;
      list.push({ x: falls.x + u, y: falls.y + 16 + (i % 3) * 2,
        s: spraySprite(), h: i<6?8.1:4.5, z: i<6?-2.5:3+(i%3)*2,
        mist: true, phase: i * 1.7 });
    }
    for (const t of world.trees) {
      const kind = t.kind || "oak";
      list.push({ x: t.x, y: t.y, s: treeSprite(kind, Math.floor(hash(t.x, t.y, 1) * 3)), h: kind === "pine" ? 11 + (t.r || 5) * 0.6 : 8 + (t.r || 5) * 0.5, z: 0, tree: true });
    }
    for (const m of B) if (m && m.kind === "radio") {
      const b = m.b, z = m.h + m.roofH;
      list.push({ x: b.x + 6, y: b.y + 3, s: SPR.radiomast(), h: 10, z, beacon: true });
      list.push({ x: b.x + b.w - 7, y: b.y + 4, s: SPR.radiodish(), h: 7, z });
    }
    for (const l of world.lamps) if (!blocksSign(B, l.x + 0.5, l.y + 0.5)) list.push({ x: l.x, y: l.y, s: l.broken ? SPR.lampOff() : SPR.lamp(), h: SPR_H.lamp, z: 0, lamp: !l.broken, flick: l.broken });
    for (const p of world.props) {
      let k = p.type;
      if (k === "grave") k = p.cross ? "cross" : "grave";
      if (!SPR[k]) continue;
      const it = { x: p.x + (k === "truck" ? (p.vertical ? 3 : 11) : 0), y: p.y + (k === "truck" ? (p.vertical ? 11 : 3) : 0), s: SPR[k](), h: p.size || SPR_H[k], z: p.z || 0, kind: k };
      if (k === "candle" || k === "campfire" || k === "cauldron") it.glow = k === "cauldron" ? [90, 255, 120] : [255, 170, 80];
      if (k === "police") it.police = true;
      list.push(it);
    }
    return list;
  }

  /* ---------- небо ---------- */
  let skyTex = null;
  const SKY_W = 1024, SKY_H = 200;
  function makeSky() {
    const d = new Uint32Array(SKY_W * SKY_H);
    for (let y = 0; y < SKY_H; y++) {
      const t = y / SKY_H; // 0 = горизонт
      for (let x = 0; x < SKY_W; x++) {
        const n = vnoise(x / 60, y / 14, 91) * 0.6 + vnoise(x / 20, y / 6, 92) * 0.4;
        let r = 46 - t * 36, g = 14 - t * 8, b = 40 - t * 14;
        // облака
        if (n > 0.62 && t > 0.15) { const k = (n - 0.62) * 2.2; r += 30 * k; g += 18 * k; b += 34 * k; }
        // звёзды
        const hs = hash(x, y, 93);
        if (t > 0.12 && hs > 0.9965) { const v = 120 + hash(x, y, 94) * 135; r = v; g = v; b = v + 20; }
        // пиксельные полосы у горизонта
        if (t < 0.18) { const band = Math.floor(t * 30) / 30; r += (0.18 - band) * 160; g += (0.18 - band) * 30; b += (0.18 - band) * 50; }
        d[y * SKY_W + x] = pk(r, g, b);
      }
    }
    // луна (на северо-востоке), красноватая, с кратерами
    const mx = Math.round(SKY_W * 0.81), my = Math.round(SKY_H * 0.58), mr = 17;
    for (let y = -mr - 14; y <= mr + 14; y++)
      for (let x = -mr - 14; x <= mr + 14; x++) {
        const dd = Math.sqrt(x * x + y * y);
        const i = (my + y) * SKY_W + ((mx + x + SKY_W) % SKY_W);
        if (my + y < 0 || my + y >= SKY_H) continue;
        if (dd <= mr) {
          let l = 0.82 + (-x - y) / (mr * 6) - (vnoise((x + 40) / 4, (y + 40) / 4, 95) > 0.62 ? 0.16 : 0);
          d[i] = pk(236 * l, 196 * l, 186 * l);
        } else if (dd < mr + 14) {
          const k = Math.floor((1 - (dd - mr) / 14) * 4) / 4;
          const c = d[i];
          d[i] = pk((c & 255) + 70 * k, ((c >> 8) & 255) + 20 * k, ((c >> 16) & 255) + 26 * k);
        }
      }
    return d;
  }

  /* ---------- руки персонажа ---------- */
  const handCache = {};
  function hands(type) {
    if (handCache[type]) return handCache[type];
    const c = document.createElement("canvas");
    c.width = 44; c.height = 40;
    const g = c.getContext("2d");
    const F = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    if (type === "human") {
      // рука с фонарём
      F(26, 22, 12, 18, "#34425e"); F(27, 22, 10, 2, "#4b5d82");
      F(25, 16, 12, 8, "#e3b58e"); F(25, 16, 12, 2, "#f0c8a2"); F(24, 18, 2, 5, "#b98a68");
      F(29, 6, 2, 11, "#2a2228");
      F(22, 0, 16, 3, "#2a2228"); F(23, 3, 14, 12, "#3a2e26"); F(25, 4, 10, 10, "#ffcf5a"); F(27, 5, 6, 8, "#fff2c0"); F(22, 14, 16, 2, "#2a2228");
      F(29, -1, 2, 2, "#2a2228");
    } else if (type === "vampire") {
      F(24, 22, 14, 18, "#17121c"); F(24, 22, 14, 2, "#a3132c");
      F(23, 12, 14, 11, "#ddd8ea"); F(23, 12, 14, 2, "#efeaf8");
      for (let i = 0; i < 4; i++) { F(23 + i * 3, 6 + (i === 1 || i === 2 ? -2 : 0), 2, 7 - (i === 1 || i === 2 ? -2 : 0), "#ddd8ea"); F(23 + i * 3, 4 + (i === 1 || i === 2 ? -2 : 0), 2, 3, "#3a0a14"); }
      F(29, 15, 3, 2, "#a3132c"); F(30, 15, 1, 1, "#ff6a80");
    } else {
      F(22, 20, 18, 20, "#5e4c3d"); F(23, 21, 16, 3, "#86705a");
      F(21, 10, 18, 12, "#86705a"); F(22, 10, 16, 3, "#a08a72");
      for (let i = 0; i < 4; i++) { F(22 + i * 4, 6, 3, 5, "#86705a"); F(23 + i * 4, 3, 1, 4, "#e9e1d6"); }
      F(26, 14, 6, 5, "#3b2e25");
    }
    return (handCache[type] = c);
  }

  /* ---------- фасады ---------- */
  const C = [0, 0, 0];
  let EMIT = 0, SOFT = 0; // SOFT — камень у водопада: в лунном свете, меньше тонет в тумане
  const FACE_OF = { N: 0, E: 1, S: 2, W: 3 };
  function set(r, g, b) { C[0] = r; C[1] = g; C[2] = b; return C; }
  function setA(a, k) { C[0] = a[0] * k; C[1] = a[1] * k; C[2] = a[2] * k; return C; }

  // высота крыши над карнизом в точке (x, y) следа дома — настоящая поверхность, видна с любой стороны
  function roofZ(m, x, y) {
    const b = m.b, H = m.roofH;
    const tx = Math.max(0, Math.min(1, (x - b.x) / b.w)), ty = Math.max(0, Math.min(1, (y - b.y) / b.h));
    switch (m.style) {
      case "gable": return H * (1 - Math.abs(2 * ty - 1));
      case "gableV": return H * (1 - Math.abs(2 * tx - 1));
      case "hip": {
        const e = Math.min(tx * b.w, (1 - tx) * b.w, ty * b.h, (1 - ty) * b.h);
        return Math.min(H, (e * H * 2) / Math.min(b.w, b.h));
      }
      case "pyramid": return H * (1 - Math.max(Math.abs(2 * tx - 1), Math.abs(2 * ty - 1)));
      default: return 0;
    }
  }
  function wallTop(m, u, face, hx, hy) {
    let e = m.style === "flat" ? m.roofH : roofZ(m, hx, hy);
    if (m.kind === "mayor") {
      // как на фото: ровный парапет, угловые блоки и центральная часть чуть выше
      const along = face === 0 || face === 2, s0 = along ? m.b.x : m.b.y, len = along ? m.b.w : m.b.h;
      const eu = Math.min(u - s0, s0 + len - u);
      if (face === FACE_OF[m.front.side] && Math.abs(u - m.front.u) < 12) return 2.1;
      return eu < 6 ? 1.5 : 1.0;
    }
    if (m.kind === "police" || m.kind === "motel") return m.b.lobby ? 0.5 : 0.8;
    if (m.kind === "clinic" && face === FACE_OF[m.front.side]) {
      const du = u - m.front.u;
      if (du > 13 && du < 25) return 3.4; // светлый объём с крестом
      return 0.8;
    }
    if (m.kind === "library" && face === FACE_OF[m.front.side]) {
      const p = 4.5 * (1 - Math.abs(u - m.front.u) / 16);
      if (p > e) e = p;
    }
    return e;
  }

  // Мэрия по фото: два высоких этажа красного кирпича, светлый карниз,
  // строгие окна с переплётами и каменный портал с маленьким фронтоном
  function mayorFacade(m, u, v, face, top, isFront, du, s0, len, eu) {
    const h = m.h, wc = m.wall, CREAM = [206, 192, 164];
    if (v > h) {
      if (v > top - 0.28) return setA(CREAM, 1); // светлая кромка парапета
      return setA(wc, 0.92);
    }
    if (v > h - 0.85) return v < h - 0.7 ? setA(CREAM, 0.62) : setA(CREAM, 0.95); // карниз
    if (v < 0.75) return set(118, 110, 100); // каменный цоколь
    const c = isFront ? du : u - (s0 + len / 2);
    if (isFront) {
      // портал: пилястры, антаблемент, фронтон
      const ad = Math.abs(du);
      if (ad < 3.6 && v < 6.8) {
        const ped = 5.6 + 1.2 * (1 - ad / 3.6);
        if (v > 5.6) return v < ped ? (v > ped - 0.22 ? setA(CREAM, 1.08) : setA(CREAM, 0.86)) : setA(wc, 1);
        if (v > 5.0) return setA(CREAM, v > 5.4 ? 0.7 : 1);
        if (ad > 2.4) return setA(CREAM, ad > 3.45 ? 0.72 : 0.96);
        if (v > 3.85) { // фрамуга над дверью
          if (v < 4.0 || v > 4.85 || ad > 2.05 || Math.abs(((du + 6) % 0.85) - 0.42) < 0.05) return setA(CREAM, 0.8);
          if (v > 4.85) return setA(CREAM, 0.9);
          EMIT = 1; return set(240, 190, 120);
        }
        if (ad > 1.5) return setA(CREAM, 0.8);
        if (ad < 0.06 || ad > 1.38 || v > 3.72) return set(36, 24, 18);
        const pv = v % 1.25; // филёнки двери
        if (pv < 0.12 || Math.abs(ad - 0.72) > 0.5) return set(58, 36, 24);
        return set(74, 48, 32);
      }
      // центральная часть слегка выступает — тонкая тень по её краям
      if (Math.abs(Math.abs(du) - 12) < 0.18) return setA(wc, 0.62);
    }
    if (eu < 0.5) return setA(wc, 1.1);
    // окна: шаг 5, по два этажа
    const bi = Math.round(c / 5), bu = c - bi * 5;
    if (Math.abs(bu) < 1.25 && eu > 2) {
      const fh = (h - 0.85 - 0.75) / 2;
      const fl = Math.floor((v - 0.75) / fh), fv = v - 0.75 - fl * fh;
      const w0 = fh * 0.24, w1 = fh * 0.86;
      if (fv > w0 - 0.24 && fv < w0 && Math.abs(bu) < 1.25) return setA(CREAM, 0.95); // подоконник
      if (fv >= w0 && fv < w1 && Math.abs(bu) < 1.08) {
        if (Math.abs(bu) > 0.92 || fv > w1 - 0.14) return set(40, 28, 24);
        if (Math.abs(bu) < 0.06 || Math.abs(fv - (w0 + (w1 - w0) * 0.42)) < 0.06 || Math.abs(fv - (w0 + (w1 - w0) * 0.72)) < 0.05) return set(48, 36, 32);
        if (hash(bi + 40, fl, m.seed) < 0.22) { EMIT = 1; return set(236, 186, 112); }
        return set(24, 30, 42);
      }
    }
    return setA(wc, 1);
  }

  // Клиника по фото: светлая штукатурка, ленточные окна, высокий объём с зелёным крестом,
  // стеклянный вход под плоским козырьком на двух опорах
  function clinicFacade(m, u, v, face, top, isFront, du, s0, len, eu) {
    const h = m.h, ST = [158, 150, 132];
    if (v > h) {
      if (isFront && du > 13 && du < 25) {
        const cx = du - 19, cy = v - (h + 1.6);
        if ((Math.abs(cx) < 1.5 && Math.abs(cy) < 0.5) || (Math.abs(cx) < 0.5 && Math.abs(cy) < 1.5)) { EMIT = 1; return set(72, 220, 112); }
        if (Math.abs(du - 13.2) < 0.2) return setA(ST, 0.7);
      }
      return setA(ST, v > top - 0.22 ? 1.12 : 0.96);
    }
    if (v < 0.4) return setA(ST, 0.6);
    if (isFront && du > 13 && du < 25 && Math.abs(du - 13.2) < 0.2) return setA(ST, 0.7);
    if (isFront && Math.abs(du) < 7.2) {
      const ad = Math.abs(du);
      if (v > 3.7 && v < 4.5) { // козырёк
        if (v > 4.3) return set(150, 148, 146);
        if (v < 3.88) { EMIT = 1; return set(168, 112, 70); }
        return set(118, 116, 116);
      }
      if (v <= 3.7) {
        if (ad > 6.2 && ad < 6.9) return setA(ST, 1.08); // опоры
        if (ad < 4.6 && v > 0.4 && v < 3.4) { // стеклянный вход, внутри светло
          if (ad > 4.45 || v > 3.25 || Math.abs((du + 9) % 1.5 - 0.75) < 0.05 || ad < 0.05) return set(64, 66, 70);
          EMIT = 1; return v < 1.1 ? set(150, 128, 104) : set(214, 200, 172);
        }
        return setA(ST, 0.66);
      }
    }
    if (eu < 0.4) return setA(ST, 1.06);
    if (isFront && du > 13 && du < 25) { // высокий объём: узкие вертикальные окна
      const bu = ((du - 13) % 3) - 1.5;
      if (Math.abs(bu) < 0.6 && v > 1.2 && v < h - 1.2 && (v % 4.4) > 0.8) { if (Math.abs(bu) > 0.5) return set(64, 66, 70); return set(28, 40, 48); }
      return setA(ST, 1.04);
    }
    // ленточные окна по этажам, простенки через каждые 14
    const fh = (h - 0.4) / 2, fl = Math.floor((v - 0.4) / fh), fv = v - 0.4 - fl * fh;
    const pu = (((u - s0) % 14) + 14) % 14;
    if (fv > fh * 0.24 && fv < fh * 0.78 && pu > 1.2 && eu > 1.4) {
      if (fv < fh * 0.24 + 0.12 || fv > fh * 0.78 - 0.12) return set(70, 72, 78);
      const pane = Math.floor(u / 2.2);
      if (Math.abs((u % 2.2) - 1.1) > 1.02) return set(70, 72, 78);
      if (hash(pane, fl, m.seed) < 0.3) { EMIT = 1; return set(196, 214, 212); }
      return set(30, 42, 50);
    }
    return setA(ST, 1);
  }

  // Полицейский участок по фото: одноэтажный из светлого кирпича, тёмная кромка крыши,
  // большое витринное окно, стеклянный вход под тёмным козырьком, синий щит-эмблема
  function policeFacade(m, u, v, face, top, isFront, du, s0, len, eu) {
    const h = m.h, BR = [150, 134, 104], TRIM = [52, 54, 62];
    if (v > h) return v > top - 0.3 ? setA(TRIM, 1) : setA(BR, 0.96);
    if (v > h - 0.25) return setA(TRIM, 1.1);
    if (v < 0.35) return setA(BR, 0.66);
    if (eu < 0.4) return setA(BR, 1.08);
    if (isFront) {
      const ad = Math.abs(du);
      if (ad < 3.7 && v > 3.55 && v < 4.05) return v > 3.9 ? setA(TRIM, 1.25) : setA(TRIM, 0.9); // козырёк
      if (ad < 2.3 && v < 3.3) { // стеклянные двери
        if (ad > 2.1 || v > 3.1 || ad < 0.07 || Math.abs(v - 2.2) < 0.06) return set(46, 48, 54);
        EMIT = 1; return v < 1 ? set(150, 136, 112) : set(212, 202, 176);
      }
      if (du > 2.9 && du < 4.3 && v > 2.0 && v < 3.4) { // эмблема
        const cx = du - 3.6, cy = v - 2.0, wdt = cy > 0.5 ? 0.62 : 0.62 * (cy / 0.5) + 0.04;
        if (Math.abs(cx) < wdt) {
          if (Math.abs(cx) > wdt - 0.12 || cy > 1.28) { EMIT = 1; return set(212, 180, 92); }
          if (Math.hypot(cx, cy - 0.78) < 0.2) { EMIT = 1; return set(220, 196, 120); }
          EMIT = 1; return set(36, 56, 112);
        }
      }
      if (du < -3 && du > -4 && v > 3.3 && v < 3.8) { EMIT = 1; return set(255, 214, 150); } // фонарь у двери
      // большое окно слева от входа
      if (du < -5 && du > -24 && v > 1.1 && v < 4.4) {
        if (v < 1.25 || v > 4.25 || du > -5.15 || du < -23.85 || Math.abs(((du + 24) % 4.7) - 2.35) > 2.27) return set(46, 48, 54);
        const pane = Math.floor((du + 24) / 4.7);
        if (hash(pane, 3, m.seed) < 0.55) { EMIT = 1; return v < 2.2 ? set(150, 138, 112) : set(204, 194, 166); }
        return set(26, 34, 44);
      }
    }
    // остальное — редкие узкие окна
    const c = u - s0, wi = Math.floor(c / 9), wu = c - wi * 9;
    if (wu > 3.6 && wu < 5.4 && v > 1.6 && v < 4.0 && eu > 2 && !(isFront && du > -25 && du < 5)) {
      if (wu < 3.75 || wu > 5.25 || v > 3.85 || v < 1.75) return set(46, 48, 54);
      if (hash(wi, 5, m.seed) < 0.3) { EMIT = 1; return set(210, 196, 160); }
      return set(26, 34, 44);
    }
    return setA(BR, 1);
  }

  // дома Жилого района по фото: крашеная обшивка пастельных тонов, белые наличники,
  // крыльцо-веранда с белыми столбиками и перилами со стороны улицы
  const PASTEL = [[92, 110, 96], [86, 104, 120], [134, 126, 104], [84, 104, 80], [128, 118, 88], [112, 100, 112]];
  function porchHouse(m, u, v, face, top, s0, len, eu) {
    const h = m.h, b = m.b, wc = PASTEL[b.porch - 1], TR = [176, 172, 160];
    const isFront = face === FACE_OF[b.frontSide];
    if (v > h) {
      if (m.style === "flat") return setA(wc, 0.9);
      if (v > top - 0.32) return setA(m.roof, 0.7);
      return setA(wc, Math.abs(u - (s0 + len / 2)) < 0.7 && v > h + 0.9 && v < h + 2.1 && top - h > 2.6 ? 0.35 : 0.9);
    }
    if (v > h - 0.3) return setA(TR, 0.9); // карнизная доска
    if (v < 0.3) return setA(wc, 0.55);
    if (eu < 0.35) return setA(TR, 0.95); // угловые наличники
    const cu = u - (s0 + len / 2);
    if (isFront) {
      const span = Math.min(len / 2 - 1.2, 6.5), ac = Math.abs(cu);
      if (ac < span + 0.2) {
        if (v > 2.85 && v < 3.3) return v > 3.15 ? setA(m.roof, 0.8) : setA(TR, 0.85); // навес веранды
        if (v <= 2.85) {
          const pp = ((ac + 0.15) % 3.25);
          if (pp < 0.3 && ac > 1.3) return setA(TR, 1); // столбики
          if (ac > 1.3 && v > 0.92 && v < 1.04) return setA(TR, 1); // перила
          if (ac > 1.3 && v < 0.92 && v > 0.3 && (ac * 2.4) % 1 < 0.28) return setA(TR, 0.8);
          if (ac < 0.75 && v < 2.35) { // дверь
            if (ac > 0.62 || v > 2.22) return setA(TR, 0.95);
            if (v > 1.55 && ac < 0.45 && hash(b.id, 2, 3) < m.lit + 0.3) { EMIT = 1; return set(250, 196, 120); }
            return set(52, 40, 34);
          }
          if (v < 0.3) return set(70, 54, 40);
        }
      }
    }
    // окна с белыми наличниками
    const n = Math.max(1, Math.floor((len - 1.6) / 3.6));
    const off = (len - n * 3.6) / 2, ci = Math.floor((u - s0 - off) / 3.6), wu = u - s0 - off - ci * 3.6;
    if (ci >= 0 && ci < n && !(isFront && Math.abs(cu) < 1.4)) {
      const y0 = 1.15, y1 = Math.min(2.65, h - 0.9);
      if (wu > 1.0 && wu < 2.6 && v > y0 - 0.12 && v < y1 + 0.12) {
        if (wu < 1.14 || wu > 2.46 || v < y0 || v > y1) return setA(TR, 0.95);
        if (Math.abs(wu - 1.8) < 0.05 || Math.abs(v - (y0 + y1) / 2) < 0.05) return setA(TR, 0.8);
        if (hash(ci + s0, face, m.seed) < m.lit) { EMIT = 1; return set(244, 190, 118); }
        return set(26, 32, 44);
      }
    }
    // обшивка: мягкие горизонтальные доски
    return setA(wc, (v % 0.62) < 0.07 ? 0.88 : 1);
  }

  // Мотель по фото: два этажа светлой штукатурки, тёмно-зелёные двери и карниз,
  // галерея второго этажа с перилами, наружная лестница, у каждой двери фонарик;
  // слева низкий корпус ресепшена с витриной и красным автоматом
  function motelFacade(m, u, v, face, top, isFront, du, s0, len, eu) {
    const h = m.h, b = m.b, WL = [170, 162, 140], GR = [40, 76, 62];
    const front = face === 2;
    if (v > h) return v > top - 0.3 ? setA(GR, 1.1) : setA(WL, 0.8);
    if (v > h - 0.35) return setA(GR, 1);
    if (v < 0.3) return setA(WL, 0.62);
    if (eu < 0.35) return setA(WL, 1.08);
    const c = u - s0;
    if (b.lobby) {
      if (front) {
        if (c > 1.2 && c < len * 0.55 && v > 0.7 && v < 2.6) { // витрина
          if (v < 0.85 || v > 2.45 || ((c - 1.2) % 3.2) < 0.14) return setA(GR, 0.9);
          EMIT = 1; return v < 1.3 ? set(170, 150, 110) : set(236, 214, 160);
        }
        const dc = len * 0.55 + 1.2;
        if (c > dc && c < dc + 1.4 && v < 2.5) { if (c < dc + 0.12 || c > dc + 1.28 || v > 2.38) return setA(GR, 1); EMIT = 1; return set(220, 200, 150); }
        const vc = dc + 2.1;
        if (c > vc && c < vc + 1.1 && v > 0.3 && v < 2.4) { // автомат с газировкой
          EMIT = 1;
          if (Math.abs(c - (vc + 0.4)) < 0.12 && v > 0.8 && v < 2.1) return set(240, 236, 230);
          return set(196, 40, 46);
        }
      }
      return setA(WL, 1);
    }
    if (front || face === 0) {
      const g2 = v > 3.6 ? 1 : 0, base = g2 ? 3.6 : 0, fv = v - base;
      // галерея второго этажа: настил и перила
      if (front && v > 3.32 && v < 3.6) return v > 3.5 ? setA(GR, 1.2) : setA(GR, 0.75);
      if (front && v > 3.6 && v < 4.65 && eu > 0.6) {
        if (v > 4.48) return setA(GR, 1.15);
        if (((c + 0.3) % 0.62) < 0.13 || v < 3.72) return setA(GR, 0.95);
      }
      // наружная лестница на галерею
      const sx = len * 0.58, sc = c - sx;
      if (front && sc > 0 && sc < 6.2 && v < 3.4) {
        const lv = sc * 0.55;
        if (Math.abs(v - lv) < 0.3) return setA(GR, 1.05);
        if (Math.abs(v - lv - 0.95) < 0.09) return setA(GR, 1.2);
        if (v < lv && (sc % 1.2) < 0.12) return setA(GR, 0.8);
      }
      // номера: дверь, окно с занавеской, фонарик
      const bay = Math.floor((c - 1) / 7), bu = c - 1 - bay * 7;
      if (bay >= 0 && c < len - 1.5) {
        if (bu > 1 && bu < 2.5 && fv > 0.15 && fv < 2.6) {
          if (bu < 1.12 || bu > 2.38 || fv > 2.48) return setA(GR, 0.7);
          if (bu > 2.12 && bu < 2.3 && fv > 1.1 && fv < 1.3) return set(210, 178, 112);
          if (bu > 1.45 && bu < 2.05 && fv > 2.02 && fv < 2.18) return set(198, 182, 142);
          return setA(GR, 0.95 + ((fv * 3) % 1 < 0.08 ? -0.15 : 0));
        }
        if (bu > 0.35 && bu < 0.75 && fv > 2.2 && fv < 2.55) { EMIT = 1; return set(255, 214, 150); }
        if (bu > 3.4 && bu < 5.9 && fv > 1.0 && fv < 2.45) {
          if (bu < 3.55 || bu > 5.75 || fv < 1.12 || fv > 2.33 || Math.abs(bu - 4.65) < 0.05) return setA(GR, 0.85);
          if (hash(bay * 2 + g2, face, m.seed) < 0.55) { EMIT = 1; return fv > 2.05 ? set(190, 150, 100) : set(236, 200, 140); }
          return set(26, 32, 40);
        }
      }
    } else if (v > 1.2 && v < 2.4 && (((u - s0) % 6) > 2.4) && (((u - s0) % 6) < 3.6) && eu > 1.5) {
      if (hash(Math.floor((u - s0) / 6), face, m.seed) < 0.4) { EMIT = 1; return set(220, 190, 140); }
      return set(26, 32, 40);
    }
    return setA(WL, 1);
  }

  function facade(m, u, v, face, t, top) {
    const k = m.kind, h = m.h, b = m.b;
    const isFront = face === FACE_OF[m.front.side];
    const du = u - m.front.u;
    const along = face === 0 || face === 2;
    const s0 = along ? b.x : b.y, len = along ? b.w : b.h;
    const eu = Math.min(u - s0, s0 + len - u); // до угла дома
    const wc = m.wall;
    // Original v5 neon frames are decoration, never lettering.
    if(isFront && m.sign && !m.sign.texture) {
      const dh=k==="church"?4.2:2.7,v0=dh+.45,v1=v0+1.05,hw=m.sign.half;
      if(Math.abs(du)<hw && v>v0 && v<v1) {
        const edge=v<v0+.14||v>v1-.14||Math.abs(du)>hw-.14;
        if(edge){EMIT=1;return setA(m.sign.color,.92+.08*Math.sin(t*1.4+m.seed));}
        if(Math.abs(v-(v0+v1)/2)<.07&&Math.abs(du)<hw-.6){EMIT=1;return setA(m.sign.color,.7);}
        return set(16,10,20);
      }
    }
    if (isFront && m.sign && m.sign.texture) {
      const s = m.sign, sv = v - s.level;
      if (Math.abs(du) < s.half && sv > 0 && sv < s.height) {
        const tex = s.texture;
        const tx = Math.min(tex.w - 1, Math.floor((du / (2 * s.half) + 0.5) * tex.w));
        const ty = Math.min(tex.h - 1, Math.floor((1 - sv / s.height) * tex.h));
        if (tex.d[ty * tex.w + tx] >>> 24) { EMIT = 1; return setA(s.color, 1); }
        const edge = Math.abs(du) > s.half - 0.1 || sv < 0.08 || sv > s.height - 0.08;
        if (edge) { EMIT = 1; return setA(s.color, 0.65); }
        return set(18, 25, 30);
      }
    }
    if (k === "police" && isFront && Math.abs(Math.abs(du) - 4.8) < 0.5 && v > 3.8 && v < 4.1) {
      EMIT = 1; return set(66, 130, 255);
    }
    if (k === "mayor") return mayorFacade(m, u, v, face, top, isFront, du, s0, len, eu);
    if (k === "clinic") return clinicFacade(m, u, v, face, top, isFront, du, s0, len, eu);
    if (k === "police") return policeFacade(m, u, v, face, top, isFront, du, s0, len, eu);
    if (k === "motel") return motelFacade(m, u, v, face, top, isFront, du, s0, len, eu);
    if (b.porch) return porchHouse(m, u, v, face, top, s0, len, eu);
    const classic = k === "library";
    // крыша и фронтон
    if (v > h) {
      if (classic && isFront && Math.abs(du) < 14) {
        if (v > top - 0.4) return set(178, 168, 152);
        return set(134, 126, 113);
      }
      if (k === "radio") return setA(m.roof, v > top - 0.18 ? 1.5 : 1.15); // серая плоская крыша, бетонный парапет
      if (m.style === "flat") return setA(wc, v > top - 0.18 ? 0.9 : 0.58); // парапет
      // щипец: стена до конька, по краю — тёмная доска крыши
      if (v > top - 0.32) return setA(m.roof, 0.7);
      return setA(wc, Math.abs(u - (s0 + len / 2)) < 0.7 && v > h + 0.9 && v < h + 2.1 && top - h > 2.6 ? 0.35 : 0.86);
    }
    // карниз и цоколь
    if (v > h - 0.32) return setA(wc, 1.3);
    if (v > h - 0.52) return setA(wc, 0.6);
    if (v < 0.42) return setA(wc, 0.64);
    // заброшенный санаторий: дверь внизу заколочена досками, света за ней нет
    if (k === "sanatorium" && isFront && Math.abs(du) < 1.55 && v < 2.95) {
      if (Math.abs(du) > 1.25 || v > 2.65) return set(46, 30, 24);
      const plank = (v > 0.55 && v < 0.95) || (v > 1.55 && v < 1.95) || Math.abs(du - (v - 1.4) * 0.55) < 0.17;
      if (plank) return set(98 + (hash(Math.floor(u * 3), 3, m.seed) * 18 | 0), 74, 46);
      return set(14, 11, 12);
    }
    // дверь
    const dh = k === "church" ? 4.2 : 2.7, dw = k === "manor" || k === "portico" ? 2.4 : 1.3;
    if (isFront && Math.abs(du) < dw + 0.25 && v < dh + 0.25) {
      if (Math.abs(du) > dw - 0.05 || v > dh - 0.05) return set(46, 30, 24);
      if (Math.abs(du) < 0.06) return set(70, 40, 24);
      EMIT = 1;
      return set(255, 192 - v * 14, 112 - v * 12);
    }
    // вывеска — неоновый короб над входом
    if (m.sign && !m.sign.texture && isFront) {
      const v0 = dh + 0.45, v1 = v0 + 1.05, hw = m.sign.half;
      if (Math.abs(du) < hw && v > v0 && v < v1) {
        const edge = v < v0 + 0.14 || v > v1 - 0.14 || Math.abs(du) > hw - 0.14;
        if (edge) { EMIT = 1; return setA(m.sign.color, 0.92 + 0.08 * Math.sin(t * 1.4 + m.seed)); }
        if (Math.abs(v - (v0 + v1) / 2) < 0.07 && Math.abs(du) < hw - 0.6) { EMIT = 1; return setA(m.sign.color, 0.7); }
        return set(16, 10, 20);
      }
    }
    const col4 = Math.floor(u / 4), fu = u - col4 * 4;
    const fl = Math.floor(v / 4), fv = v - fl * 4;
    switch (k) {
      case "church": {
        // стрельчатые витражи
        const cu = Math.floor(u / 5), uu = u - cu * 5;
        if (uu > 1.6 && uu < 3.4 && v > 3 && v < h - 2.5 - Math.abs(uu - 2.5) * 1.6) {
          if (Math.abs(uu - 2.5) < 0.06 || Math.abs(((v * 2) % 1.5) - 0.75) < 0.05) return set(30, 20, 30);
          EMIT = 1;
          return setA(STAINED[(cu + Math.floor(v / 2)) & 3], 0.82);
        }
        if (isFront && Math.hypot(du, v - (h - 4)) < 2.6) {
          if (Math.hypot(du, v - (h - 4)) > 2.4) return set(60, 56, 50);
          EMIT = 1;
          const a = Math.atan2(v - (h - 4), du);
          return setA(STAINED[(Math.floor((a + 3.2) * 1.9)) & 3], 0.85);
        }
        return eu < 0.5 ? setA(wc, 1.08) : setA(wc, 1);
      }
      case "churchtower": {
        if (v > h - 6 && v < h - 2.5 && fu > 1 && fu < 3) return set(20, 14, 18);
        return setA(wc, 1);
      }
      case "casino": {
        const border = (v > h - 1.6 && v < h - 0.9) || (v > 3.2 && v < 3.7);
        if (border) {
          if ((u % 1.5) < 0.7) { EMIT = 1; return (Math.floor(u / 1.5) + Math.floor(t * 2.5)) % 3 === 0 ? set(255, 232, 160) : set(190, 140, 60); }
          return set(30, 20, 26);
        }
        if (v < 3.2 && fu > 0.6 && fu < 3.4 && v > 0.6) { EMIT = 1; return set(200, 132, 60); }
        return set(38, 26, 36);
      }
      case "cinema": {
        if (isFront && v > 4.4 && v < 6.4 && Math.abs(du) < 12) {
          if (v < 4.75 || v > 6.05) { EMIT = 1; return (Math.floor(u / 1.2) + Math.floor(t * 2.5)) % 2 ? set(255, 220, 150) : set(150, 96, 44); }
          EMIT = 1; return set(240, 228, 200);
        }
        if (isFront && v < 3.8 && v > 0.6) {
          const pc = Math.floor(u / 6), pu = u - pc * 6;
          if (pu > 1 && pu < 4.5) { if (pu < 1.12 || pu > 4.38 || v < 0.72 || v > 3.68) return set(60, 44, 30); EMIT = 1; return setA([[170, 46, 62], [56, 82, 150], [190, 146, 66], [96, 50, 120]][pc & 3], 0.75); }
        }
        break;
      }
      case "diner": {
        if (v < 0.8 && v > 0.25) {
          const checker = (Math.floor(u * 1.4) + Math.floor(v * 4)) & 1;
          return checker ? set(190, 181, 167) : set(40, 38, 43);
        }
        if (v > 4.05 && v < 4.35) return set(176, 44, 53);
        if (v > 0.8 && v < 3.6) { if (fu < 0.18) return set(150, 150, 160); EMIT = 1; return set(255, 214, 160); }
        if (v > 3.75 && v < 3.95) { EMIT = 1; return set(255, 110, 168); }
        break;
      }
      case "bar": case "club": {
        if (k === "bar") {
          // «Смена»: деревянный фасад и тёплые окна, как в интерьере с фото.
          const timber = [72, 48, 34];
          if (v > h - 1.5 && v < h - 1.1) return set(36, 55, 47);
          if (v > 0.85 && v < 2.9 && fu > 0.55 && fu < 3.45) {
            if (fu < 0.7 || fu > 3.3 || Math.abs(fu - 2) < 0.1 || v > 2.75) return set(34, 42, 36);
            EMIT = 1; return set(216, 149, 78);
          }
          return setA(timber, (u % 0.85) < 0.08 ? 0.65 : 1);
        }
        const neon = k === "bar" ? [255, 59, 84] : [255, 79, 176];
        if (v > 0.8 && v < 2.8 && fu > 0.8 && fu < 3.2) { if (fu < 0.95 || fu > 3.05 || v < 0.95 || v > 2.65) return set(24, 18, 26); EMIT = 1; return setA(neon, 0.45); }
        break;
      }
      case "motel": {
        if (isFront || face === 2) {
          const dc = Math.floor(u / 7), duu = u - dc * 7;
          if (duu > 1 && duu < 2.6 && v < 2.6) return set(34, 22, 16);
          if (duu > 3.6 && duu < 5.8 && v > 0.9 && v < 2.4) { if (hash(dc, 1, m.seed) < 0.6) { EMIT = 1; return set(255, 190, 120); } return set(18, 22, 36); }
          if (v > 3 && v < 3.25) return set(60, 40, 30);
        }
        break;
      }
      case "warehouse": {
        if (v < 0.6) return (Math.floor(u * 1.4 + v * 2) & 1) ? set(205, 160, 63) : set(32, 32, 36);
        if (isFront || face === 2) {
          const dc = Math.floor(u / 12), duu = u - dc * 12;
          if (duu > 2 && duu < 9 && v < 6) {
            if (duu < 2.2 || duu > 8.8) return set(182, 142, 61);
            return setA([86, 92, 99], 0.78 + 0.22 * ((Math.floor(v * 3) & 1)));
          }
          if (v > 6.7 && v < 7 && duu > 4 && duu < 7) { EMIT = 1; return set(248, 214, 153); }
        }
        return setA(wc, (u % 0.65) < 0.08 ? 0.68 : 1.12);
      }
      case "clinic": {
        if (isFront && Math.abs(du) < 1.6 && Math.abs(v - (h - 2.4)) < 1.6 && (Math.abs(du) < 0.5 || Math.abs(v - (h - 2.4)) < 0.5)) { EMIT = 1; return set(235, 40, 60); }
        break;
      }
      case "mayor": case "library": case "portico": {
        // портик: колонны только на высоту первых этажей, над ними — антаблемент
        const colTop = k === "portico" ? h - 1.4 : Math.min(h - 3, 7.4);
        if ((isFront && Math.abs(du) < 13) || k === "portico") {
          const cc = (((du + 2) % 4) + 4) % 4;
          if (v < colTop) {
            if (cc < 1.1) {
              if (v > colTop - 0.4 || v < 0.75) return set(206, 196, 180);
              return setA([200, 190, 174], 0.78 + 0.3 * Math.sin((cc / 1.1) * Math.PI));
            }
            if (k === "portico") { EMIT = 1; return set(110, 72, 40); }
            if (cc > 1.7 && cc < 3.4 && v > 1.1 && v < colTop - 1.2) {
              if (cc < 1.82 || cc > 3.28 || v < 1.22 || v > colTop - 1.32 || Math.abs(cc - 2.55) < 0.05) return set(58, 40, 34);
              EMIT = 1; return setA(WARM[(Math.floor(du / 4) + 8) & 3], 0.85);
            }
            return setA(wc, 0.5);
          }
          if (v < colTop + 0.9) return v < colTop + 0.15 ? set(120, 112, 100) : set(178, 168, 152);
        }
        break;
      }
      case "manor": case "tower": {
        if (v > h - 1.2) return set(150, 142, 126);
        const c5 = Math.floor(u / 4.5), f5 = u - c5 * 4.5, r5 = Math.floor(v / 4.8), v5 = v - r5 * 4.8;
        if (f5 > 1.3 && f5 < 3.2 && v5 > 1.1 && v5 < 3.9 - (v5 > 3.2 ? Math.abs(f5 - 2.25) : 0)) {
          if (f5 < 1.42 || f5 > 3.08 || v5 < 1.22) return set(70, 64, 56);
          if (hash(c5, r5, m.seed) < 0.85) { EMIT = 1; return setA(WARM[(c5 + r5) & 3], 0.88); }
          return set(18, 22, 36);
        }
        return setA(wc, 1);
      }
      case "cabin": {
        if (fu > 1.2 && fu < 2.8 && v > 1 && v < 2.6) {
          if (fu < 1.32 || fu > 2.68 || v < 1.1 || v > 2.5) return set(40, 28, 20);
          if (hash(col4, 0, m.seed) < m.lit) { EMIT = 1; return set(255, 180, 100); } return set(20, 18, 24);
        }
        return setA(wc, (Math.floor(v * 2) & 1) ? 1 : 0.86); // брёвна
      }
      case "radio": {
        // одноэтажный кирпичный корпус: ровный ряд тёплых окон, как полоса окон на карте сверху
        const n5 = Math.floor((len - 1) / 3), off5 = (len - n5 * 3) / 2;
        const ci5 = Math.floor((u - s0 - off5) / 3), wu5 = u - s0 - off5 - ci5 * 3;
        if (isFront && Math.abs(du) < 2) return setA(wc, 1);
        if (ci5 >= 0 && ci5 < n5 && wu5 > 0.7 && wu5 < 2.3 && v > 2.4 && v < 4.3) {
          if (wu5 < 0.85 || wu5 > 2.15 || v < 2.55 || v > 4.15) return set(46, 30, 24);
          if (hash(ci5 + s0, 3, m.seed) < 0.8) { EMIT = 1; return set(255, 196, 110); }
          return set(20, 18, 26);
        }
        if (v < 0.42) return setA(wc, 0.64);
        return setA(wc, (Math.floor(v * 3) & 1) ? 1 : 0.9);
      }
      case "sanatorium": {
        // облезлая штукатурка: пятна потемнее по всей стене
        const stain = vnoise(u * 0.7, v * 0.9, 41);
        const n4 = Math.floor((len - 1) / 4), off4 = (len - n4 * 4) / 2;
        const ci4 = Math.floor((u - s0 - off4) / 4), wu4 = u - s0 - off4 - ci4 * 4;
        const rv4 = v - 0.42, ri4 = Math.floor(rv4 / 3.6), wv4 = rv4 - ri4 * 3.6;
        const inWin = ci4 >= 0 && ci4 < n4 && wu4 > 1.15 && wu4 < 2.85 && wv4 > 1 && wv4 < 2.9 && v + (2.9 - wv4) < h - 0.8;
        if (inWin) {
          const r = hash(ci4 + s0, ri4, m.seed);
          // часть окон забита досками, в остальных выбито стекло
          if (r < 0.3) return ((wv4 * 2.2) % 1 < 0.55) ? set(92, 70, 44) : set(16, 12, 12);
          if (r < 0.75 && (wu4 - 1.15) + (wv4 - 1) * 0.8 > 1.2 && (wu4 - 1.15) * 0.6 + (2.9 - wv4) > 1.1) return set(6, 6, 9);
          break;
        }
        if (stain > 0.62) return setA(wc, 0.72);
        break;
      }
      case "witch": {
        if (fu > 1 && fu < 3 && v > 1 && v < 3.2) { if (fu < 1.12 || fu > 2.88 || v < 1.12) return set(30, 20, 36); EMIT = 1; return setA([200, 125, 255], 0.8); }
        break;
      }
      default:
    }
    // угловые лопатки
    if (eu < 0.45) return setA(wc, 1.12);
    // окна: ровные ряды по оси фасада, с рамой и подоконником
    const n = Math.floor((len - 1) / 4);
    if (n < 1) return setA(wc, 1);
    const off = (len - n * 4) / 2;
    const cu = u - s0 - off, ci = Math.floor(cu / 4), wu = cu - ci * 4;
    if (ci < 0 || ci >= n) return setA(wc, 1);
    const shop = k === "shop" && v < 3.3;
    if (shop) {
      if (v > 3.05) return setA(wc, 0.7); // козырёк
      if (wu > 0.35 && wu < 3.65 && v > 0.65 && v < 2.85) {
        if (wu < 0.5 || wu > 3.5 || v < 0.8 || v > 2.7) return setA(wc, 0.42);
        if (hash(ci, 9, m.seed) < 0.6) { EMIT = 1; return set(250, 204, 140); }
        return set(20, 24, 40);
      }
      return setA(wc, 1);
    }
    const FH = 3.6, rv = v - (shop ? 0 : 0.42), ri = Math.floor(rv / FH), wv = rv - ri * FH;
    if (wv < 0.12 && ri > 0) return setA(wc, 0.86); // междуэтажный пояс
    const ox0 = 1.15, ox1 = 2.85, oy0 = 1.0, oy1 = 2.9;
    if (v + (oy1 - wv) < h - 0.8) {
      if (wv > oy0 - 0.2 && wv < oy0 && wu > ox0 - 0.12 && wu < ox1 + 0.12) return setA(wc, 1.32); // подоконник
      if (wu > ox0 - 0.12 && wu < ox1 + 0.12 && wv > oy0 && wv < oy1 + 0.12) {
        if (wu < ox0 || wu > ox1 || wv > oy1) return setA(wc, 0.46);
        const on = hash(ci + s0, ri, m.seed) < m.lit;
        const mull = Math.abs(wu - 2) < 0.06 || Math.abs(wv - 2.1) < 0.06;
        if (on) {
          if (mull) return set(70, 46, 30);
          EMIT = 1;
          return setA(m.win[(ci + ri) % m.win.length], 0.8 + 0.15 * ((wv - oy0) / (oy1 - oy0) < 0.5 ? 1 : 0.6));
        }
        if (mull) return setA(wc, 0.4);
        const g = (wv - oy0) / (oy1 - oy0);
        return set(18 + g * 14, 22 + g * 16, 36 + g * 22);
      }
    }
    return setA(wc, 1);
  }

  function nature(id, u, v, hx, hy, t, wallH, falls) {
    if (id === FOREST) {
      if (v < 2.6) {
        if (((u * 1.4) | 0) % 3 === 0) return set(48, 34, 26);
        return set(10, 16, 12);
      }
      const n = vnoise(u / 1.6, v / 1.6, 64) * 0.8 + vnoise(u / 0.7, v / 0.7, 65) * 0.2;
      const red = vnoise(hx / 40, hy / 40, 66) > 0.83;
      const pal = red ? [[30, 10, 16], [52, 18, 28], [80, 28, 40], [110, 40, 52]] : [[10, 20, 14], [18, 34, 24], [26, 50, 34], [40, 70, 48]];
      let i = Math.floor(n * 4);
      if (v > wallH - 1.2) i = Math.min(3, i + 1);
      const c = pal[Math.max(0, Math.min(3, i))];
      return set(c[0], c[1], c[2]);
    }
    if (id === ROCK) {
      if (wallH > 20) {
        const tex=cliffTexture(),a=hx*.964-hy*.266;
        const tx=((Math.floor(a*4)%tex.w)+tex.w)%tex.w,ty=((Math.floor((80-v)*4)%tex.h)+tex.h)%tex.h;
        const c=tex.d[ty*tex.w+tx];
        SOFT = 1;
        if(v>wallH-1.2 && vnoise(a/2,v/2,285)>.36)return set(86,107,44);
        return set(c&255,(c>>>8)&255,(c>>>16)&255);
      }
      // серый камень пластами, сверху и на уступах — мох, как на фото водопада
      const n = vnoise(u / 2.4, v / 1.1, 67) * 0.75 + vnoise(u / 0.9, v / 0.9, 70) * 0.25;
      const ledge = (v + vnoise(u / 5, 0, 71) * 1.6) % 2.2;
      SOFT = 1;
      const g = 52 + n * 40 - (ledge < 0.22 ? 14 : 0);
      if (v > wallH - 0.9 + n * 0.5 || (ledge > 0.22 && ledge < 0.5 && n > 0.55)) return set(g * 0.62, g * 0.9, g * 0.58);
      return set(g, g * 0.97, g * 0.94);
    }
    if (id === HEDGE) {
      const n = vnoise(u / 0.8, v / 0.6, 68);
      return set(18 + n * 14, 44 + n * 24, 28 + n * 14);
    }
    if (id === PARKRAIL) {
      const post = ((u % 6) + 6) % 6 < .38;
      if (!post && !(v>.35 && v<.52) && !(v>.95 && v<1.13)) return null;
      return set(113,87,54);
    }
    if (id === MESH) {
      const post = ((u % 9) + 9) % 9 < .18;
      const diagonal = ((u*.75+v*1.1)%1+1)%1 < .035 || ((u*.75-v*1.1)%1+1)%1 < .035;
      if (!post && !diagonal && v < 4.1) return null;
      return post || v>4.1 ? set(123,134,122) : set(69,84,73);
    }
    if (id === FENCE) {
      // штакетник: доски с просветами, две поперечины, острые верхушки
      const pu = (u * 2.6 - Math.floor(u * 2.6)), pid = Math.floor(u * 2.6);
      const rail = (v > 0.28 && v < 0.4) || (v > 0.78 && v < 0.9);
      if (!rail && pu > 0.58) return null;
      if (v > wallH - 0.16 && Math.abs(pu - 0.29) > 0.29 * (wallH - v) / 0.16) return null;
      const n = 0.9 + hash(pid, 0, 72) * 0.2;
      return rail ? set(78 * n, 62 * n, 46 * n) : set(112 * n, 92 * n, 68 * n);
    }
    if (id === RIM) return v > wallH - 0.15 ? set(150, 144, 156) : set(104, 100, 112);
    if (id === BALUSTRADE) {
      // каменная балюстрада моста: сплошной цоколь, столбики с просветами, светлый поручень
      if (v > wallH - 0.2) return set(160, 154, 168);
      if (v < 0.3) return set(96, 92, 104);
      const pu = ((u % 1.5) + 1.5) % 1.5;
      if (pu > 0.62) return null;
      const n = 0.92 + hash(Math.floor(u / 1.5), 0, 95) * 0.16;
      return set(120 * n, 116 * n, 128 * n);
    }
    // водопад: светлые струи, плавно бегущие вниз, у подножия — пена
    if (falls) {
      const lateral = hx-falls.x;
      const edge=falls.w*.5-.8+Math.sin(v*.37)*.55+Math.sin(v*.71)*.2;
      const separate=Math.abs(Math.abs(lateral)-(edge+1.15))<.22;
      if (Math.abs(lateral)>edge && !separate)
        return nature(ROCK,u,v,hx,hy,t,wallH+5,falls);
      const depth=wallH-v;
      for(const [cx,len,wd] of [[-7,12,1.7],[3,9,1.3],[10,15,1]]){
        if(depth<len && Math.abs(lateral-cx-Math.sin(depth*.45)*.3)<wd*(1-depth/len))
          return nature(ROCK,u,v,hx,hy,t,wallH+5,falls);
      }
      EMIT=1;
      const bands=[[-13,2],[-8.3,3.1],[-2.7,2.5],[3.4,3.4],[8.7,2.4],[13.4,1.6]];
      let ribbon=0;
      const bend=Math.sin(v*.33)*.24;
      for(const [cx,wd] of bands)ribbon=Math.max(ribbon,Math.max(0,1-Math.abs(lateral-cx+bend)/wd));
      let k=Math.min(1,.25+Math.sqrt(ribbon)*.7);
      const fine=Math.sin((lateral+Math.sin(v*.3)*.1)*6)> .8 && Math.sin(v*2+t*8+lateral)>-.2;
      if(fine)k=Math.min(1,k+.16);
      const scallop=4.3+Math.sin(lateral*1.1)*.65;
      if(v<scallop)k=Math.max(k,.86+(1-v/scallop)*.14);
      if(v>wallH-.35 || separate)k=.98;
      return k<.45?set(79+k*75,107+k*65,132+k*55):set(125+(k-.45)*216,155+(k-.45)*169,178+(k-.45)*131);
    }
    EMIT = 1;
    // Continuous world-space strands: the old face-local u reset at each
    // voxel step and washed the entire curtain into a flat white wall.
    const along = hx * 0.964 - hy * 0.266;
    const bend = Math.sin(v * 0.24 + along * 0.7) * 0.28 + vnoise(along, v * 0.3, 167) * 0.5;
    const strand = vnoise((along + bend) * 1.8, 0, 69);
    const broad = vnoise(along * 0.48, 0, 168);
    const run = vnoise(along * 2.5, (v + t * 7) * 0.6, 169);
    let k = Math.max(0.12, Math.min(1, 0.25 + (strand - 0.2) * 1.6 + (broad - 0.5) * 0.6 + run * 0.3));
    if (v > wallH - 0.5 || v < 1.2) k = Math.max(k, 0.9);
    return set(90 + 158 * k, 124 + 126 * k, 137 + 113 * k);
  }

  /* ---------- рендер ---------- */
  const MAXD = 260, MAXH = 14;
  function createRenderer() {
    let buf = null, img = null, cv = null, ctx = null, BW = 0, BH = 0;
    let colN = null, colD = null, colTop = null, colSoft = null;
    const last = { horizon: 0, proj: 0, w: 0, h: 0, view: null, pinRects: [] };

    function ensure(w, h) {
      if (w === BW && h === BH) return;
      BW = w; BH = h;
      cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      ctx = cv.getContext("2d");
      img = ctx.createImageData(w, h);
      buf = new Uint32Array(img.data.buffer);
      colN = new Uint8Array(w); colD = new Float32Array(w * MAXH); colTop = new Float32Array(w * MAXH); colSoft = new Uint8Array(w * MAXH);
    }

    function render(world, view, w, h) {
      ensure(w, h);
      const S = prepare(world);
      if (!skyTex) skyTex = makeSky();
      const FC = world.emitters && world.emitters.find((e) => e.type === "falls");
      const { wall, B, W, H } = S;
      const t = view.t;
      const px = view.x, py = view.y, yaw = view.yaw;
      const fov = view.fov || 1.2;
      const eye = 1.9 + (view.bob || 0);
      const horizon = Math.round(h * 0.5 + (view.pitch || 0) * h);
      const dirX = Math.cos(yaw), dirY = Math.sin(yaw);
      const half = Math.tan(fov / 2);
      const plX = -dirY * half, plY = dirX * half;
      const proj = (w / 2) / half;
      const fogD = view.fogD || 170;
      const fog = view.fog || [12, 8, 20];
      const tint = view.tint || [1, 1, 1];
      const lantern = view.lantern || [255, 190, 110];
      const lanternR = view.lanternR || 16;
      Object.assign(last, { horizon, proj, w, h, view, px, py, dirX, dirY, plX, plY, eye });

      // небо
      for (let x = 0; x < w; x++) {
        const ang = yaw + Math.atan((x - w / 2) / proj);
        const sx = ((Math.floor((ang / (Math.PI * 2)) * SKY_W) % SKY_W) + SKY_W) % SKY_W;
        const ymax = Math.min(horizon, h);
        for (let y = 0; y < ymax; y++) {
          const sy = Math.min(SKY_H - 1, Math.floor(((horizon - y) / h) * SKY_H * 1.25));
          buf[y * w + x] = skyTex[sy * SKY_W + sx];
        }
      }
      // земля: материал мостовой + мягкий свет фонарей (без крупных «пикселей карты»)
      const { fm, tone, curb, mk, mkDir, light: LT } = S;
      const rlx = dirX - plX, rly = dirY - plY, rrx = dirX + plX, rry = dirY + plY;
      const fr = (v) => v - Math.floor(v);
      for (let y = Math.max(horizon + 1, 0); y < h; y++) {
        const rd = (eye * proj) / (y - horizon);
        let fx = px + rd * rlx, fy = py + rd * rly;
        const sx = (rd * (rrx - rlx)) / w, sy = (rd * (rry - rly)) / w;
        let f = rd / fogD; f = f > 1 ? 1 : f * f * (3 - 2 * f);
        const lan = rd < lanternR ? (1 - rd / lanternR) * 0.9 : 0;
        // вблизи — швы плитки и тонкая разметка, вдали — их средний цвет (никакой ряби)
        const near = rd < 22 ? 1 : rd < 34 ? (34 - rd) / 12 : 0;
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const ix = fx | 0, iy = fy | 0;
          let r, g, b;
          if (ix < 1 || iy < 1 || ix >= W - 1 || iy >= H - 1) { r = 14; g = 12; b = 18; }
          else {
            const i = iy * W + ix, m = fm[i];
            const c = FLOOR_RGB[m] || FLOOR_RGB[0];
            const tn = 0.9 + tone[i] * 0.00078;
            r = c[0] * tn; g = c[1] * tn; b = c[2] * tn;
            if (m === M.PUDDLE) {
              const wc = PW.waterColor(.36 + Math.sin(fx*.7+t*.25)*.12);
              r=wc[0]*.8+16;g=wc[1]*.8+16;b=wc[2]*.8+16;
            }
            const ux = fx - ix, uy = fy - iy;
            if (m === M.WALK || m === M.PLAZA) {
              const ts = m === M.WALK ? 1.5 : 2, ax = fx / ts, ay = fy / ts;
              const jx = fr(ax), jy = fr(ay);
              const joint = jx < 0.05 || jy < 0.05 ? 1 : 0;
              const tv = hash(Math.floor(ax), Math.floor(ay), m) - 0.5;
              const k = 1 + near * (tv * 0.07 - joint * 0.16) - (1 - near) * 0.016;
              r *= k; g *= k; b *= k;
              const cb = curb[i];
              if (cb && ((cb & 1 && ux < 0.32) || (cb & 2 && ux > 0.68) || (cb & 4 && uy < 0.32) || (cb & 8 && uy > 0.68))) { r = 92; g = 88; b = 96; }
            } else if (m === M.BRIDGE) {
              // каменные плиты со швами, как на площади
              const joint = fr(fx / 1.4) < 0.06 || fr(fy / 1.4) < 0.06;
              const tv = hash(Math.floor(fx / 1.4), Math.floor(fy / 1.4), 12) - 0.5;
              const k = 1 + near * (tv * 0.08 - (joint ? 0.16 : 0)) - (1 - near) * 0.016;
              r *= k; g *= k; b *= k;
            } else if (m === M.PLANK) {
              // доски поперёк мостика, между ними тёмные щели
              let s = fx;
              for (const a of (S.plankAxes || [])) {
                const dx = fx - a.ax, dy = fy - a.ay, t = Math.max(0, Math.min(1, (dx * (a.bx - a.ax) + dy * (a.by - a.ay)) / ((a.bx - a.ax) ** 2 + (a.by - a.ay) ** 2)));
                if (Math.hypot(dx - (a.bx - a.ax) * t, dy - (a.by - a.ay) * t) <= a.r) { s = dx * a.ux + dy * a.uy; break; }
              }
              const idx = Math.floor(s / 1.25), gap = s - idx * 1.25 < 0.14;
              const k = (0.9 + hash(idx, 0, 93) * 0.2) * (1 - near * (gap ? 0.35 : 0));
              r *= k; g *= k; b *= k;
            } else if (m === M.WATER || m === M.DEEP || m === M.POOL ||
              (FC && (m === M.SAND || m === M.PATH) && Math.hypot(fx-FC.x,fy-FC.y)<100)) {
              const wv = Math.sin(fx * 0.7 + t * 0.6) * Math.sin(fy * 1.1 - t * 0.45);
              const k = 1 + wv * 0.08;
              if (m === M.WATER || m === M.DEEP || m === M.POOL) {
                const wc = PW.waterColor(tone[i] / 255);
                r = wc[0] * k; g = wc[1] * k; b = wc[2] * k;
              } else {
                // Сухой берег и тропинка сохраняют свой материал.
                r *= k; g *= k; b *= k;
              }
              // Цвет заводи и пена — только на воде: тропа и берег у водопада остаются сухими.
              if (FC && (m === M.WATER || m === M.DEEP || m === M.POOL)) {
                const dx = fx - FC.x, dy = fy - FC.y;
                const along = dx * 0.964 - dy * 0.266, away = dx * 0.266 + dy * 0.964;
                if (Math.abs(along) < 70 && away > 0 && away < 110) {
                  const ripple = Math.sin(away * 2.4 - t * 3 + Math.sin(along * 0.95)) * 0.5 + 0.5;
                  const shallow = Math.min(1, Math.max(0, (away - 22) / 70));
                  const blend=Math.min(1,Math.max(0,(away-90)/35));
                  const nr=23+shallow*21+ripple*2,ng=69+shallow*54+ripple*3,nb=77+shallow*47+ripple*3;
                  r=nr+(r-nr)*blend;g=ng+(g-ng)*blend;b=nb+(b-nb)*blend;
                  const foam = Math.max(0, 1 - away / 33) * Math.max(0, 1 - Math.abs(along) / 53);
                  const ring = Math.sin(Math.hypot(along * 0.65, away) * 1.2 - t * 4);
                  if ((ring > 0.94 && hash(Math.floor(along / 2.5), Math.floor(away * 1.2), 185) > 0.78) || foam > 0.35) {
                    const a = Math.max(foam, (ring - 0.84) * 2);
                    const white=away<22;
                    r += ((white?223:127) - r) * a; g += ((white?242:201) - g) * a; b += ((white?238:196) - b) * a;
                  }
                  if (S.rockFoam[i] && rd>28) { r+=(187-r)*0.5;g+=(215-g)*0.5;b+=(202-b)*0.5; }
                }
              }
            }
            const md = mkDir[i];
            if (md) {
              const mc = mk[i];
              let cov;
              if (near > 0) {
                const inn = md === 1 ? Math.abs(uy - 0.5) < 0.16 : md === 2 ? Math.abs(ux - 0.5) < 0.16 : Math.abs(ux - 0.5) < 0.2 && Math.abs(uy - 0.5) < 0.2;
                cov = (inn ? 1 : 0) * near + 0.3 * (1 - near);
              } else cov = 0.3;
              const mr = (mc & 255) * 1.35, mg = ((mc >> 8) & 255) * 1.35, mb = ((mc >> 16) & 255) * 1.35;
              r += (mr - r) * cov; g += (mg - g) * cov; b += (mb - b) * cov;
            }
            if (LT) {
              // свет — с плавным переходом между клетками
              const lx = fx - 0.5, ly = fy - 0.5, lx0 = lx | 0, ly0 = ly | 0, tx = lx - lx0, ty2 = ly - ly0;
              const o = (ly0 * W + lx0) * 3, o2 = o + W * 3;
              const w00 = (1 - tx) * (1 - ty2), w10 = tx * (1 - ty2), w01 = (1 - tx) * ty2, w11 = tx * ty2;
              const lr = (LT[o] * w00 + LT[o + 3] * w10 + LT[o2] * w01 + LT[o2 + 3] * w11) * 0.0055;
              const lg = (LT[o + 1] * w00 + LT[o + 4] * w10 + LT[o2 + 1] * w01 + LT[o2 + 4] * w11) * 0.0055;
              const lb = (LT[o + 2] * w00 + LT[o + 5] * w10 + LT[o2 + 2] * w01 + LT[o2 + 5] * w11) * 0.0055;
              r = r * (1 + lr * 1.7) + lr * 58; g = g * (1 + lg * 1.7) + lg * 43; b = b * (1 + lb * 1.7) + lb * 28;
            }
          }
          r *= tint[0]; g *= tint[1]; b *= tint[2];
          const lu = r * 0.3 + g * 0.59 + b * 0.11;
          r = r * 0.78 + lu * 0.22; g = g * 0.78 + lu * 0.22; b = b * 0.78 + lu * 0.22;
          if (lan) { r += (r * 0.6 + lantern[0] * 0.07) * lan; g += (g * 0.6 + lantern[1] * 0.07) * lan; b += (b * 0.6 + lantern[2] * 0.07) * lan; }
          buf[row + x] = pk(r + (fog[0] - r) * f, g + (fog[1] - g) * f, b + (fog[2] - b) * f);
          fx += sx; fy += sy;
        }
      }

      // стены
      const hd = new Float32Array(MAXH * 5);
      colN.fill(0);
      for (let x = 0; x < w; x++) {
        const cam = (2 * x) / w - 1;
        const rx = dirX + plX * cam, ry = dirY + plY * cam;
        let mx = Math.floor(px), my = Math.floor(py);
        const ddx = Math.abs(1 / rx), ddy = Math.abs(1 / ry);
        const stx = rx < 0 ? -1 : 1, sty = ry < 0 ? -1 : 1;
        let sdx = rx < 0 ? (px - mx) * ddx : (mx + 1 - px) * ddx;
        let sdy = ry < 0 ? (py - my) * ddy : (my + 1 - py) * ddy;
        let cur = mx >= 0 && my >= 0 && mx < W && my < H ? wall[my * W + mx] : 0;
        let n = 0, dist = 0, side = 0, covered = false;
        while (dist < MAXD && n < MAXH && !covered) {
          if (sdx < sdy) { dist = sdx; sdx += ddx; mx += stx; side = 0; }
          else { dist = sdy; sdy += ddy; my += sty; side = 1; }
          if (mx < 0 || my < 0 || mx >= W || my >= H) break;
          const id = wall[my * W + mx];
          if (id === cur) continue;
          cur = id;
          if (!id) continue;
          const o = n * 5;
          hd[o] = dist; hd[o + 1] = id; hd[o + 2] = px + rx * dist; hd[o + 3] = py + ry * dist;
          hd[o + 4] = side === 0 ? (stx > 0 ? 3 : 1) : (sty > 0 ? 0 : 2);
          n++;
          if (id === FOREST && dist < 70) covered = true;
          else if (id < 65000 && dist < 30 && (B[id].h * proj) / dist > h * 1.5) covered = true;
        }
        for (let k2 = n - 1; k2 >= 0; k2--) {
          const o = k2 * 5;
          const face = hd[o + 4];
          const hx = hd[o + 2], hy = hd[o + 3];
          drawColumn(x, Math.max(0.08, hd[o]), hd[o + 1], face === 0 || face === 2 ? hx : hy, face, hx, hy, rx, ry);
        }
      }

      function drawColumn(x, d, id, u, face, hx, hy, rx, ry) {
        let m = null, top, wallH;
        if (id >= 65000) {
          if (id === FOREST) { const tip = ((u / 3.2) % 1); wallH = 11 + vnoise(hx / 5, hy / 5, 61) * 8 + (1 - Math.abs(tip * 2 - 1)) * (3 + hash(Math.floor(u / 3.2), 0, 62) * 4); }
          else if (id === ROCK) {
            wallH = 7 + vnoise(hx / 4, hy / 4, 63) * 7;
            if (FC && Math.hypot(hx-FC.x,hy-FC.y)<120) wallH=cliffHeight(hx,hy,FC);
          }
          else if (id === HEDGE) wallH = 1.5;
          else if (id === FENCE) wallH = 1.15;
          else if (id === PARKRAIL) wallH = 1.3;
          else if (id === MESH) wallH = 4.2;
          else if (id === RIM) wallH = 0.75;
          else if (id === BALUSTRADE) wallH = 1.05;
          else {
            wallH = FC && FC.height || 18.5;
          }
          top = wallH;
        } else {
          m = B[id];
          wallH = m.h;
          top = wallH + wallTop(m, u, face, hx, hy);
        }
        const scale = proj / d;
        const bottom = horizon + eye * scale;
        const ytop = horizon - (top - eye) * scale;
        const y0 = Math.max(0, Math.floor(ytop)), y1 = Math.min(h, Math.ceil(bottom));
        // уличный свет у стены: яркость земли рядом
        const ox = face === 1 ? 1.2 : face === 3 ? -1.2 : 0, oy = face === 2 ? 1.2 : face === 0 ? -1.2 : 0;
        const fxp = Math.floor(hx + ox), fyp = Math.floor(hy + oy);
        let lit = 0.55;
        if (S.light && fxp >= 0 && fyp >= 0 && fxp < W && fyp < H) {
          const o = (fyp * W + fxp) * 3, L = S.light;
          const lum = (L[o] * 0.45 + L[o + 1] * 0.4 + L[o + 2] * 0.15) / 182;
          lit = Math.max(0.5, Math.min(2.2, 0.55 + lum * 1.6));
        }
        const faceK = face === 2 ? 1 : face === 0 ? 0.74 : face === 1 ? 0.88 : 0.82;
        let f = d / fogD; f = f > 1 ? 1 : f * f * (3 - 2 * f);
        const lan = d < lanternR ? (1 - d / lanternR) * 0.7 : 0;
        const span = bottom - ytop || 1;
        for (let y = y0; y < y1; y++) {
          const v = top - ((y - ytop) / span) * top;
          EMIT = 0; SOFT = 0;
          const col = m ? facade(m, u, v, face, t, top) : nature(id, u, v, hx, hy, t, wallH, FC);
          if (!col) continue;
          let r = col[0], g = col[1], b = col[2];
          if (!EMIT) {
            let kk = faceK * (0.5 + 0.55 * lit * Math.max(0.15, 1 - v / 12));
            if (SOFT) kk = Math.max(kk, faceK * 0.82);
            if (m && m.flood) { kk = Math.max(kk, faceK * (0.95 + 0.55 * Math.max(0, 1 - v / (m.h * 1.2)))); r += 10; g += 6; }
            r *= kk * tint[0]; g *= kk * tint[1]; b *= kk * tint[2];
            if (lan) { r += (r + lantern[0] * 0.15) * lan; g += (g + lantern[1] * 0.15) * lan; b += (b + lantern[2] * 0.15) * lan; }
          }
          const ff = EMIT ? f * 0.35 : SOFT || (m && m.flood) ? f * 0.6 : f;
          buf[y * w + x] = pk(r + (fog[0] - r) * ff, g + (fog[1] - g) * ff, b + (fog[2] - b) * ff);
        }
        let ymin = ytop;
        // скат крыши: идём по лучу над следом дома и дорисовываем то, что выше уже нарисованного
        if (m && m.style !== "flat" && ytop > 0) {
          const b = m.b, R0 = m.roof, step = Math.max(0.22, d * 0.012);
          const lim = d + b.w + b.h;
          const rk = (0.72 + 0.28 * Math.min(1.6, lit)) * tint[0];
          for (let s2 = d + step * 0.5; s2 < lim; s2 += step) {
            const qx = px + rx * s2, qy = py + ry * s2;
            if (qx < b.x || qy < b.y || qx > b.x + b.w || qy > b.y + b.h) break;
            const rz = roofZ(m, qx, qy);
            const yt = horizon - (m.h + rz - eye) * (proj / s2);
            if (yt >= ymin) continue;
            // свет ската: луна с северо-запада; ряды черепицы; конёк светлее; свес темнее
            const gx = roofZ(m, qx + 0.3, qy) - roofZ(m, qx - 0.3, qy), gy = roofZ(m, qx, qy + 0.3) - roofZ(m, qx, qy - 0.3);
            const gl = Math.hypot(gx, gy) || 1;
            let k = 0.86 + 0.26 * ((gx * 0.6 + gy * 0.8) / gl);
            const edge = Math.min(qx - b.x, b.x + b.w - qx, qy - b.y, b.y + b.h - qy);
            if (edge < 0.45) k *= 0.62;
            else if (m.roofH - rz < 0.22) k *= 1.22;
            else if (fr(rz * 1.5) < 0.16) k *= 0.84;
            let ff = s2 / fogD; ff = ff > 1 ? 1 : ff * ff * (3 - 2 * ff);
            const r = R0[0] * k * rk, g = R0[1] * k * rk, bb = R0[2] * k * rk;
            const c = pk(r + (fog[0] - r) * ff, g + (fog[1] - g) * ff, bb + (fog[2] - bb) * ff);
            const ya = Math.max(0, Math.ceil(yt)), yb = Math.min(h, Math.ceil(ymin));
            for (let y = ya; y < yb; y++) buf[y * w + x] = c;
            ymin = yt;
            if (ymin <= 0) break;
          }
        }
        // These open railings are not an opaque screen in front of the props.
        if (id === MESH || id === PARKRAIL || id === BALUSTRADE) return;
        const i = x * MAXH + colN[x];
        if (colN[x] < MAXH) {
          colD[i] = d; colTop[i] = ymin;
          // брызги водопада не прячутся за самой струёй и за подножием скал вплотную к ней,
          // но всё остальное (дома, лес, дальняя сторона утёса) закрывает их как обычно
          colSoft[i] = FC && (id === FALLS || (id === ROCK && Math.hypot(hx - FC.x, hy - FC.y - 17) < 26)) ? 1 : 0;
          colN[x]++;
        }
      }

      // спрайты
      const invDet = 1 / (plX * dirY - dirX * plY);
      const vis = [];
      const consider = (s) => {
        const rx = s.x + 0.5 - px, ry = s.y + 0.5 - py;
        const lim = s.pin ? 460 : MAXD; // метки мест видно дальше остального
        if (rx > lim || rx < -lim || ry > lim || ry < -lim) return;
        const tx = invDet * (dirY * rx - dirX * ry);
        const ty = invDet * (-plY * rx + plX * ry);
        if (ty < 0.7 || ty > lim) return;
        vis.push({ s, tx, ty });
      };
      S.sprites.forEach((s) => consider(s.mist ? Object.assign({}, s, {
        x: s.x + Math.sin(t * 0.7 + s.phase) * 2,
        z: s.z + (0.5 + 0.5 * Math.sin(t + s.phase)) * 0.7,
      }) : s));
      (view.dyn || []).forEach(consider);
      vis.sort((a, b) => b.ty - a.ty);
      const pinRects = [];
      const glows = [];
      for (const { s, tx, ty } of vis) {
        const spr = s.s;
        const scale = proj / ty;
        const hp = s.h * scale;
        if (hp < 0.6 && !s.pin) continue;
        const wp = (hp * spr.w) / spr.h;
        const sx = (w / 2) * (1 + tx / ty) + (s.kind === "usflag" ? (s.s.w / 2 - 2.5) * hp / s.s.h : 0);
        const bottom = horizon + (eye - (s.z || 0)) * scale;
        const top = bottom - hp;
        const x0 = Math.max(0, Math.ceil(sx - wp / 2)), x1 = Math.min(w, Math.floor(sx + wp / 2) + 1);
        if (x0 >= x1 && !s.pin) continue;
        let f = ty / fogD; f = f > 1 ? 1 : f * f * (3 - 2 * f);
        const y0 = Math.max(0, Math.floor(top)), y1 = Math.min(h, Math.ceil(bottom));
        // метки мест рисуются поверх, в чётком разрешении — здесь только считаем, видно ли их
        if (s.pin) {
          const cxp = Math.max(0, Math.min(w - 1, Math.round(sx)));
          let occ = 1e9;
          for (let k2 = 0; k2 < colN[cxp]; k2++) { const i = cxp * MAXH + k2; if (colD[i] < ty && colTop[i] < occ) occ = colTop[i]; }
          const ghost = occ < top + hp * 0.5;
          if (sx > -20 && sx < w + 20) pinRects.push({ name: s.pin, x: sx, y: top, x0: sx - 7, x1: sx + 7, y0: top - 7, y1: top + 7, dist: ty, active: s.active, ghost });
          continue;
        }
        // дерево вплотную к глазам не закрывает весь вид: рядом оно растворяется
        const fade = s.tree ? Math.max(0, Math.min(1, (ty - 2.8) / 3.5)) : 1;
        if (fade <= 0) continue;
        let centerVisible = false;
        for (let x = x0; x < x1; x++) {
          // всё, что ближе спрайта, закрывает его снизу от своей верхушки
          let occ = 1e9;
          const n = colN[x];
          // Spray is a volume spread in front of the curtain and across the
          // cliff feet (colSoft), so those faces do not hide it; any other wall does.
          const soft = s.mist;
          for (let k2 = 0; k2 < n; k2++) { const i = x * MAXH + k2; if (colD[i] < ty && colTop[i] < occ && !(soft && colSoft[i])) occ = colTop[i]; }
          const tX = Math.min(spr.w - 1, Math.floor(((x - (sx - wp / 2)) / wp) * spr.w));
          for (let y = y0; y < y1; y++) {
            if (y >= occ) break;
            const tY = Math.min(spr.h - 1, Math.floor(((y - top) / hp) * spr.h));
            const c = spr.d[tY * spr.w + tX];
            const a = c >>> 24;
            if (a < (s.mist ? 1 : 128)) continue;
            let r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
            let ff = f;
            if (a === 254 || s.mist || s.cliffTree) ff *= 0.35;
            if(s.cliffTree) { r*=1.12;g*=1.12;b*=1.12; }
            else if(a!==254 && !s.mist) { r *= 0.9 * tint[0]; g *= 0.9 * tint[1]; b *= 0.9 * tint[2]; }
            r += (fog[0] - r) * ff; g += (fog[1] - g) * ff; b += (fog[2] - b) * ff;
            const o = y * w + x;
            const opacity = fade * (s.mist ? a / 255 : 1);
            if (opacity < 1) {
              const c0 = buf[o];
              r = (c0 & 255) + (r - (c0 & 255)) * opacity; g = ((c0 >> 8) & 255) + (g - ((c0 >> 8) & 255)) * opacity; b = ((c0 >> 16) & 255) + (b - ((c0 >> 16) & 255)) * opacity;
            }
            buf[o] = pk(r, g, b);
          }
          if (Math.abs(x - sx) < 1 && occ > top + hp * 0.3) centerVisible = true;
        }
        if (s.beacon && centerVisible) glows.push({ x: sx, y: top + hp * 0.02, r: Math.max(2, 1.6 * scale), c: [255, 40, 40], a: (1 - f) * (0.55 + 0.25 * Math.sin(t * 3)) });
        if ((s.lamp || s.glow || s.police || s.head) && centerVisible) {
          let gc = s.glow || [255, 210, 140];
          if (s.police) gc = Math.floor(t * 2) % 2 ? [255, 40, 60] : [60, 110, 255];
          if (s.head) gc = [255, 240, 200];
          glows.push({ x: sx, y: s.lamp ? top + hp * 0.08 : top + hp * 0.4, r: Math.max(2, (s.lamp ? 2.2 : s.head ? 1.6 : 1.8) * scale), c: gc, a: (1 - f) * (s.lamp ? 0.4 : 0.45) });
        }
      }
      // ореолы света
      for (const G of glows) {
        const r = Math.min(60, G.r), x0 = Math.max(0, Math.floor(G.x - r)), x1 = Math.min(w, Math.ceil(G.x + r));
        const y0 = Math.max(0, Math.floor(G.y - r)), y1 = Math.min(h, Math.ceil(G.y + r));
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const dd = Math.hypot(x - G.x, y - G.y) / r;
            if (dd >= 1) continue;
            const k2 = (1 - dd) * (1 - dd) * G.a;
            if (k2 <= 0) continue;
            const c = buf[y * w + x];
            buf[y * w + x] = pk((c & 255) + G.c[0] * k2, ((c >> 8) & 255) + G.c[1] * k2, ((c >> 16) & 255) + G.c[2] * k2);
          }
      }
      ctx.putImageData(img, 0, 0);
      // руки персонажа
      if (view.hand) {
        const hc = hands(view.hand);
        const sc = Math.max(1, Math.round(h / 110));
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(hc, Math.round(Math.min(w * 0.6, w - hc.width * sc - 2)), Math.round(h - hc.height * sc + 14 * sc + (view.handBob || 0) * sc), hc.width * sc, hc.height * sc);
      }
      last.pinRects = pinRects;
      return cv;
    }

    // что под точкой экрана: метка места или точка на земле
    function pick(sx, sy) {
      const L = last;
      if (!L.view) return null;
      for (const r of L.pinRects.slice().sort((a, b) => a.dist - b.dist))
        if (sx >= r.x0 && sx <= r.x1 && sy >= r.y0 && sy <= r.y1) return { pin: r.name };
      if (sy <= L.horizon + 1) return null;
      const rd = (L.eye * L.proj) / (sy - L.horizon);
      if (rd > MAXD) return null;
      const cam = (2 * sx) / L.w - 1;
      return { x: L.px + (L.dirX + L.plX * cam) * rd, y: L.py + (L.dirY + L.plY * cam) * rd };
    }
    return { render, pick, last };
  }

  window.OnplasStreet = { prepare, createRenderer, hands, sprites: { pin: SPR.pin, pinDim: SPR.pinDim, car: SPR.car } };
})();

/* Onplas — пиксельные карты, часть 2: что где стоит.
   Координаты — в «эскизных» единицах (Север 900×675, Запад 900×600), те же, что
   на старых картах: река, мосты, кварталы и все локации остались на своих местах.
   Каждая локация — точка двери: дошёл до неё персонаж — открылась карточка. */
(function () {
  "use strict";
  const PW = window.OnplasPixelWorlds;
  const { M } = PW;

  /* дома вдоль улицы */
  function housesAlong(a, pts, o = {}) {
    const spacing = o.spacing || 24, off = o.off != null ? o.off : 16, sides = o.sides || [1, -1];
    const roofs = o.roofs || ["red", "brown", "slate", "red", "tan"];
    const R = a.rnd;
    let acc = spacing / 2;
    for (let s = 0; s < pts.length - 1; s++) {
      const [ax, ay] = pts[s], [bx, by] = pts[s + 1];
      const len = Math.hypot(bx - ax, by - ay);
      const nx = -(by - ay) / len, ny = (bx - ax) / len;
      while (acc < len) {
        const t = acc / len;
        const cx = ax + (bx - ax) * t, cy = ay + (by - ay) * t;
        for (const side of sides) {
          const w = (o.w || 15) + Math.floor(R() * 4), h = (o.h || 13) + Math.floor(R() * 3);
          const hx = cx + nx * off * side - w / 2, hy = cy + ny * off * side - h / 2;
          if (!a.free(hx - 2, hy - 2, w + 4, h + 4, o.allowed)) continue;
          a.rect(hx - 3, hy - 3, w + 6, h + 6, M.YARD, { over: [M.GRASS] });
          // калитка и дверь — к дороге
          const gx = -nx * side, gy = -ny * side;
          const gate = Math.abs(gx) > Math.abs(gy) ? (gx > 0 ? "E" : "W") : (gy > 0 ? "S" : "N");
          if (off > 0) a.fence(hx - 3, hy - 3, w + 6, h + 6, gate);
          a.building({ frontSide: off > 0 ? gate : null, porch: off > 0 ? 1 + (Math.abs(Math.floor(hx * 7 + hy * 13)) % 6) : 0,
            x: hx, y: hy, w, h, roof: roofs[Math.floor(R() * roofs.length)],
            wall: R() < 0.5 ? "siding" : "wood", style: R() < 0.7 ? "gable" : "hip",
            lit: o.lit != null ? o.lit : 0.4, chimney: R() < 0.5,
          });
          if (R() < 0.35) a.prop("car", hx + w + 3, hy + 2, { vertical: true });
        }
        acc += spacing;
      }
      acc -= len;
    }
  }

  /* ================= СЕВЕР: город у реки ================= */
  PW.defs.north = {
    key: "north", title: "Север", vw: 900, vh: 675, k: 1280 / 900, base: M.FOREST, seed: 2002,
    build(a) {
      // поляны в лесу
      a.poly([[300,130],[330,92],[400,40],[430,16],[660,16],[700,70],[790,100],[845,150],[848,235],[905,250],[905,350],
        [838,352],[835,430],[848,505],[828,585],[765,625],[700,645],[640,565],[600,480],[560,452],[500,447],[400,462],
        [330,484],[300,478],[250,486],[200,476],[130,456],[92,425],[86,382],[112,332],[152,292],[205,262],[245,232],[270,180]],
        M.GRASS, { rough: 9 });
      a.poly([[22,402],[110,416],[200,450],[262,472],[322,478],[322,540],[294,604],[244,636],[150,646],[58,636],[22,572]], M.GRASS, { rough: 8 });
      a.poly([[232,52],[302,48],[350,78],[352,122],[322,152],[282,152],[240,122]], M.GRASS, { rough: 7 });
      a.ellipse(452, 566, 64, 40, M.GRASS, { rough: 7 });
      a.ellipse(506, 478, 16, 12, M.GRASS, { rough: 3 });
      a.ellipse(176, 238, 30, 20, M.GRASS, { rough: 5 });
      a.ellipse(196, 222, 26, 18, M.GRASS, { rough: 4, over: [M.FOREST] }); // вид на водопад с площадки
      a.line([[650, -10], [760, 42], [910, 112]], 46, M.GRASS, { rough: 6 });

      // скалы водопада
      a.poly([[104,118],[184,128],[196,192],[150,218],[100,196]], M.ROCK, { rough: 5 });
      a.poly([[222,116],[302,104],[312,172],[262,208],[226,194]], M.ROCK, { rough: 5 });

      // река и её восточный рукав
      const RIVER = [[-30,40,96],[40,48,90],[110,68,80],[160,108,60],[200,158,44],[214,200,48],[250,240,50],[310,288,48],
        [380,334,46],[450,378,46],[515,412,44],[560,436,42],[592,478,40],[622,535,40],[652,605,42],[682,700,44]];
      const EAST = [[580,452,24],[640,432,28],[700,405,30],[770,375,30],[845,350,32],[930,336,32]];
      a.line(RIVER, 0, M.WATER, { rough: 3 });
      a.line(EAST, 0, M.WATER, { rough: 3 });
      a.line(RIVER.map(([x, y, w]) => [x, y, w * 0.45]), 0, M.DEEP, { over: [M.WATER], rough: 3 });
      // location-waterfall.webp: широкий белый поток между серыми утёсами,
      // ниже — открытая бирюзовая заводь; берег и точка прогулки остаются сухими.
      a.ellipse(216, 188, 38, 31, M.WATER, { rough: 2 });
      a.ellipse(220, 187, 22, 15, M.DEEP, { over: [M.WATER], rough: 1 });
      a.poly([[152,128],[190,132],[196,150],[190,171],[164,187],[147,194],[135,176]],
        M.ROCK, { rough: 2 });
      a.poly([[221,120],[264,125],[278,150],[265,178],[239,190],[216,164]],
        M.ROCK, { rough: 2 });
      // A continuous rock sill behind the curtain, joining both side cliffs.
      a.poly([[181,127],[222,117],[235,139],[223,148],[190,158],[178,149]], M.ROCK, { rough: 1.2 });
      a.line([[195,154],[217,154]], 6, M.FALLS);
      a.emit("falls", 206, 154, { w: 22, h: 6, height: 25 });
      a.emit("mist", 209, 176, { w: 54, h: 20 });
      // хвойные силуэты над уступами, отдельные замшелые валуны у воды
      [[151,139],[160,128],[251,126],[266,143]].forEach(([x,y]) => a.tree(x,y,"pine",4));
      [[185,211,7],[217,218,6],[188,219,4.5],
        [182,195,4],[226,193,4.6],[190,202,3.4],[218,204,3.2],
        [191,206,1.8],[207,203,1.4],[202,193,1.2],[212,211,1.5]]
        .forEach(([x,y,size]) => a.prop("boulder",x,y,{size}));

      // смотровая площадка у водопада и тропа из парка
      // Одна сплошная тропа от парка до берега: раньше поперёк неё лежал
      // дощатый настил, а узкая тропка за ним шла со сдвигом — с улицы это
      // выглядело как кривой слой на дороге.
      a.line([[134,340],[146,300],[160,268],[176,244]], 8, M.PATH);
      a.line([[170,256],[176,244],[185,229],[193,217]], 7, M.PATH, { over: [M.GRASS, M.FOREST] });
      // Сухая полоса травы отодвигает воду от тропы, берег — небольшая
      // округлая галечная площадка у кромки, а не узкая коса в воде.
      a.ellipse(195, 215, 11, 8, M.GRASS, { over: [M.WATER, M.DEEP] , rough: 1 });
      a.ellipse(195, 214, 4.5, 3, M.SAND, { over: [M.GRASS, M.PATH], rough: 0.6 });

      // Городской парк — композиция фотографии location-park.webp:
      // игровая башенка и баскетбол слева, лужайка, прогулочная дорожка у реки.
      const PARK = [[115,335],[190,300],[250,290],[290,318],[330,350],[380,385],[440,415],[430,440],[330,455],[250,445],[150,412],[112,375]];
      a.poly(PARK, M.LAWN, { over: [M.GRASS] });
      // Old seeded park scatter consumed 236 draws. Keep the downstream town's
      // houses/materials unchanged while placing the new park trees explicitly.
      for (let i = 0; i < 236; i++) a.rnd();
      const bankPath = [[158,333],[202,317],[246,319],[282,338],[320,365],[358,393],[400,420],[425,435]];
      a.line(bankPath, 8, M.PARKPATH, { over: [M.LAWN,M.GRASS,M.PATH] });
      // Нижняя тропинка ближе к воде; между дорожками — низкое деревянное ограждение.
      a.line([[177,312],[221,300],[264,308],[305,335],[347,365],[390,396],[432,420]], 3.5, M.PATH,
        { over: [M.LAWN,M.GRASS] });
      a.line([[220,308],[259,315],[297,340],[337,370],[377,398],[408,419]], 1.2, M.PARKRAIL,
        { over: [M.LAWN,M.GRASS] });
      // Вход соединён с дорогой, у луж есть сухая полоса для прохода.
      a.line([[298,451],[275,423],[252,397],[239,377],[228,363]], 6, M.PARKPATH);
      a.line([[228,363],[230,357],[247,357]], 5, M.PARKPATH);
      [[274,333,4,1.8],[319,365,4.6,1.9],[389,413,4,1.6],[265,410,2.5,1.4]]
        .forEach(([x,y,rx,ry]) => a.ellipse(x,y,rx,ry,M.PUDDLE,{over:[M.PARKPATH]}));

      // Игровая площадка: крытая башенка с горкой и качели, без футбольного поля.
      a.rect(183,327,51,31,M.SAND);
      a.prop("parkTower",214,349);
      a.prop("parkSwings",195,349);
      // Баскетбольная площадка рядом; сетка по периметру и проход на юге.
      a.rect(245,338,48,32,M.COURT);
      a.prop("court",246,339,{w:Math.round(46*a.k),h:Math.round(30*a.k)});
      a.line([[244,338],[294,338],[294,371],[275,371]],1,M.MESH);
      a.line([[266,371],[244,371],[244,338]],1,M.MESH);
      a.prop("basketHoop",249,354);
      a.prop("basketHoop",290,354);

      // Большая открытая лужайка со столами и скамейками.
      [[178,372],[211,387],[282,408]].forEach(([x,y])=>a.prop("picnic",x,y));
      a.prop("parkBench",298,374);
      a.prop("parkBench",352,401);
      [[160,318,3.4],[207,305,3],[282,320,3.7],[328,350,2.6],[365,380,3.3],[414,411,4]]
        .forEach(([x,y,size])=>a.prop("boulder",x,y,{size}));
      // Растительность по краям, игровое оборудование и центр газона не перекрыты.
      [[125,346,"pine"],[137,384,"autumn"],[160,399,"oak"],[181,411,"pine"],
       [202,420,"autumn"],[237,432,"pine"],[319,438,"autumn"],[350,436,"pine"],
       [400,432,"autumn"],[421,423,"pine"],[298,305,"pine"],[315,328,"autumn"],
       [351,354,"pine"],[391,384,"autumn"],[227,301,"autumn"],[165,311,"pine"],
       [150,347,"autumn"],[165,337,"pine"]]
        .forEach(([x,y,kind])=>a.tree(x,y,kind,kind==="pine"?5:4.5));
      a.light(218,350,48,[1,.72,.4],.48);
      a.light(270,353,44,[1,.72,.4],.42);
      a.light(246,391,46,[1,.72,.4],.38);
      a.loc("Городской парк",235,405,{look:[235,350]});

      // центр: мощёные кварталы
      a.rect(386, 50, 264, 255, M.WALK, { over: [M.GRASS] });
      a.rect(318, 212, 72, 90, M.WALK, { over: [M.GRASS] });
      a.rect(440, 302, 210, 60, M.WALK, { over: [M.GRASS] });

      // дороги
      a.road([[-10,374],[90,398],[180,430],[260,462],[330,470],[420,452],[500,437],[536,432]], 10, { mark: "dash", lampEvery: 52 });
      // Мост накрывает торец дороги: раньше её круглый конец и тротуар торчали на настиле.
      a.bridge([[538,431],[602,404]], 14);
      a.mark([[532,433],[600,405]], "dash");
      // деревянный пешеходный мостик ниже по течению: с парковой тропы на мысок у перекрёстка
      a.line([[504,447],[518,446],[534,452]], 4, M.PATH, { over: [M.GRASS, M.FOREST, M.SAND] });
      a.footbridge([[534,452],[592,429]], 6);
      a.line([[592,429],[598,414]], 4, M.PATH, { over: [M.GRASS] });
      a.road([[600,405],[548,385],[480,348],[410,305],[350,266],[312,228],[300,190],[312,158],[345,140],[390,138]], 11, { mark: "dash" });
      a.road([[600,405],[612,432],[628,462],[668,540],[712,615],[748,690]], 10, { mark: "dash", lampEvery: 56 });
      a.bridge([[607,420],[623,458]], 14, { bays: 0, endLamps: false });
      a.road([[600,405],[655,385],[720,362],[790,340],[812,318],[812,300]], 10, { mark: "dash" });
      a.road([[402,300],[910,300]], 10, { mark: "dash" });
      a.road([[306,210],[850,210],[862,250],[862,300]], 10, { mark: "dash" });
      a.road([[390,138],[645,140]], 10); // до перекрёстка, без выступа за него
      a.road([[400,95],[645,95]], 9);
      a.road([[435,55],[693,55]], 9); // до диагонали, а не тупик рядом с ней
      a.road([[390,138],[390,300]], 9);
      a.road([[435,55],[435,300]], 9);
      a.road([[488,55],[488,210]], 9);
      a.road([[540,-10],[540,382]], 11, { mark: "dash" });
      a.road([[595,55],[595,300]], 9);
      a.road([[645,95],[645,300]], 9);
      a.road([[645,95],[690,60],[712,24]], 9);
      a.road([[650,-10],[760,42],[910,112]], 13, { mark: "yellow", walk: false, lampEvery: 70 });

      // мэрия и площадь
      a.rect(444, 256, 90, 40, M.PLAZA);
      a.building({ x: 458, y: 220, w: 62, h: 34, roof: "slate", wall: "brick", style: "flat", depth: 9, lit: 0.6, door: true, kind: "mayor", fpH: 12,
        draw(ctx, b, F) {
          const cx = b.x + b.w / 2;
          F(cx - 4, b.y + b.h - 7, 8, 6, "#b8a78a"); F(cx - 2, b.y + b.h - 5, 4, 4, "#4a3024"); // портал
        } });
      a.rect(462, 255, 16, 3, M.HEDGE); a.rect(500, 255, 16, 3, M.HEDGE); // кусты вдоль фасада, как на фото
      a.prop("fountain", 488, 278);
      a.prop("usflag", 510, 289); // на площади, у дороги; основание на земле
      a.prop("statue", 456, 268); a.prop("statue", 520, 268);
      a.tree(452, 290, "oak", 4); a.tree(524, 290, "oak", 4);
      a.loc("Мэрия", 488, 260);

      // клиника
      a.building({ x: 346, y: 216, w: 36, h: 36, roof: "white", wall: "cream", style: "flat", depth: 7, cross: true, lit: 0.7, door: true, kind: "clinic", fpH: 10,
        winColor: ["#c8f0ff", "#e6f7ff"], winLight: [0.6, 0.9, 1] });
      a.prop("car", 330, 262, { color: "#e6e2ea" });
      a.loc("Клиника", 366, 260);

      // полиция
      // как на фото: одно длинное невысокое здание и рядом одно маленькое
      a.building({ x: 680, y: 118, w: 52, h: 18, roof: "grey", wall: "cream", style: "flat", depth: 5, lit: 0.6, door: true, kind: "police", fpH: 6.5 });
      a.building({ x: 738, y: 121, w: 14, h: 13, roof: "grey", wall: "cream", style: "flat", depth: 4, lit: 0.4, door: true, kind: "policeAnnex", fpH: 4.2 });
      a.lot(680, 142, 52, 26, { vertical: true, cars: 0.3 });
      a.prop("police", 688, 150); a.prop("police", 716, 160);
      a.prop("flag", 735, 135);
      a.loc("Полицейский участок", 706, 144);

      // закусочная
      a.building({ x: 602, y: 150, w: 38, h: 26, roof: "red", wall: "cream", style: "flat", depth: 7, lit: 0.95, door: true, kind: "diner", fpH: 6,
        sign: { text: "24/7", color: "#ff5fa0", y: 3 }, glow: { r: 26, c: [1, 0.4, 0.6], i: 0.45 } });
      a.lot(602, 180, 38, 22, { vertical: true, cars: 0.6 });
      a.loc("Круглосуточная закусочная", 621, 180);

      // бар «Смена»
      a.building({ x: 602, y: 306, w: 38, h: 26, roof: "black", wall: "dark", style: "flat", depth: 7, lit: 0.8, door: true, kind: "bar", fpH: 7,
        winColor: ["#ff4a64", "#ff7a5a"], winLight: [1, 0.3, 0.3], sign: { text: "БАР", color: "#ff3b54", y: 4 } });
      a.emit("neon", 621, 309, { w: 14, h: 6, color: [1, 0.25, 0.35] });
      a.loc("Бар «Смена»", 621, 337);

      // мотель
      // как на фото: двухэтажный светлый корпус с галереей и низкий ресепшен слева
      a.building({ x: 722, y: 252, w: 64, h: 22, roof: "green", wall: "cream", style: "flat", depth: 8, lit: 0.6, door: false, kind: "motel", fpH: 7.2 });
      a.building({ x: 702, y: 262, w: 17, h: 12, roof: "green", wall: "cream", style: "flat", depth: 4, lit: 0.7, door: true, kind: "motel", lobby: true, fpH: 3.4,
        sign: { text: "МОТЕЛЬ", color: "#ff6a7c", level: 2.7, half: 2.1, height: 0.9 } });
      a.lot(720, 277, 66, 18, { vertical: true, cars: 0.5 });
      a.prop("motelsign", 712, 290, { z: 0 });
      a.loc("Мотель", 753, 280);

      // квартал за мэрией и прочие дома центра
      const shop = (x, y, w, h, roof, extra = {}) => a.building(Object.assign({ x, y, w, h, roof, wall: "brick", style: "flat", lit: 0.5 }, extra));
      // ряд A — домики
      housesAlong(a, [[440, 75], [640, 75]], { spacing: 26, off: 0, sides: [1], allowed: [M.WALK, M.GRASS], w: 16, h: 12 });
      housesAlong(a, [[430, 38], [640, 38]], { spacing: 30, off: 0, sides: [1], allowed: [M.WALK, M.GRASS, M.FOREST], w: 16, h: 12 });
      // ряд B
      shop(442, 102, 40, 30, "grey"); shop(495, 102, 38, 30, "slate", { style: "gable" }); shop(548, 102, 40, 30, "grey");
      shop(602, 102, 36, 30, "red", { style: "gable", wall: "siding" });
      // ряд C
      a.lot(396, 146, 32, 58, { vertical: false, cars: 0.5 });
      shop(442, 147, 40, 32, "blue"); a.lot(442, 182, 40, 22, { cars: 0.4 });
      shop(495, 148, 38, 54, "slate", { style: "gableV", lit: 0.35 });
      shop(548, 147, 40, 50, "grey", { lit: 0.4 });
      // ряд D
      shop(396, 218, 32, 34, "slate"); a.lot(396, 256, 32, 38, { vertical: false, cars: 0.3 });
      shop(548, 216, 40, 30, "blue", { lit: 0.6 }); a.lot(548, 250, 40, 44, { cars: 0.5 });
      shop(602, 216, 36, 28, "red", { style: "gable", wall: "siding" }); shop(602, 250, 36, 40, "grey");
      // южнее улицы
      a.lot(448, 306, 84, 50, { cars: 0.55 });
      shop(548, 308, 40, 24, "slate"); a.lot(548, 336, 40, 22, { cars: 0.3 });
      // восточная часть
      a.lot(660, 222, 46, 66, { vertical: false, cars: 0.45 });
      shop(800, 248, 32, 24, "red", { style: "gable", wall: "siding", lit: 0.6 });
      shop(816, 168, 26, 30, "grey");
      shop(780, 222, 22, 18, "brown", { style: "gable" });
      a.trees([[650, 100], [850, 100], [850, 205], [650, 205]], 10, ["oak", "pine"], { on: [M.GRASS] });
      a.trees([[650, 215], [905, 215], [905, 295], [650, 295]], 8, ["oak"], { on: [M.GRASS] });

      // ведьмина лавка
      a.line([[312,158],[302,130],[292,106]], 7, M.PATH);
      a.building({ x: 272, y: 76, w: 32, h: 24, roof: "purple", wall: "purple", style: "gable", depth: 7, lit: 0.95, door: true, chimney: true, kind: "witch", fpH: 6,
        winColor: ["#c77dff", "#9d4edd", "#e0aaff"], winLight: [0.7, 0.35, 1], doorLight: [0.7, 0.35, 1],
        draw(ctx, b, F) { F(b.x + 3, b.y + 3, 3, 3, "#c77dff"); F(b.x + b.w - 7, b.y + 2, 4, 2, "#2a1f30"); } });
      a.prop("cauldron", 314, 96);
      a.prop("candle", 268, 104); a.prop("candle", 306, 108); a.prop("candle", 278, 110);
      a.tree(252, 80, "dead", 6); a.tree(330, 70, "dead", 5); a.tree(256, 120, "crimson", 5);
      a.light(288, 100, 34, [0.65, 0.3, 1], 0.6);
      a.emit("smoke", 296, 77, { color: "rgba(190,140,255,", rate: 0.25 });
      a.loc("Ведьмина лавка", 288, 106);

      // водопад
      a.loc("Водопад", 195, 214, { look: [206, 154] });

      // жилой район
      const RES = [[262,466],[232,500],[160,494],[96,494],[62,532],[66,590],[110,614],[190,614],[250,596],[282,560],[292,520],[262,466]];
      a.road(RES, 9, { lampEvery: 48 });
      a.road([[64,552],[286,552]], 8, { lampEvery: 60 });
      housesAlong(a, RES, { spacing: 23, off: 17, sides: [1, -1] });
      housesAlong(a, [[70, 552], [280, 552]], { spacing: 24, off: 16, sides: [1, -1] });
      a.loc("Жилой район", 140, 495, { look: [100, 470] });

      // лес и тропа к домикам
      a.line([[498,440],[504,470],[494,505],[472,535],[454,560]], 8, M.PATH, { over: [M.FOREST, M.GRASS] });
      a.prop("campfire", 512, 482);
      a.emit("fire", 512, 482);
      a.light(512, 482, 30, [1, 0.55, 0.2], 0.7);
      a.prop("rocks", 512, 482, { n: 5, spread: 9 });
      a.prop("sign", 494, 452);
      a.loc("Лес", 503, 472, { look: [512, 490] });

      // дома в лесу
      [[404,548],[428,536],[472,542],[418,576],[478,578]].forEach(([x, y], i) => {
        const dx = 452 - (x + 8.5), dy = 566 - (y + 7);
        const gate = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "E" : "W") : (dy > 0 ? "S" : "N");
        a.building({ frontSide: gate, x, y, w: 17, h: 14, roof: "brown", wall: "wood", style: i % 2 ? "gable" : "gableV", lit: 0.45, chimney: true, kind: "cabin", fpH: 5 });
        a.emit("smoke", x + 13, y + 1, { color: "rgba(160,150,170,", rate: 0.12 });
      });
      a.line([[454,560],[440,556],[424,566],[450,572],[480,572]], 4, M.PATH, { over: [M.GRASS] });
      a.light(452, 566, 30, [1, 0.6, 0.3], 0.35);
      a.loc("Дома в лесу", 452, 566, { look: [420, 545] });

      // радиоузел: на краю газона парка у дороги, напротив опушки — не в лесу и не у воды
      a.line([[370,434],[370,454]], 4, M.PATH, { over: [M.GRASS, M.LAWN] });
      a.building({ x: 358, y: 422, w: 24, h: 17, roof: "grey", wall: "brick", style: "flat", depth: 8, lit: 0.6, door: true, kind: "radio", fpH: 6, viewDist: 11,
        draw(ctx, b, F, lights) {
          // решётчатая мачта стоит на крыше и целиком остаётся над крышей
          const mx = b.x + 4, top = b.y + 4, bot = b.y + b.h - 8;
          F(mx, top, 1, bot - top, "#5a5664"); F(mx + 4, top, 1, bot - top, "#5a5664");
          for (let yy = top + 2; yy < bot; yy += 4) { F(mx + 1, yy, 3, 1, "#46424f"); F(mx + 2, yy + 2, 1, 1, "#46424f"); }
          F(mx, top - 2, 5, 2, "#6a6674");
          F(mx + 1, top - 4, 3, 2, "#ff3b3b");
          lights.push({ x: mx + 2, y: top - 3, r: 7, c: [1, 0.2, 0.2], i: 0.7 });
          // тарелка-антенна у края крыши
          F(b.x + b.w - 9, b.y + 3, 5, 4, "#8a8794"); F(b.x + b.w - 8, b.y + 4, 3, 2, "#5e5b68");
        } });
      a.light(370, 444, 18, [1, 0.72, 0.4], 0.45);
      a.loc("Радиоузел", 370, 444, { look: [370, 430] });

      // заброшенный санаторий: глубоко в лесу, к нему ведёт заросшая тропа от домов
      a.ellipse(548, 620, 42, 26, M.GRASS, { rough: 6, over: [M.FOREST] });
      a.line([[480,572],[503,572],[512,590],[514,612],[528,632],[548,634]], 9, M.PATH, { over: [M.FOREST, M.GRASS] });
      a.building({ x: 520, y: 596, w: 56, h: 30, roof: "slate", wall: "stone", style: "hip", depth: 10, lit: 0, door: false, kind: "sanatorium", fpH: 9,
        draw(ctx, b, F) {
          const cx = b.x + Math.floor(b.w / 2);
          // заколоченная дверь внизу
          F(cx - 3, b.y + b.h - 5, 6, 5, "#1a1410");
          F(cx - 4, b.y + b.h - 4, 8, 1, "#6a5236"); F(cx - 4, b.y + b.h - 2, 8, 1, "#5a4630");
          // провалы в крыше
          F(b.x + 12, b.y + 6, 4, 3, "#15121a"); F(b.x + b.w - 18, b.y + 9, 3, 2, "#15121a");
          // мох и прошлогодние листья на скатах
          [[6,4,5,2],[20,2,6,2],[34,7,4,3],[44,3,5,2],[10,12,6,2],[28,14,5,2]].forEach(([dx, dy, w, h]) => F(b.x + dx, b.y + dy, w, h, "rgba(52,74,48,0.75)"));
          // разбитые окна: тёмные проёмы с обломками рам
          for (let wx = b.x + 3; wx <= b.x + b.w - 5; wx += 6) if ((wx * 7) % 3 === 0) F(wx, b.y + b.h - 8, 2, 1, "#3a3640");
        } });
      [[526,592],[582,606],[534,652],[570,646]].forEach(([x, y]) => a.tree(x, y, "dead", 5));
      [[506,620,2.6],[586,628,2.2],[540,646,2]].forEach(([x, y, size]) => a.prop("boulder", x, y, { size }));
      a.loc("Заброшенный санаторий", 548, 634, { look: [548, 610] });

      // склад
      a.poly([[650,452],[830,432],[836,586],[736,602],[690,524]], M.LOT, { over: [M.GRASS, M.WALK] });
      a.building({ x: 712, y: 452, w: 80, h: 92, roof: "grey", wall: "siding", style: "flat", depth: 9, lit: 0.25, kind: "warehouse", fpH: 11,
        sign: { text: "СКЛАД", color: "#ffb347", y: 40 },
        draw(ctx, b, F) { for (let i = 0; i < 6; i++) F(b.x + 6 + i * 12, b.y + b.h - 8, 8, 7, "#2a2830"); } });
      a.prop("truck", 805, 456, { vertical: true, color: "#8a2a2a" });
      a.prop("truck", 815, 492, { vertical: true, color: "#c8a23a" });
      a.prop("truck", 722, 562, { color: "#2a5a8a" });
      a.prop("truck", 770, 574, { color: "#8a2a2a" });
      a.prop("truck", 670, 478, { vertical: true, color: "#c8a23a" });
      a.light(751, 548, 30, [1, 0.75, 0.4], 0.6);
      a.light(808, 470, 26, [1, 0.75, 0.4], 0.5);
      a.loc("Склад", 751, 552);

      a.spawn(488, 262);
      a.route([[-10,374],[90,398],[180,430],[260,462],[330,470],[420,452],[500,437],[536,432],[600,405],[612,432],[628,462],[668,540],[712,615],[748,690]], { speed: 34 });
      a.route([[600,405],[548,385],[480,348],[410,305],[350,266],[312,228],[300,190],[312,158],[345,140],[390,138],[660,140]], { speed: 26 });
      a.route([[650,-10],[760,42],[910,112]], { speed: 48 });
      a.route([[306,210],[850,210],[862,250],[862,300],[402,300]], { speed: 28 });
    },
  };

  /* ================= ЗАПАД: старый город за озером ================= */
  PW.defs.west = {
    key: "west", title: "Запад", vw: 900, vh: 600, k: 1.6, base: M.FOREST, seed: 1666,
    build(a) {
      a.poly([[80,20],[250,12],[400,35],[560,62],[650,115],[705,200],[745,300],[765,420],[730,480],[640,565],[420,592],
        [160,570],[100,480],[78,380],[82,250],[76,120]], M.GRASS, { rough: 9 });
      // берега и вода
      const SHORE = [[775,30],[780,120],[800,190],[790,250],[778,320],[795,400],[805,480],[830,540],[845,610]];
      a.line(SHORE, 16, M.ROCK, { over: [M.FOREST, M.GRASS], rough: 3 });
      a.poly([[790,-10],[910,-10],[910,610],[848,610],[832,540],[808,480],[798,400],[782,320],[794,250],[804,190],[784,120],[779,30]], M.WATER, { rough: 6 });
      a.poly([[-10,30],[40,45],[62,95],[58,160],[70,215],[66,270],[52,330],[30,385],[-10,400]], M.WATER, { rough: 6 });
      a.line([[-10, 110], [28, 160], [30, 260], [-10, 330]], 30, M.DEEP, { over: [M.WATER], rough: 4 });
      a.ellipse(856, 105, 26, 18, M.FOREST, { rough: 4 });
      a.ellipse(852, 262, 14, 30, M.FOREST, { rough: 4 });
      a.ellipse(872, 425, 20, 12, M.ROCK, { rough: 3 });
      a.ellipse(712, 82, 34, 20, M.WATER, { rough: 4 });
      a.ellipse(875, 520, 16, 10, M.FOREST, { rough: 3 });

      // мост через озеро
      a.line([[-10,227],[86,227]], 15, M.BRIDGE, { over: [M.WATER, M.DEEP, M.FOREST, M.GRASS, M.ROCK] });
      a.mark([[-10,227],[86,227]], "dash");
      a.light(20, 227, 24, [1, 0.72, 0.38], 0.5); a.light(60, 227, 24, [1, 0.72, 0.38], 0.5);

      // мощёный старый центр
      a.rect(110, 150, 190, 80, M.WALK, { over: [M.GRASS] });
      a.rect(122, 122, 116, 24, M.PLAZA, { over: [M.GRASS] });

      // улицы
      a.road([[80,227],[110,228],[200,229],[300,229],[360,258],[440,266],[520,272],[620,300]], 11, { mark: "dash" });
      a.road([[110,150],[300,150],[420,150],[560,150],[640,200]], 11, { mark: "dash" });
      // Верхняя улица обходит клуб и краснокрыший дом, не режет их углы.
      a.road([[110,40],[240,25],[330,58],[450,95],[490,90],[560,95],[585,125],[585,165.625]], 10);
      a.road([[640,200],[700,282],[738,370],[752,450],[718,500]], 10);
      a.road([[110,40],[110,335]], 10);
      a.road([[200,150],[200,229]], 9);
      a.road([[300,48],[300,229]], 9);
      a.road([[520,150],[520,272]], 9);
      a.road([[110,335],[250,302],[375,297],[520,302],[620,300]], 10, { mark: "dash" });
      a.road([[620,300],[690,350],[738,372]], 10);

      // казино
      a.building({ x: 124, y: 60, w: 112, h: 62, roof: "black", wall: "dark", style: "flat", depth: 9, lit: 0.9, door: true, kind: "casino", fpH: 13,
        winColor: ["#ffcf5a", "#ffe08a"], sign: { text: "КАЗИНО", color: "#ffcf5a", y: 22 },
        glow: { r: 44, c: [1, 0.8, 0.3], i: 0.5 } });
      a.emit("chase", 124, 60, { w: 112, h: 53, color: "#ffd86a" });
      a.lot(242, 62, 52, 60, { vertical: false, cars: 0.7 });
      a.loc("Казино", 180, 132);

      // кинотеатр
      a.building({ x: 212, y: 158, w: 80, h: 56, roof: "slate", wall: "brick", style: "flat", depth: 9, lit: 0.5, door: true, kind: "cinema", fpH: 12,
        sign: { text: "КИНО", color: "#ff6a3d", y: 34 }, glow: { r: 32, c: [1, 0.5, 0.25], i: 0.5 } });
      a.emit("chase", 226, 189, { w: 52, h: 11, color: "#ffcf7a" });
      a.loc("Кинотеатр", 252, 222);

      // дома старого центра
      a.building({ x: 118, y: 158, w: 36, h: 28, roof: "red", wall: "brick", style: "gable", lit: 0.5 });
      a.building({ x: 118, y: 192, w: 36, h: 28, roof: "slate", wall: "brick", style: "flat", lit: 0.4 });
      a.building({ x: 160, y: 158, w: 32, h: 62, roof: "grey", wall: "brick", style: "flat", lit: 0.45 });
      a.building({ x: 318, y: 98, w: 40, h: 40, roof: "brown", wall: "brick", style: "hip", lit: 0.5 });
      a.building({ x: 366, y: 108, w: 40, h: 30, roof: "slate", wall: "brick", style: "gable", lit: 0.4 });
      a.building({ x: 498, y: 116, w: 44, h: 24, roof: "red", wall: "brick", style: "gable", lit: 0.5 });
      a.building({ x: 318, y: 164, w: 40, h: 50, roof: "red", wall: "brick", style: "gableV", lit: 0.45 });
      a.building({ x: 120, y: 244, w: 40, h: 30, roof: "grey", wall: "brick", style: "flat", lit: 0.4 });
      a.building({ x: 172, y: 244, w: 36, h: 30, roof: "brown", wall: "brick", style: "gable", lit: 0.5 });
      a.building({ x: 222, y: 244, w: 40, h: 34, roof: "slate", wall: "brick", style: "flat", lit: 0.35 });
      a.building({ x: 560, y: 314, w: 20, h: 15, roof: "red", wall: "siding", style: "gable", lit: 0.5, chimney: true });
      a.building({ x: 592, y: 322, w: 20, h: 15, roof: "brown", wall: "siding", style: "gable", lit: 0.5, chimney: true });
      a.building({ x: 646, y: 246, w: 18, h: 14, roof: "brown", wall: "wood", style: "gable", lit: 0.6, chimney: true });
      a.emit("smoke", 660, 247, { color: "rgba(160,150,170,", rate: 0.12 });
      a.trees([[110, 30], [300, 30], [300, 140], [110, 140]], 8, ["oak", "pine"], { on: [M.GRASS] });
      a.trees([[300, 40], [560, 70], [560, 140], [300, 140]], 12, ["oak", "pine"], { on: [M.GRASS] });
      a.trees([[530, 150], [700, 190], [740, 300], [620, 300], [530, 270]], 16, ["oak", "oak", "crimson"], { on: [M.GRASS] });

      // клуб
      a.building({ x: 418, y: 104, w: 62, h: 36, roof: "black", wall: "dark", style: "flat", depth: 8, lit: 0.9, door: true, kind: "club", fpH: 9,
        winColor: ["#ff4fb0", "#c03aff"], winLight: [1, 0.3, 0.75], doorLight: [1, 0.3, 0.7],
        sign: { text: "КЛУБ", color: "#ff4fb0", y: 6 } });
      a.emit("neon", 449, 110, { w: 20, h: 6, color: [1, 0.3, 0.7] });
      a.loc("Клуб для взрослых", 449, 145);

      // церковь и кладбище
      a.building({ x: 370, y: 190, w: 78, h: 22, roof: "slate", wall: "stone", style: "gable", depth: 5, lit: 0, windows: false, kind: "church", fpH: 11 });
      a.building({ x: 386, y: 168, w: 46, h: 76, roof: "slate", wall: "stone", style: "gableV", depth: 8, lit: 0.9, door: true, kind: "church", fpH: 14,
        winColor: ["#ff3b54", "#4a7dff", "#ffcf5a", "#b05aff"], winLight: [0.9, 0.4, 0.6], doorLight: [1, 0.6, 0.35],
        draw(ctx, b, F) {
          const cx = b.x + b.w / 2;
          F(cx - 6, b.y - 12, 12, 14, "#2a2f3c"); F(cx - 6, b.y - 12, 6, 14, "#3a4152"); // башня
          F(cx - 1, b.y - 22, 2, 11, "#c9c0d0"); F(cx - 4, b.y - 19, 8, 2, "#c9c0d0"); // крест
          F(cx - 3, b.y + 20, 6, 6, "#3a1420"); F(cx - 2, b.y + 21, 4, 4, "#a3132c"); // роза-витраж
        } });
      a.light(409, 230, 26, [0.9, 0.3, 0.45], 0.45);
      a.building({ x: 402, y: 157, w: 14, h: 12, roof: "slate", wall: "stone", style: "hip", depth: 3, lit: 0, windows: false, kind: "churchtower", fpH: 26, sortY: 250 });
      a.prop("spire", 409, 163, { z: 26 });
      a.rect(452, 170, 58, 72, M.GRAVE, { over: [M.GRASS] });
      for (let gy = 178; gy < 238; gy += 10) for (let gx = 458; gx < 506; gx += 8) a.prop("grave", gx + ((gy / 10) % 2) * 2, gy, { cross: (gx + gy) % 3 === 0 });
      a.tree(460, 172, "dead", 6); a.tree(504, 236, "dead", 5);
      a.emit("ghostfog", 481, 206, { w: 58, h: 70 });
      a.loc("Церковь", 409, 252);

      // библиотека
      a.building({ x: 548, y: 190, w: 62, h: 52, roof: "copper", wall: "stone", style: "hip", depth: 9, lit: 0.75, door: true, kind: "library", fpH: 12,
        draw(ctx, b, F) {
          const cx = b.x + b.w / 2, cy = b.y + 18;
          for (let yy = -8; yy <= 8; yy++) for (let xx = -8; xx <= 8; xx++) if (xx * xx + yy * yy <= 64) F(cx + xx, cy + yy, 1, 1, (xx + yy) % 4 === 0 ? "#bfe8ff" : "#5d8fa6");
          for (let i = 0; i < 6; i++) F(b.x + 8 + i * 9, b.y + b.h - 9, 2, 8, "#a8a094");
        } });
      a.light(579, 208, 24, [0.6, 0.85, 1], 0.4);
      a.loc("Библиотека", 579, 252);

      // особняк: банкетный зал, сады, бассейн
      a.ellipse(375, 446, 262, 140, M.HEDGE, { ring: 7 });
      a.ellipse(375, 446, 256, 134, M.LAWN);
      a.rect(363, 298, 24, 14, M.GRAVEL);
      a.rect(366, 306, 18, 36, M.GRAVEL);
      a.rect(206, 440, 250, 112, M.GRAVEL);
      a.rect(216, 452, 230, 88, M.POOL);
      a.line([[262, 434], [262, 360], [488, 360], [488, 434]], 8, M.GRAVEL);
      a.line([[140, 446], [206, 446]], 8, M.GRAVEL);
      a.line([[456, 446], [612, 446]], 8, M.GRAVEL);
      const garden = (cx, cy) => {
        a.ellipse(cx, cy, 34, 30, M.GRAVEL);
        a.ellipse(cx, cy, 28, 24, M.HEDGE, { ring: 4 });
        a.ellipse(cx, cy, 18, 15, M.LAWN);
        a.ellipse(cx, cy, 12, 9, M.HEDGE, { ring: 3 });
      };
      garden(180, 390); garden(570, 390); garden(170, 500); garden(580, 500);
      a.building({ x: 270, y: 342, w: 210, h: 88, roof: "slate", wall: "stone", style: "hip", depth: 11, lit: 0.85, door: true, kind: "manor", fpH: 16,
        draw(ctx, b, F) {
          // два внутренних дворика
          const cw = 40, ch = 26;
          [[b.x + 34, b.y + 18], [b.x + b.w - 34 - cw, b.y + 18]].forEach(([x, y]) => {
            F(x, y, cw, ch, "#4a5040"); F(x + 2, y + 2, cw - 4, ch - 4, "#1f3527"); F(x + cw / 2 - 2, y + ch / 2 - 2, 4, 4, "#77727e");
          });
          for (let i = 0; i < 12; i++) F(b.x + 40 + i * 12, b.y + b.h - 10, 2, 9, "#cfc6b6");
          // трубы на коньке и светящиеся слуховые окна
          const ridge = b.y + Math.floor((b.h - 11) / 2);
          for (let x = b.x + 92; x < b.x + b.w - 92; x += 22) { F(x, ridge - 4, 4, 6, "#4a4452"); F(x, ridge - 4, 4, 1, "#6a6372"); F(x + 1, ridge - 3, 2, 1, "#15121a"); }
          for (let x = b.x + 30; x < b.x + b.w - 30; x += 16) {
            const y = b.y + b.h - 11 - 9;
            F(x - 1, y - 1, 6, 5, "#20242f"); F(x, y, 4, 3, (x / 16) % 3 < 1 ? "#ffcf7a" : "#ffb35c");
          }
          F(b.x + b.w / 2 - 8, ridge - 2, 16, 3, "#3a4152");
        } });
      a.building({ x: 256, y: 332, w: 26, h: 30, roof: "slate", wall: "stone", style: "hip", depth: 8, lit: 0.8, kind: "tower", fpH: 24, sortY: 440 });
      a.building({ x: 468, y: 332, w: 26, h: 30, roof: "slate", wall: "stone", style: "hip", depth: 8, lit: 0.8, kind: "tower", fpH: 24, sortY: 440 });
      a.building({ x: 352, y: 331, w: 46, h: 11, roof: "stone", wall: "stone", style: "flat", depth: 6, lit: 0, windows: false, kind: "portico", fpH: 9, sortY: 441,
        draw(ctx, b, F) { for (let i = 0; i < 6; i++) F(b.x + 3 + i * 12, b.y + b.h - 6, 3, 6, "#e0d8c8"); } });
      a.prop("fountain", 322, 318); a.prop("fountain", 428, 318);
      a.prop("statue", 222, 446); a.prop("statue", 530, 446); a.prop("statue", 300, 556); a.prop("statue", 450, 556);
      a.prop("flowers", 150, 420, { w: 60, h: 40, n: 30 });
      a.prop("flowers", 540, 420, { w: 60, h: 40, n: 30 });
      a.light(331, 496, 70, [0.35, 0.85, 0.82], 0.6);
      a.light(375, 440, 40, [1, 0.75, 0.45], 0.5);
      a.emit("garland", 375, 446, { rx: 262, ry: 140 });
      a.emit("pool", 216, 452, { w: 230, h: 88 });
      a.trees([[120, 330], [640, 330], [640, 580], [120, 580]], 22, ["oak", "willow", "crimson"], { on: [M.LAWN] });
      a.loc("Банкетный зал", 375, 324);

      a.spawn(96, 228);
      a.route([[-10,227],[110,228],[200,229],[300,229],[360,258],[440,266],[520,272],[620,300],[690,350],[738,372]], { speed: 30 });
      a.route([[110,150],[300,150],[420,150],[560,150],[640,200],[700,282],[738,370],[752,450],[718,500]], { speed: 26 });
    },
  };
})();

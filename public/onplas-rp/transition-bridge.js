/* Onplas transition bridge — переход между разделами «Ставни».
   Слушает события от transitions.js:
   onplas:section-transition {key} и onplas:map-transition {targetMap,direction}.
   Приложение меняет раздел через 575 мс после клика, поэтому к этому моменту
   экран должен быть полностью закрыт (COVER_MS меньше 575).
   Переход между картами (Север / Запад) не менялся. */
(function () {
  var SECTION_META = {
    home:      { order: 0 },
    rules:     { order: 1 },
    lore:      { order: 2 },
    locations: { order: 3 },
    combat:    { order: 4 },
  };
  var MAP_MS = 1050;

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var simpleMode = reduceMotion || typeof Element.prototype.animate !== "function";

  function h(tag, cls, style, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (style) for (var k in style) el.style[k] = style[k];
    if (text != null) el.textContent = text;
    return el;
  }
  function svgEl(html, cls, viewBox) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", viewBox || "0 0 100 100");
    s.setAttribute("aria-hidden", "true");
    if (cls) s.setAttribute("class", cls);
    s.innerHTML = html;
    return s;
  }
  function deco() {
    var d = h("div", "onplas-t onplas-deco");
    d.appendChild(h("span", "onplas-t onplas-deco-line onplas-deco-line-l"));
    d.appendChild(h("span", "onplas-t onplas-deco-diamond"));
    d.appendChild(h("span", "onplas-t onplas-deco-line onplas-deco-line-r"));
    return d;
  }

  /* ================= «СТАВНИ» =================
     Узкие тёмные створки, как резные ставни старого дома, волной
     поворачиваются и закрывают экран; на них собирается общий орнамент —
     тонкая линия с ромбами. Затем створки так же волной поворачиваются дальше
     и открывают новый раздел. */
  var shutter = h("div", "onplas-t onplas-shutter onplas-blinds");
  shutter.setAttribute("aria-hidden", "true");

  var VARIANT_CSS = [
    ".onplas-blinds{perspective:1400px}",
    ".onplas-slat{position:absolute;top:0;bottom:0;transform-origin:50% 50%;backface-visibility:visible;will-change:transform;",
      "background:linear-gradient(180deg,#0d0714 0%,#08050d 48%,#0b0611 100%);",
      "box-shadow:inset 1px 0 0 rgba(255,110,130,.16),inset -1px 0 0 rgba(0,0,0,.6)}",
    ".onplas-slat-frame{position:absolute;left:9px;right:9px;top:calc(14px + var(--arch));bottom:14px;",
      "border:1px solid rgba(255,110,130,.24);border-top:0}",
    ".onplas-slat-arch{position:absolute;left:9px;right:9px;top:14px;height:calc(var(--arch) + 1px);overflow:visible}",
    ".onplas-slat-line{position:absolute;left:0;right:0;top:50%;height:1px;margin-top:-.5px;",
      "background:linear-gradient(90deg,rgba(255,92,112,.55),rgba(255,150,160,.75) 50%,rgba(255,92,112,.55));",
      "box-shadow:0 0 10px rgba(255,59,84,.55)}",
    ".onplas-slat-gem{position:absolute;left:50%;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;transform:rotate(45deg);",
      "background:#ff4d62;box-shadow:0 0 14px rgba(255,77,98,.95),0 0 3px rgba(255,220,214,.8)}",
    ".onplas-slat-glow{position:absolute;left:0;right:0;top:50%;height:46%;transform:translateY(-50%);",
      "background:radial-gradient(ellipse 60% 50% at 50% 50%,rgba(120,16,38,.32),transparent 70%)}",
    ".onplas-slat-sheen{position:absolute;inset:0;opacity:0}",
    ".onplas-glint{position:absolute;left:0;top:50%;width:34vw;height:120px;margin-top:-60px;opacity:0;pointer-events:none;",
      "background:radial-gradient(ellipse 50% 3% at 50% 50%,rgba(255,236,230,.95),rgba(255,120,140,.5) 40%,transparent 72%),",
      "radial-gradient(ellipse 40% 40% at 50% 50%,rgba(255,59,84,.16),transparent 70%);mix-blend-mode:screen}",
  ];

  var slats = [];
  var glint = h("div", "onplas-t onplas-glint");
  var VARIANT = {
    COVER_MS: 500, HOLD_MS: 300, REVEAL_MS: 640,
    start: function (run) {
      var n = Math.max(5, Math.min(11, Math.round(run.w / 140)));
      if (slats.length !== n) {
        slats.forEach(function (s) { s.el.remove(); });
        slats = [];
        for (var i = 0; i < n; i++) {
          var el = h("div", "onplas-t onplas-slat");
          el.appendChild(h("div", "onplas-t onplas-slat-glow"));
          el.appendChild(h("div", "onplas-t onplas-slat-frame"));
          // стрельчатая арка над рамкой, как в готическом окне
          el.appendChild(svgEl(
            '<path d="M0.5 60 L0.5 34 Q0.5 10 50 0.8 Q99.5 10 99.5 34 L99.5 60" fill="none" stroke="rgba(255,110,130,.3)" stroke-width="1" vector-effect="non-scaling-stroke"/>' +
            '<path d="M8 60 L8 37 Q8 17 50 9 Q92 17 92 37 L92 60" fill="none" stroke="rgba(255,110,130,.14)" stroke-width="1" vector-effect="non-scaling-stroke"/>' +
            '<path d="M50 20 L52.5 26 L50 32 L47.5 26 Z" fill="rgba(255,77,98,.5)"/>',
            "onplas-slat-arch", "0 0 100 60"
          ));
          el.lastChild.setAttribute("preserveAspectRatio", "none");
          el.appendChild(h("div", "onplas-t onplas-slat-line"));
          el.appendChild(h("div", "onplas-t onplas-slat-gem"));
          var sheen = h("div", "onplas-t onplas-slat-sheen");
          el.appendChild(sheen);
          shutter.appendChild(el);
          slats.push({ el: el, sheen: sheen });
        }
      }
      if (!glint.parentNode) shutter.appendChild(glint);
      shutter.appendChild(glint);
      var width = run.w / n;
      shutter.style.setProperty("--arch", Math.round((width - 18) * 0.6) + "px");
      slats.forEach(function (s, i) {
        s.el.style.left = (i * width - 0.5) + "px";
        s.el.style.width = (width + 1) + "px";
        s.el.style.visibility = "hidden";
        // волна идёт от края, с которого «пришёл» раздел
        s.order = run.dir === 1 ? n - 1 - i : i;
      });
      run.n = n;
    },
    draw: function (t, run) {
      var n = run.n;
      var turn = 300, stagger = (run.cover - turn) / Math.max(1, n - 1);
      var turnOut = 360, staggerOut = (VARIANT.REVEAL_MS - turnOut) / Math.max(1, n - 1);
      for (var i = 0; i < slats.length; i++) {
        var s = slats[i];
        var angle;
        if (t < run.reveal0) {
          var p = easeOut((t - s.order * stagger) / turn);
          angle = 90 * (1 - p);
        } else {
          var q = easeIn((t - run.reveal0 - s.order * staggerOut) / turnOut);
          angle = -90 * q;
        }
        angle *= run.dir;
        var visible = Math.abs(angle) < 89.5;
        s.el.style.visibility = visible ? "visible" : "hidden";
        s.el.style.transform = "rotateY(" + angle.toFixed(2) + "deg)";
        // блик и тень на повёрнутой створке
        var k = Math.abs(angle) / 90;
        var lit = angle * run.dir > 0 ? 0.16 : 0.08;
        s.sheen.style.opacity = String(k);
        s.sheen.style.background = "linear-gradient(" + (angle > 0 ? 90 : 270) + "deg,rgba(255,120,140," + (lit * k).toFixed(3) + "),rgba(0,0,0," + (0.55 * k).toFixed(3) + "))";
      }
      // пока ставни закрыты, по линии орнамента пробегает блик
      var gStart = run.cover - 120, gEnd = run.reveal0 + 160;
      var gp = clamp01((t - gStart) / (gEnd - gStart));
      var gx = run.dir === 1 ? 1 - gp : gp;
      glint.style.opacity = String(Math.sin(Math.PI * gp) * 0.95);
      glint.style.transform = "translateX(" + ((gx * 1.3 - 0.15) * run.w - run.w * 0.17).toFixed(1) + "px)";
    },
    stop: function () {
      glint.style.opacity = "0";
      slats.forEach(function (s) { s.el.style.visibility = "hidden"; });
    },
  };

  /* ================= MAP CROSSING ================= */
  var mapOverlay = null;
  function buildMapOverlay(targetMap, direction) {
    var isWest = targetMap === "west";
    var ov = h("div", "onplas-t onplas-map");
    ov.setAttribute("aria-hidden", "true");
    ov.appendChild(h("div", "onplas-t onplas-map-tint " + (isWest ? "onplas-tint-w" : "onplas-tint-n")));
    ov.appendChild(h("div", "onplas-t onplas-map-grid " + (isWest ? "onplas-grid-w" : "onplas-grid-n")));
    var sweep = h("div", "onplas-t onplas-map-sweep");
    ov.appendChild(sweep);

    var compWrap = h("div", "onplas-t onplas-map-compass");
    compWrap.appendChild(h("div", "onplas-t onplas-map-compass-glow"));
    compWrap.appendChild(svgEl(
      '<g class="onplas-ring-a"><circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,140,150,.5)" stroke-width=".8" stroke-dasharray="2 4"/></g>' +
      '<circle class="onplas-ring-draw" cx="50" cy="50" r="38" fill="none" stroke="rgba(255,190,195,.6)" stroke-width=".7" pathLength="1" transform="rotate(-90 50 50)"/>' +
      '<text x="50" y="17" text-anchor="middle" font-size="8" font-weight="bold" fill="' + (isWest ? "rgba(255,180,190,.6)" : "#ff7280") + '">N</text>' +
      '<text x="50" y="89" text-anchor="middle" font-size="8" fill="rgba(255,180,190,.6)">S</text>' +
      '<text x="14" y="53" text-anchor="middle" font-size="8" font-weight="bold" fill="' + (isWest ? "#ff7280" : "rgba(255,180,190,.6)") + '">W</text>' +
      '<text x="86" y="53" text-anchor="middle" font-size="8" fill="rgba(255,180,190,.6)">E</text>' +
      '<g class="onplas-needle ' + (isWest ? "onplas-needle-w" : "onplas-needle-n") + '">' +
        '<path d="M 50 20 L 54.5 49 L 50 45 L 45.5 49 Z" fill="#ff3b54"/>' +
        '<path d="M 50 80 L 54.5 51 L 50 55 L 45.5 51 Z" fill="rgba(255,200,210,.45)"/>' +
      "</g>" +
      '<circle cx="50" cy="50" r="3" fill="#ffd8dc"/>',
      "onplas-map-compass-svg"
    ));
    ov.appendChild(compWrap);

    var col = h("div", "onplas-t onplas-map-col");
    col.appendChild(h("div", "onplas-t onplas-map-kicker", null, "КАРТА ОНПЛЭСА"));
    col.appendChild(h("div", "onplas-t onplas-map-title", null,
      isWest ? "ПЕРЕХОД НА ЗАПАД" : "ПЕРЕХОД НА СЕВЕР"));
    col.appendChild(deco());
    ov.appendChild(col);

    requestAnimationFrame(function () {
      sweep.classList.add(direction === "to-west" ? "onplas-sweep-w" : "onplas-sweep-n");
    });
    return ov;
  }


  /* ================= KEYFRAMES / LAYOUT ================= */
  var DISPLAY_FONT = "'Cinzel Decorative','Forum','Noto Sans Symbols 2','Noto Sans Symbols',serif";
  var HEADING_FONT = "'Cinzel','Forum','Noto Sans Symbols 2','Noto Sans Symbols',serif";
  var style = document.createElement("style");
  style.textContent = [
    "#onplas-transition-root{position:fixed;inset:0;z-index:2147483000;pointer-events:none;isolation:isolate}",
    "#root [class~='fixed'][class~='inset-0'][class~='z-[300]'][class~='overflow-hidden']{display:none!important}",
    ".onplas-t{margin:0;padding:0;box-sizing:border-box}",
    ".onplas-shutter{position:absolute;inset:0;overflow:hidden;visibility:hidden}",
    ".onplas-shutter.onplas-active{visibility:visible;pointer-events:auto}",
    ".onplas-shutter.onplas-done{pointer-events:none}",
  ].concat(VARIANT_CSS, [
    ".onplas-still-veil{position:absolute;inset:0;opacity:0;background:#07040c}",
    /* орнамент (используется и переходом между картами) */
    ".onplas-rings{position:absolute;left:-14%;top:-14%;width:128%;height:128%;overflow:visible}",
    ".onplas-ring-a,.onplas-ring-b,.onplas-needle{transform-box:view-box;transform-origin:50% 50%}",
    ".onplas-ring-a{animation:onplas-spin 18s linear infinite}",
    ".onplas-ring-draw{stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset 1.05s cubic-bezier(.22,1,.36,1) .12s}",
    ".onplas-map.onplas-active .onplas-ring-draw{stroke-dashoffset:0}",
    ".onplas-deco{display:flex;align-items:center;justify-content:center;gap:12px}",
    ".onplas-deco-line{display:block;height:1px;width:clamp(48px,9vw,92px)}",
    ".onplas-deco-line-l{background:linear-gradient(90deg,transparent,rgba(255,122,136,.85));clip-path:inset(0 0 0 100%);transition:clip-path .55s ease .22s}",
    ".onplas-deco-line-r{background:linear-gradient(270deg,transparent,rgba(255,122,136,.85));clip-path:inset(0 100% 0 0);transition:clip-path .55s ease .22s}",
    ".onplas-deco-diamond{display:block;height:6px;width:6px;transform:rotate(45deg) scale(0);",
      "background:#ff4d62;box-shadow:0 0 14px rgba(255,77,98,.95);transition:transform .4s cubic-bezier(.34,1.56,.64,1) .2s}",
    ".onplas-show .onplas-deco-line,.onplas-map.onplas-active .onplas-deco-line{clip-path:inset(0 0 0 0)}",
    ".onplas-show .onplas-deco-diamond,.onplas-map.onplas-active .onplas-deco-diamond{transform:rotate(45deg) scale(1)}",
    ".onplas-leave .onplas-deco{opacity:0;transition:opacity .3s ease}",

    /* переход между картами */
    ".onplas-map{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;",
      "overflow:hidden;opacity:0;transition:opacity .3s ease;",
      "background:radial-gradient(ellipse 70% 60% at 50% 50%,rgba(22,9,28,.95) 0%,rgba(9,5,14,.98) 75%,rgba(4,2,7,.99) 100%)}",
    ".onplas-map.onplas-active{opacity:1;pointer-events:auto}",
    ".onplas-map-tint{position:absolute;inset:0}",
    ".onplas-tint-w{background:linear-gradient(135deg,rgba(255,59,84,.16) 0%,rgba(38,70,94,.24) 50%,rgba(255,59,84,.16) 100%)}",
    ".onplas-tint-n{background:linear-gradient(315deg,rgba(38,70,94,.24) 0%,rgba(255,59,84,.16) 50%,rgba(38,70,94,.24) 100%)}",
    ".onplas-map-grid{position:absolute;inset:-80px;opacity:.5;",
      "background-image:linear-gradient(rgba(255,122,136,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(255,122,136,.07) 1px,transparent 1px);",
      "background-size:64px 64px;-webkit-mask-image:radial-gradient(circle,#000 0%,transparent 72%);mask-image:radial-gradient(circle,#000 0%,transparent 72%)}",
    ".onplas-grid-w{animation:onplas-grid-w 1.4s linear infinite}",
    ".onplas-grid-n{animation:onplas-grid-n 1.4s linear infinite}",
    ".onplas-map-sweep{position:absolute;top:0;bottom:0;width:220px;",
      "background:linear-gradient(90deg,transparent,rgba(255,120,135,.22) 40%,rgba(255,232,224,.6) 50%,rgba(255,120,135,.22) 60%,transparent)}",
    ".onplas-map-sweep.onplas-sweep-w{left:120%;transition:left .9s cubic-bezier(.6,0,.3,1)}.onplas-map-sweep.onplas-sweep-w.onplas-go{left:-30%}",
    ".onplas-map-sweep.onplas-sweep-n{left:-30%;transition:left .9s cubic-bezier(.6,0,.3,1)}.onplas-map-sweep.onplas-sweep-n.onplas-go{left:120%}",
    ".onplas-map-compass{position:relative;width:108px;height:108px;margin-bottom:20px;transform:scale(.8);",
      "transition:transform .6s cubic-bezier(.34,1.56,.64,1) .05s}",
    ".onplas-map.onplas-active .onplas-map-compass{transform:scale(1)}",
    ".onplas-map-compass-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}",
    ".onplas-map-compass-glow{position:absolute;inset:-30%;border-radius:50%;",
      "background:radial-gradient(circle,rgba(255,59,84,.42) 0%,transparent 66%);animation:onplas-pulse 1.2s ease-in-out infinite}",
    ".onplas-needle{transition:transform .8s cubic-bezier(.34,1.4,.5,1) .12s}",
    ".onplas-needle-w{transform:rotate(0deg)}.onplas-map.onplas-active .onplas-needle-w{transform:rotate(-90deg)}",
    ".onplas-needle-n{transform:rotate(-90deg)}.onplas-map.onplas-active .onplas-needle-n{transform:rotate(0deg)}",
    ".onplas-map-col{position:relative;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;",
      "opacity:0;transform:translateY(14px);filter:blur(6px);transition:opacity .45s ease .12s,transform .6s cubic-bezier(.22,1,.36,1) .12s,filter .45s ease .12s}",
    ".onplas-map.onplas-active .onplas-map-col{opacity:1;transform:none;filter:blur(0)}",
    ".onplas-map-kicker{font-family:" + HEADING_FONT + ";font-size:10px;letter-spacing:.5em;padding-left:.5em;color:rgba(255,142,142,.75);text-transform:uppercase}",
    ".onplas-map-title{font-family:" + DISPLAY_FONT + ";font-size:clamp(1.15rem,4.6vw,1.75rem);letter-spacing:.2em;padding-left:.2em;",
      "color:#f7efe4;text-transform:uppercase;text-shadow:0 0 24px rgba(255,59,84,.6)}",

    "@keyframes onplas-pulse{0%,100%{transform:scale(.94);opacity:.6}50%{transform:scale(1.1);opacity:1}}",
    "@keyframes onplas-spin{to{transform:rotate(360deg)}}",
    "@keyframes onplas-grid-w{to{transform:translate3d(64px,0,0)}}",
    "@keyframes onplas-grid-n{to{transform:translate3d(0,64px,0)}}",
    "@media (prefers-reduced-motion:reduce){.onplas-ring-a,.onplas-map-grid,.onplas-map-compass-glow{animation:none!important}}",
  ]).join("\n");
  document.head.appendChild(style);

  /* ================= запуск перехода ================= */
  // Всё движение считается от времени, прошедшего с клика: каждый кадр
  // рисуется заново, поэтому к моменту смены раздела (575 мс) экран закрыт
  // даже при подтормаживании.
  var timers = [];
  var mapTimers = [];
  var raf = 0;
  var currentOrder = 0;
  var lastPoint = null;

  document.addEventListener("pointerdown", function (event) {
    lastPoint = { x: event.clientX, y: event.clientY, t: performance.now() };
  }, true);

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeInOut(v) { v = clamp01(v); return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2; }
  function easeOut(v) { v = clamp01(v); return 1 - Math.pow(1 - v, 3); }
  function easeIn(v) { v = clamp01(v); return v * v * v; }

  // Без анимации движения (настройка системы): просто короткое затемнение.
  var stillVeil = h("div", "onplas-t onplas-still-veil");
  shutter.appendChild(stillVeil);

  function stopShutter() {
    cancelAnimationFrame(raf);
    raf = 0;
    VARIANT.stop();
    stillVeil.style.opacity = "0";
    shutter.classList.remove("onplas-active", "onplas-done");
  }

  function runShutter(meta) {
    clearTimers();
    stopShutter();

    var forward = meta.order >= currentOrder;
    currentOrder = meta.order;
    var fresh = lastPoint && performance.now() - lastPoint.t < 900;
    var run = {
      dir: forward ? 1 : -1,
      w: window.innerWidth,
      h: window.innerHeight,
      x: fresh ? lastPoint.x : window.innerWidth / 2,
      y: fresh ? lastPoint.y : window.innerHeight / 2,
      cover: VARIANT.COVER_MS,
      reveal0: VARIANT.COVER_MS + VARIANT.HOLD_MS,
      total: VARIANT.COVER_MS + VARIANT.HOLD_MS + VARIANT.REVEAL_MS,
    };

    shutter.classList.add("onplas-active");
    var still = reduceMotion;
    if (!still) VARIANT.start(run);

    var t0 = performance.now();
    function frame(now) {
      var t = Math.max(0, now - t0);
      if (still) {
        stillVeil.style.opacity = String(t < run.reveal0 ? clamp01(t / run.cover) : 1 - clamp01((t - run.reveal0) / VARIANT.REVEAL_MS));
      } else {
        VARIANT.draw(t, run);
      }
      if (t < run.total) raf = requestAnimationFrame(frame);
    }
    frame(t0);
    raf = requestAnimationFrame(frame);

    later(function () {
      window.dispatchEvent(new Event("onplas:section-transition-midpoint"));
    }, run.cover);
    later(function () {
      window.dispatchEvent(new Event("onplas:section-transition-reveal"));
    }, run.reveal0);
    later(function () {
      shutter.classList.add("onplas-done");
      window.dispatchEvent(new Event("onplas:section-transition-complete"));
    }, run.total);
    later(stopShutter, run.total + 120);
  }

  function runMap(targetMap, direction) {
    mapTimers.forEach(clearTimeout);
    mapTimers = [];
    if (mapOverlay) mapOverlay.remove();
    var overlay = buildMapOverlay(targetMap, direction);
    mapOverlay = overlay;
    document.getElementById("onplas-transition-root").appendChild(overlay);
    requestAnimationFrame(function () {
      overlay.classList.add("onplas-active");
      var sweep = overlay.querySelector(".onplas-map-sweep");
      requestAnimationFrame(function () { sweep.classList.add("onplas-go"); });
    });
    mapTimers.push(setTimeout(function () {
      overlay.classList.remove("onplas-active");
      mapTimers.push(setTimeout(function () {
        overlay.remove();
        if (mapOverlay === overlay) mapOverlay = null;
      }, 350));
    }, MAP_MS));
  }

  window.addEventListener("onplas:section-transition", function (ev) {
    var key = ev.detail && ev.detail.key;
    if (key && SECTION_META[key]) runShutter(SECTION_META[key]);
  });
  window.addEventListener("onplas:map-transition", function (ev) {
    var d = ev.detail || {};
    if ((d.targetMap === "north" || d.targetMap === "west") && (d.direction === "to-west" || d.direction === "to-north")) {
      runMap(d.targetMap, d.direction);
    }
  });

  function mount() {
    var host = document.getElementById("onplas-transition-root");
    if (!host) {
      host = h("div"); host.id = "onplas-transition-root";
      document.body.appendChild(host);
    }
    host.appendChild(shutter);
    window.dispatchEvent(new Event("onplas:transition-bridge-ready"));
  }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
})();

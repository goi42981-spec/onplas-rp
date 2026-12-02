/* Onplas — регулятор плавности. Подключается первым, до остальных скриптов.

   Сайт сам подбирает «вес» эффектов под устройство и следит за частотой кадров:
     уровень 0 — всё как задумано (быстрые компьютеры);
     уровень 1 — те же эффекты, но экономнее (телефоны, ноутбуки, 4 ядра и меньше);
     уровень 2 — щадящий режим: эффекты остаются, но проще и реже (старые ПК и слабые телефоны).
   Ничего не выключается совсем: меняются только разрешение холстов, сила размытий
   и число одновременно двигающихся мелочей.

   Если кадры проседают, уровень поднимается на ходу и запоминается на неделю.
   Проверить вручную: добавить к адресу ?quality=0, ?quality=1 или ?quality=2
   (?quality=auto возвращает автоматический подбор). */
(function () {
  "use strict";
  var root = document.documentElement;
  var KEY = "onplas-perf";
  var WEEK = 7 * 24 * 3600 * 1000;

  function mq(q) { try { return window.matchMedia(q).matches; } catch (e) { return false; } }
  function load() { try { return JSON.parse(window.localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
  function save(v) { try { if (v) window.localStorage.setItem(KEY, JSON.stringify(v)); else window.localStorage.removeItem(KEY); } catch (e) { /* приватный режим */ } }

  var coarse = mq("(pointer: coarse)");
  var small = mq("(max-width: 47.99rem)");
  var cores = navigator.hardwareConcurrency || 4;
  var memory = navigator.deviceMemory || 4;

  /* --- стартовый уровень: по железу, по прошлому замеру или по адресной строке --- */
  var level = 0;
  if (cores <= 4 || memory <= 4 || coarse || small) level = 1;
  if (cores <= 2 || memory <= 2) level = 2;

  var saved = load();
  var forced = false;
  var param = null;
  try { param = new URLSearchParams(window.location.search).get("quality"); } catch (e) { /* старый браузер */ }
  if (param === "auto") { save(null); saved = null; }
  else if (param === "0" || param === "1" || param === "2") { saved = { level: +param, forced: true, t: Date.now() }; save(saved); }
  if (saved && typeof saved.level === "number") {
    if (saved.forced) { level = saved.level; forced = true; }
    else if (Date.now() - saved.t < WEEK) level = Math.max(level, saved.level);
  }
  level = Math.max(0, Math.min(2, level));

  var listeners = [];
  var DPR_CAP = [2, 1.5, 1];          // холсты эффектов
  var GL_DPR = [[1, 1.8], [1, 1.3], 0.8]; // заставка с луной (WebGL)

  var api = {
    level: level,
    coarse: coarse,
    small: small,
    dprCap: DPR_CAP[level],
    glDpr: GL_DPR[level],
    /* Плотность пикселей для холста: не выше своей границы и границы уровня. */
    dpr: function (max) { return Math.min(max || 2, api.dprCap, window.devicePixelRatio || 1); },
    on: function (fn) { listeners.push(fn); },
    set: function (next, remember) {
      next = Math.max(0, Math.min(2, next | 0));
      if (next === api.level) return;
      api.level = next;
      api.dprCap = DPR_CAP[next];
      api.glDpr = GL_DPR[next];
      apply();
      if (remember) save({ level: next, t: Date.now() });
      for (var i = 0; i < listeners.length; i++) { try { listeners[i](next); } catch (e) { /* чужая ошибка не мешает остальным */ } }
      try {
        window.dispatchEvent(new CustomEvent("onplas:quality", { detail: { level: next } }));
        // холсты пересчитывают свою плотность по событию resize
        window.dispatchEvent(new Event("resize"));
      } catch (e) { /* старый браузер */ }
    },
  };
  function apply() {
    root.classList.remove("ox-q0", "ox-q1", "ox-q2");
    root.classList.add("ox-q" + api.level);
    root.classList.toggle("ox-lite", api.level >= 1);
  }
  apply();
  window.OnplasPerf = api;

  /* --- свечение заголовков: размытая копия текста вместо фильтра, который
         браузеру приходилось пересчитывать на каждом кадре --- */
  var glowQueued = false;
  function tagTitles() {
    glowQueued = false;
    var list = document.querySelectorAll('main section h1[class~="font-display"]');
    for (var i = 0; i < list.length; i++) {
      var text = (list[i].textContent || "").trim();
      if (text && list[i].getAttribute("data-ox-glow") !== text) list[i].setAttribute("data-ox-glow", text);
    }
  }
  function queueTitles() {
    if (glowQueued) return;
    glowQueued = true;
    window.requestAnimationFrame(tagTitles);
  }
  function watchTitles() {
    var app = document.getElementById("root");
    if (!app || typeof MutationObserver !== "function") return;
    new MutationObserver(queueTitles).observe(app, { childList: true, subtree: true });
    queueTitles();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchTitles);
  else watchTitles();

  /* --- слежение за частотой кадров --- */
  if (forced || typeof window.requestAnimationFrame !== "function") return;

  var WINDOW_MS = 2000;
  var LIMITS = [42, 26];   // ниже 42 к/с — на уровень 1, ниже 26 к/с — на уровень 2
  var windowStart = 0, frames = 0, last = 0, bad = 0, quietUntil = 0, watching = false;

  function reset(now) { windowStart = now; frames = 0; }
  function quiet(ms) { quietUntil = Math.max(quietUntil, performance.now() + ms); bad = 0; }

  function tick(now) {
    if (api.level >= 2 || document.hidden) { watching = false; return; }
    window.requestAnimationFrame(tick);
    if (!windowStart || now - last > 400 || now < quietUntil) { reset(now); last = now; return; }
    last = now;
    frames += 1;
    var elapsed = now - windowStart;
    if (elapsed < WINDOW_MS) return;
    var fps = (frames * 1000) / elapsed;
    reset(now);
    if (fps < LIMITS[api.level]) {
      bad += 1;
      // два плохих окна подряд — это не случайный рывок, а нехватка мощности
      if (bad >= 2) { bad = 0; api.set(api.level + 1, true); quiet(3000); }
    } else bad = 0;
  }
  function watch() {
    if (watching || api.level >= 2 || document.hidden) return;
    watching = true;
    windowStart = 0;
    window.requestAnimationFrame(tick);
  }

  // Загрузка, смена раздела и возврат на вкладку — не показатель: в это время не меряем.
  quiet(2500);
  window.addEventListener("onplas:section-transition", function () { quiet(2600); });
  window.addEventListener("resize", function () { quiet(1200); }, { passive: true });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { quiet(1500); watch(); } });
  watch();
})();

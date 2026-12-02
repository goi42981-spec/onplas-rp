/* Onplas — слой визуальных улучшений: частицы с глубиной, падающие звёзды,
   искры от курсора, свет на карточках и плавное появление текста.
   Ничего не меняет в логике приложения: работает отдельными слоями поверх #root. */
(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const smallScreen = window.matchMedia("(max-width: 47.99rem)").matches;
  // Регулятор плавности (perf.js): 0 — полный набор, 1 — экономнее, 2 — щадящий режим.
  const perf = window.OnplasPerf || null;
  const perfLevel = () => (perf ? perf.level : 0);

  const INTRO_SELECTOR = '#root [class~="z-[200]"]';
  const SPOT_SELECTOR =
    'main div[class*="from-[#120d16]"], main article[class*="from-[#120d16]"], main button[class~="rounded-md"][class~="group"]';
  const REVEAL_SELECTOR = 'main p[class~="font-body"]:not([data-ox-obs])';

  document.documentElement.classList.add("ox-on");

  const grain = document.createElement("div");
  grain.id = "ox-grain";
  grain.setAttribute("aria-hidden", "true");
  document.body.appendChild(grain);

  /* ================= Появление текста ================= */
  let holdReveals = false;
  let heldReveals = [];
  let holdTimer = 0;

  function markSeen(elements) {
    elements.forEach((element, index) => {
      element.style.setProperty("--ox-d", `${Math.min(index, 6) * 70}ms`);
      element.setAttribute("data-ox-seen", "");
    });
  }

  function flushReveals() {
    holdReveals = false;
    window.clearTimeout(holdTimer);
    const queued = heldReveals.filter((element) => element.isConnected);
    heldReveals = [];
    if (queued.length) markSeen(queued);
  }

  const revealObserver =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            const visible = [];
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              revealObserver.unobserve(entry.target);
              visible.push(entry.target);
            });
            if (!visible.length) return;
            if (holdReveals) heldReveals.push(...visible);
            else markSeen(visible);
          },
          { rootMargin: "0px 0px -6% 0px", threshold: 0.05 },
        )
      : null;

  function scanReveals() {
    document.querySelectorAll(REVEAL_SELECTOR).forEach((element) => {
      element.setAttribute("data-ox-obs", "");
      if (revealObserver && !reduceMotion) revealObserver.observe(element);
      else element.setAttribute("data-ox-seen", "");
    });
  }

  let scanQueued = false;
  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    window.requestAnimationFrame(() => {
      scanQueued = false;
      scanReveals();
    });
  }

  const appRoot = document.getElementById("root");
  if (appRoot) {
    new MutationObserver(queueScan).observe(appRoot, { childList: true, subtree: true });
  }
  scanReveals();

  // Пока экран закрыт переходом, текст ждёт — и проявляется вместе с раскрытием.
  window.addEventListener("onplas:section-transition", () => {
    holdReveals = true;
    window.clearTimeout(holdTimer);
    holdTimer = window.setTimeout(flushReveals, 2600);
  });
  window.addEventListener("onplas:section-transition-reveal", () => {
    window.clearTimeout(holdTimer);
    holdTimer = window.setTimeout(flushReveals, 220);
  });
  window.addEventListener("onplas:section-transition-complete", flushReveals);

  /* ================= Свет на карточках ================= */
  if (!coarsePointer) {
    let spotTarget = null;
    let spotX = 0;
    let spotY = 0;
    let spotQueued = false;

    document.addEventListener(
      "pointermove",
      (event) => {
        if (perfLevel() >= 2) return; // на слабых машинах карточки не перерисовываются вслед за курсором
        const target = event.target instanceof Element ? event.target.closest(SPOT_SELECTOR) : null;
        if (!target) return;
        spotTarget = target;
        spotX = event.clientX;
        spotY = event.clientY;
        if (spotQueued) return;
        spotQueued = true;
        window.requestAnimationFrame(() => {
          spotQueued = false;
          if (!spotTarget || !spotTarget.isConnected) return;
          const rect = spotTarget.getBoundingClientRect();
          spotTarget.style.setProperty("--ox-x", `${Math.round(spotX - rect.left)}px`);
          spotTarget.style.setProperty("--ox-y", `${Math.round(spotY - rect.top)}px`);
        });
      },
      { passive: true },
    );
  }

  if (reduceMotion) return;

  /* ================= Холст с частицами ================= */
  const canvas = document.createElement("canvas");
  canvas.id = "ox-fx";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const TAU = Math.PI * 2;
  const rand = (min, max) => min + Math.random() * (max - min);

  function makeSprite(red, green, blue) {
    const size = 64;
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = size;
    const spriteCtx = sprite.getContext("2d");
    const gradient = spriteCtx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, `rgba(${red},${green},${blue},1)`);
    gradient.addColorStop(0.22, `rgba(${red},${green},${blue},0.6)`);
    gradient.addColorStop(0.55, `rgba(${red},${green},${blue},0.16)`);
    gradient.addColorStop(1, `rgba(${red},${green},${blue},0)`);
    spriteCtx.fillStyle = gradient;
    spriteCtx.fillRect(0, 0, size, size);
    return sprite;
  }

  const crimsonSprite = makeSprite(255, 72, 92);
  const emberSprite = makeSprite(255, 150, 120);
  const paleSprite = makeSprite(255, 236, 224);

  let width = 0;
  let height = 0;
  let dpr = 1;

  function resize() {
    // Частицы мягкие, поэтому на экономных уровнях холст можно держать в меньшем разрешении:
    // на вид то же самое, а пикселей на кадр в 2–4 раза меньше.
    const cap = [smallScreen ? 1.25 : 1.5, 1, 0.75][perfLevel()];
    dpr = Math.min(window.devicePixelRatio || 1, cap);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener("resize", resize, { passive: true });
  if (perf) perf.on(resize);

  /* --- парящие пылинки с глубиной --- */
  const moteCount = smallScreen ? 16 : Math.round(Math.min(46, Math.max(24, (width * height) / 34000)));
  const motes = Array.from({ length: moteCount }, () => {
    const depth = Math.random();
    const near = depth > 0.82;
    return {
      x: Math.random(),
      y: Math.random(),
      depth,
      size: near ? rand(18, 40) : rand(3, 9) * (0.6 + depth),
      alpha: near ? rand(0.05, 0.11) : rand(0.18, 0.5),
      rise: rand(5, 16) * (0.4 + depth),
      sway: rand(8, 26),
      phase: rand(0, TAU),
      speed: rand(0.2, 0.7),
      sprite: Math.random() > 0.72 ? paleSprite : Math.random() > 0.5 ? emberSprite : crimsonSprite,
      pushX: 0,
      pushY: 0,
    };
  });

  /* --- звёзды заставки --- */
  const introStars = Array.from({ length: smallScreen ? 70 : 150 }, () => ({
    x: Math.random(),
    y: Math.random(),
    radius: rand(0.4, 1.5),
    phase: rand(0, TAU),
    speed: rand(0.6, 2.2),
    drift: rand(4, 18),
  }));

  const meteors = [];
  const sparks = [];
  const ripples = [];

  const pointer = { x: -9999, y: -9999, nx: 0.5, ny: 0.5, active: false };
  let lastMoveX = 0;
  let lastMoveY = 0;
  let lastMoveTime = 0;
  let lastPointerAt = 0;

  function addSpark(x, y, velocityX, velocityY, life, size) {
    if (sparks.length > 90) return;
    sparks.push({ x, y, vx: velocityX, vy: velocityY, life: 0, max: life, size });
  }

  window.addEventListener(
    "pointermove",
    (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.nx = event.clientX / Math.max(1, width);
      pointer.ny = event.clientY / Math.max(1, height);
      pointer.active = true;
      lastPointerAt = performance.now();
      if (coarsePointer) return;

      const now = performance.now();
      const elapsed = Math.max(1, now - lastMoveTime);
      const deltaX = event.clientX - lastMoveX;
      const deltaY = event.clientY - lastMoveY;
      const velocity = Math.hypot(deltaX, deltaY) / elapsed;
      if (velocity > 0.55 && Math.random() < 0.4) {
        addSpark(
          event.clientX + rand(-4, 4),
          event.clientY + rand(-4, 4),
          deltaX * 0.6 + rand(-14, 14),
          deltaY * 0.6 + rand(-26, 4),
          rand(0.5, 1),
          rand(5, 10),
        );
      }
      lastMoveX = event.clientX;
      lastMoveY = event.clientY;
      lastMoveTime = now;
    },
    { passive: true },
  );

  window.addEventListener(
    "pointerdown",
    (event) => {
      ripples.push({ x: event.clientX, y: event.clientY, life: 0, max: 0.6 });
      const count = coarsePointer ? 8 : 14;
      for (let index = 0; index < count; index += 1) {
        const angle = (index / count) * TAU + rand(-0.25, 0.25);
        const force = rand(50, 150);
        addSpark(
          event.clientX,
          event.clientY,
          Math.cos(angle) * force,
          Math.sin(angle) * force - 20,
          rand(0.55, 1.1),
          rand(5, 11),
        );
      }
    },
    { passive: true },
  );

  document.addEventListener("pointerleave", () => {
    pointer.active = false;
  });

  function spawnMeteor(intro) {
    const fromLeft = Math.random() > 0.5;
    const angle = rand(0.32, 0.6);
    const speed = rand(620, 980);
    meteors.push({
      x: fromLeft ? rand(-0.05, 0.55) * width : rand(0.45, 1.05) * width,
      y: rand(-0.05, intro ? 0.5 : 0.36) * height,
      vx: Math.cos(angle) * speed * (fromLeft ? 1 : -1),
      vy: Math.sin(angle) * speed,
      life: 0,
      max: rand(0.7, 1.15),
      tail: rand(120, 240),
    });
  }

  let introAmount = 0;
  let introPresent = false;
  let nextMeteorAt = performance.now() + rand(2500, 5000);

  function checkIntro() {
    const present = Boolean(document.querySelector(INTRO_SELECTOR));
    if (present === introPresent) return;
    introPresent = present;
    if (present) canvas.style.zIndex = "201";
  }
  checkIntro();
  window.setInterval(checkIntro, 350);

  function drawIntro(time, amount) {
    const centerX = width / 2;
    const centerY = height / 2;
    const base = Math.min(width, height);
    const clearRadius = base * 0.36;

    const pulse = 0.5 + 0.5 * Math.sin(time * 0.9);
    const aura = ctx.createRadialGradient(centerX, centerY, base * 0.24, centerX, centerY, base * 0.7);
    aura.addColorStop(0, "rgba(255,60,76,0)");
    aura.addColorStop(0.22, `rgba(255,66,82,${(0.1 + pulse * 0.07) * amount})`);
    aura.addColorStop(0.5, `rgba(170,20,44,${(0.05 + pulse * 0.03) * amount})`);
    aura.addColorStop(1, "rgba(120,10,30,0)");
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, width, height);

    const shiftX = (pointer.nx - 0.5) * -22;
    const shiftY = (pointer.ny - 0.5) * -22;
    ctx.fillStyle = "#f6efe0";
    for (let index = 0; index < introStars.length; index += 1) {
      const star = introStars[index];
      const x = star.x * width + shiftX * (star.drift / 18);
      const y = star.y * height + shiftY * (star.drift / 18);
      if (Math.hypot(x - centerX, y - centerY) < clearRadius) continue;
      const twinkle = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(time * star.speed + star.phase));
      ctx.globalAlpha = twinkle * 0.85 * amount;
      ctx.beginPath();
      ctx.arc(x, y, star.radius, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  let previous = performance.now();
  let frame = 0;

  function tick(now) {
    frame = window.requestAnimationFrame(tick);
    // Пока по экрану только медленно плывут пылинки, хватает 30 кадров в секунду —
    // глаз разницы не видит. Искры, звёзды, заставка и движение курсора рисуются
    // на полной частоте (но не чаще ~60 к/с даже на экранах 120–144 Гц).
    const lively =
      introPresent || introAmount > 0.01 || meteors.length > 0 || sparks.length > 0 || ripples.length > 0 ||
      now - lastPointerAt < 900;
    const interval = lively && perfLevel() < 2 ? 15 : 31;
    if (now - previous < interval - 3) return;
    const delta = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    const time = now / 1000;

    ctx.clearRect(0, 0, width, height);

    introAmount += ((introPresent ? 1 : 0) - introAmount) * Math.min(1, delta * 2.4);
    if (!introPresent && introAmount < 0.01 && canvas.style.zIndex) {
      introAmount = 0;
      canvas.style.zIndex = "";
    }
    if (introAmount > 0.01) drawIntro(time, introAmount);

    /* пылинки */
    const parallaxX = (pointer.nx - 0.5) * -26;
    const parallaxY = (pointer.ny - 0.5) * -18;
    for (let index = 0; index < motes.length; index += 1) {
      const mote = motes[index];
      mote.y -= (mote.rise * delta) / height;
      if (mote.y < -0.08) {
        mote.y = 1.08;
        mote.x = Math.random();
      }
      const x = mote.x * width + Math.sin(time * mote.speed + mote.phase) * mote.sway + parallaxX * mote.depth + mote.pushX;
      const y = mote.y * height + parallaxY * mote.depth + mote.pushY;

      if (pointer.active && !coarsePointer) {
        const awayX = x - pointer.x;
        const awayY = y - pointer.y;
        const distance = Math.hypot(awayX, awayY);
        if (distance < 150 && distance > 0.01) {
          const force = (1 - distance / 150) * 46 * delta;
          mote.pushX += (awayX / distance) * force * 6;
          mote.pushY += (awayY / distance) * force * 6;
        }
      }
      mote.pushX *= 1 - Math.min(1, delta * 1.6);
      mote.pushY *= 1 - Math.min(1, delta * 1.6);

      const twinkle = 0.65 + 0.35 * Math.sin(time * (0.8 + mote.speed) + mote.phase * 2);
      ctx.globalAlpha = mote.alpha * twinkle;
      ctx.drawImage(mote.sprite, x - mote.size / 2, y - mote.size / 2, mote.size, mote.size);
    }

    /* падающие звёзды */
    if (now > nextMeteorAt) {
      spawnMeteor(introPresent);
      nextMeteorAt = now + (introPresent ? rand(2600, 5200) : rand(6500, 14000));
    }
    ctx.lineCap = "round";
    for (let index = meteors.length - 1; index >= 0; index -= 1) {
      const meteor = meteors[index];
      meteor.life += delta;
      if (meteor.life >= meteor.max) {
        meteors.splice(index, 1);
        continue;
      }
      meteor.x += meteor.vx * delta;
      meteor.y += meteor.vy * delta;
      const progress = meteor.life / meteor.max;
      const fade = Math.sin(Math.PI * Math.min(1, progress * 1.15));
      const speed = Math.hypot(meteor.vx, meteor.vy);
      const tailX = meteor.x - (meteor.vx / speed) * meteor.tail;
      const tailY = meteor.y - (meteor.vy / speed) * meteor.tail;
      const trail = ctx.createLinearGradient(meteor.x, meteor.y, tailX, tailY);
      trail.addColorStop(0, `rgba(255,244,236,${0.95 * fade})`);
      trail.addColorStop(0.25, `rgba(255,140,140,${0.5 * fade})`);
      trail.addColorStop(1, "rgba(255,70,90,0)");
      ctx.globalAlpha = 1;
      ctx.strokeStyle = trail;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(meteor.x, meteor.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
      ctx.globalAlpha = fade;
      ctx.drawImage(paleSprite, meteor.x - 9, meteor.y - 9, 18, 18);
    }

    /* искры */
    for (let index = sparks.length - 1; index >= 0; index -= 1) {
      const spark = sparks[index];
      spark.life += delta;
      if (spark.life >= spark.max) {
        sparks.splice(index, 1);
        continue;
      }
      spark.vx *= 1 - Math.min(1, delta * 2.6);
      spark.vy = spark.vy * (1 - Math.min(1, delta * 2.2)) - 34 * delta;
      spark.x += spark.vx * delta;
      spark.y += spark.vy * delta;
      const remaining = 1 - spark.life / spark.max;
      const size = spark.size * (0.5 + remaining * 0.7);
      ctx.globalAlpha = remaining * remaining * 0.95;
      ctx.drawImage(remaining > 0.6 ? paleSprite : emberSprite, spark.x - size / 2, spark.y - size / 2, size, size);
    }

    /* кольцо от клика */
    for (let index = ripples.length - 1; index >= 0; index -= 1) {
      const ripple = ripples[index];
      ripple.life += delta;
      if (ripple.life >= ripple.max) {
        ripples.splice(index, 1);
        continue;
      }
      const progress = ripple.life / ripple.max;
      const eased = 1 - Math.pow(1 - progress, 3);
      ctx.globalAlpha = (1 - progress) * 0.7;
      ctx.strokeStyle = "#ff7a88";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, 8 + eased * 46, 0, TAU);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
  }

  function start() {
    if (frame) return;
    previous = performance.now();
    frame = window.requestAnimationFrame(tick);
  }
  function stop() {
    window.cancelAnimationFrame(frame);
    frame = 0;
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });
  start();
})();

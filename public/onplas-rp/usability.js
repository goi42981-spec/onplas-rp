/* Onplas — удобство и скорость. Ничего не меняет в самом сайте:
   1) кнопка «Наверх» появляется, когда страница прокручена вниз;
   2) на компьютере картинка локации начинает загружаться, как только на неё
      навели курсор, — и открывается быстрее.
   Чтобы отключить всё это, достаточно удалить подключение файла в index.html. */
(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const INTRO_SELECTOR = '#root [class~="z-[200]"]';

  /* ================= Кнопка «Наверх» ================= */
  const topButton = document.createElement("button");
  topButton.id = "ox-top";
  topButton.type = "button";
  topButton.setAttribute("aria-label", "Наверх");
  topButton.title = "Наверх";
  topButton.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 14l6-6 6 6"/></svg>';
  document.body.appendChild(topButton);

  let inTransition = false;
  let updateQueued = false;

  function update() {
    updateQueued = false;
    const scrolled = window.scrollY > window.innerHeight * 1.2;
    const introOpen = Boolean(document.querySelector(INTRO_SELECTOR));
    topButton.classList.toggle("ox-top-on", scrolled && !introOpen && !inTransition);
  }
  function queueUpdate() {
    if (updateQueued) return;
    updateQueued = true;
    window.requestAnimationFrame(update);
  }

  window.addEventListener("scroll", queueUpdate, { passive: true });
  window.addEventListener("resize", queueUpdate);
  window.addEventListener("onplas:section-transition", () => {
    inTransition = true;
    update();
  });
  window.addEventListener("onplas:section-transition-complete", () => {
    inTransition = false;
    queueUpdate();
  });
  // Страховка на случай, если событие окончания перехода не придёт
  window.addEventListener("onplas:section-transition-reveal", () => {
    window.setTimeout(() => {
      inTransition = false;
      queueUpdate();
    }, 1200);
  });

  topButton.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  });
  update();

  /* ================= Картинка локации начинает грузиться заранее ================= */
  // Когда курсор мыши наводится на метку/карточку локации (или до неё дошли
  // клавишей Tab), её картинка начинает загружаться сразу, ещё до клика. Лишнего не скачивается:
  // грузится только то, на что человек уже навёлся.
  const IMG = "/onplas-rp/images/";
  const locationImages = {
    "Мэрия": "location-mayor.webp",
    "Полицейский участок": "location-police.webp",
    "Бар «Смена»": "location-bar-shmena.webp",
    "Склад": "location-warehouse.webp",
    "Круглосуточная закусочная": "location-diner.webp",
    "Жилой район": "location-residential-street.webp",
    "Городской парк": "location-park.webp",
    "Клиника": "location-clinic.webp",
    "Ведьмина лавка": "location-witch-shop-updated.webp",
    "Лес": "location-forest.webp",
    "Водопад": "location-waterfall.webp",
    "Мотель": "location-motel.webp",
    "Дома в лесу": "location-forest-houses.webp",
    "Радиоузел": "location-radio-uzel.webp",
    "Заброшенный санаторий": "location-sanatoriy.webp",
    "Казино": "location-west-casino.webp",
    "Церковь": "location-west-church.webp",
    "Банкетный зал": "location-west-banquet.webp",
    "Кинотеатр": "location-west-cinema.webp",
    "Библиотека": "location-west-library.webp",
    "Клуб для взрослых": "location-west-club.webp",
    "ЗАПАД": "map-west.webp?v=3",
    "Запад": "map-west.webp?v=3",
  };
  const warmed = new Set();

  function warmFor(target) {
    const button = target instanceof Element ? target.closest("main button") : null;
    if (!button) return;
    if (!document.querySelector('img[src*="onpas-map"], img[src*="map-west"]')) return;
    const lines = (button.innerText || "").split("\n");
    for (const raw of lines) {
      const file = locationImages[raw.trim()];
      if (!file) continue;
      if (!warmed.has(file)) {
        warmed.add(file);
        const img = new Image();
        img.decoding = "async";
        img.src = IMG + file;
      }
      return;
    }
  }

  // Только мышь: на телефоне палец касается карточек и при обычной прокрутке,
  // а лишние мегабайты мобильного трафика нам не нужны.
  document.addEventListener(
    "pointerover",
    (event) => {
      if (event.pointerType === "mouse") warmFor(event.target);
    },
    { passive: true },
  );
  document.addEventListener("focusin", (event) => warmFor(event.target));
})();

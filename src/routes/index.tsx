import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

const TITLE = "Onplas — Мир Оборотней, Людей и Вампиров";
const DESCRIPTION =
  "Ролевой проект о мире, где люди, оборотни и вампиры делят одну луну и одну ночь. Правила, лор и локации.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: "/onplas-rp/assets/index-D8mjEMMU.css" },
      { rel: "stylesheet", href: "/onplas-rp/mobile.css" },
      { rel: "stylesheet", href: "/onplas-rp/enhance.css" },
      { rel: "stylesheet", href: "/onplas-rp/usability.css" },
      { rel: "stylesheet", href: "/onplas-rp/icons.css" },
    ],
  }),
  component: Index,
});

const scriptPromises = new Map<string, Promise<void>>();

function loadScript(src: string, type?: "module") {
  const cached = scriptPromises.get(src);
  if (cached) return cached;

  const promise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[data-onplas-src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.setAttribute("data-onplas-src", src);
    if (type) script.type = type;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromises.delete(src);
      reject(new Error(`Failed to load ${src}`));
    };
    document.body.appendChild(script);
  });
  scriptPromises.set(src, promise);
  return promise;
}

// The site itself is a prebuilt bundle kept in /public/onplas-rp. Helper scripts
// patch its content and provide transitions, visual effects and accessibility.
function Index() {
  useEffect(() => {
    void (async () => {
      await loadScript("/onplas-rp/rule-text-override.js?v=8");
      await loadScript("/onplas-rp/transitions.js?v=17");
      await loadScript("/onplas-rp/transition-bridge.js?v=6");
      await loadScript("/onplas-rp/assets/index-D0-XXavR.js", "module");
      await Promise.all([
        loadScript("/onplas-rp/enhance.js?v=6"),
        loadScript("/onplas-rp/usability.js?v=6"),
        loadScript("/onplas-rp/icons.js?v=6"),
      ]);
    })().catch((error: unknown) => {
      console.error("Failed to initialize the Onplas site", error);
    });
  }, []);

  return (
    <>
      <div id="root" />
      <div id="onplas-transition-root" />
    </>
  );
}

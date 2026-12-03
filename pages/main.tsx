// Static entry for GitHub Pages: same site as src/routes/index.tsx, without the server.
import "@/styles.css";

const BASE = import.meta.env.BASE_URL;
const scriptPromises = new Map<string, Promise<void>>();

function loadScript(src: string, type?: "module") {
  const url = BASE + src;
  const cached = scriptPromises.get(url);
  if (cached) return cached;

  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = url;
    if (type) script.type = type;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromises.delete(url);
      reject(new Error(`Failed to load ${url}`));
    };
    document.body.appendChild(script);
  });
  scriptPromises.set(url, promise);
  return promise;
}

void (async () => {
  await loadScript("onplas-rp/rule-text-override.js?v=19");
  await loadScript("onplas-rp/transitions.js?v=21");
  await loadScript("onplas-rp/perf.js?v=19");
  await loadScript("onplas-rp/transition-bridge.js?v=6");
  await loadScript("onplas-rp/assets/index-D0-XXavR.js?v=21", "module");
  await loadScript("onplas-rp/pixel-map-world.js?v=19");
  await loadScript("onplas-rp/pixel-map-places.js?v=21");
  await loadScript("onplas-rp/pixel-map-street.js?v=21");
  await loadScript("onplas-rp/pixel-map.js?v=21");
  await Promise.all([
    loadScript("onplas-rp/enhance.js?v=19"),
    loadScript("onplas-rp/usability.js?v=21"),
    loadScript("onplas-rp/icons.js?v=6"),
  ]);
})().catch((error: unknown) => {
  console.error("Failed to initialize the Onplas site", error);
});

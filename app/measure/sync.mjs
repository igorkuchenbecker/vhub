// Mede o desvio de sincronia entre clientes reais (Chromium headless) numa sala de música
// com faixa local. Playwright instalado à parte (PLAYWRIGHT_MODULE). Uso, com `npm run dev`:
//   node measure/sync.mjs [url-base] [segundos]
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.argv[2] ?? "http://localhost:5173";
const seconds = Number(process.argv[3] ?? 40);
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const errors = [];

async function person(name, species, url) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(url);
  if (!url.includes("/r/")) {
    await p.click("#create-music");
    await p.waitForURL(/\/r\//);
  }
  await p.fill("#g-name", name);
  await p.click(`#g-species button[aria-label="${species}"]`);
  await p.click("#gate-form button[type=submit]");
  await p.waitForFunction(() => window.__vhub?.connected);
  return p;
}

const dj = await person("DJ", "polvo", base);
const link = dj.url();
const others = [await person("Ana", "gato", link), await person("Bia", "corvo", link)];
await dj.selectOption("#catalog", "click-60");
await dj.click("#add-track");
await dj.waitForFunction(() => window.__vhub.playlist.length === 1);
await dj.click("#dj-join");
const all = [dj, ...others];
await Promise.all(all.map((p) => p.waitForFunction(() => window.__vhub.room?.playback)));
const start = Date.now();
await dj.waitForTimeout(seconds * 1000);

const pct = (xs, q) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((q / 100) * s.length))];
};
const result = [];
for (const [i, p] of all.entries()) {
  const log = await p.evaluate(() => window.__drift.map((d) => ({ ...d })));
  const t0 = log.length ? log[0].t : 0;
  const steady = log.filter((d) => d.t - t0 > 5000).map((d) => Math.abs(d.drift));
  const total = log.map((d) => Math.abs(d.drift));
  result.push({
    cliente: ["DJ", "Ana", "Bia"][i],
    amostras: log.length,
    p50: Math.round(pct(steady, 50)),
    p95_regime: Math.round(pct(steady, 95)),
    p95_total: Math.round(pct(total, 95)),
    max: Math.round(Math.max(...total)),
    saltos: log.filter((d) => d.action === "seek").length,
  });
}
console.log(JSON.stringify({ segundos: Math.round((Date.now() - start) / 1000), result, errors }, null, 2));
await browser.close();

// 一括更新の試しのページ（scripts/bulk-preview.mjs で作った <P>/bulk-preview.html）を手元の Chromium で開き、行を全部開いて、エラーと使ったファイル（<P>/../used.json）と、出た組とカードの数を出す
import { chromium } from "@playwright/test";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";
const P = process.argv[2];
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const p = await b.newPage({ viewport: { width: 390, height: 720 } });
const errs = [], used = new Set();
p.on("pageerror", (e) => errs.push(String(e)));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
const T = { ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".css": "text/css", ".svg": "image/svg+xml" };
await p.route("https://prev.test/**", (r) => {
  const path = decodeURIComponent(new URL(r.request().url()).pathname.slice(1)) || "index.html";
  used.add(path);
  if (path === "index.html") return r.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><body>${readFileSync(join(P, "bulk-preview.html"), "utf8")}` });
  const f = join(P, path);
  return existsSync(f) ? r.fulfill({ path: f, contentType: T[extname(f)] }) : r.fulfill({ status: 404 });
});
await p.goto("https://prev.test/");
await p.waitForSelector("#bulk .vals", { timeout: 20000 });
await p.waitForTimeout(300);
for (const el of await p.$$("#bulk [data-bopen]")) { await el.click(); await p.waitForTimeout(300); }
await p.screenshot({ path: P + "/../prev.png", fullPage: true });
const kinds = await p.evaluate(() => ({ groups: [...document.querySelectorAll("#bulk .bu-grp > h2")].map((h) => h.textContent.trim()), pair: document.querySelectorAll("#bulk .pair").length, pick: document.querySelectorAll("#bulk .pickc").length, card: document.querySelectorAll("#bulk .bu-card").length, plain: [...document.querySelectorAll("#bulk .plain")].map((x) => x.textContent.trim()), asks: [...document.querySelectorAll("#bulk .bu-card")].map((c) => (c.querySelector(".pickc") ? "候補:" : "比べ:") + (c.querySelector(".bu-nm, .pair .side b")?.textContent || "").trim().slice(0, 12)) }));
console.log(JSON.stringify({ errs, n: used.size, kinds }));
writeFileSync(P + "/../used.json", JSON.stringify([...used]));
await b.close();

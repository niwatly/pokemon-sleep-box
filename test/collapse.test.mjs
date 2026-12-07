// collapsing tile（src/lib/collapse.js と src/ds.css の「collapsing tile」）が、置く所の中身と画面から切り離された部品であることを確かめる。
//  1. 名前：部品の JS と CSS が、置く所の要素を名指ししない（id の選び方、querySelector の id が無い）
//  2. 素のページ：トークンと部品の土台の CSS と部品の JS だけで組んだページ（アプリの JS も CSS も読まない）で、送ると閉じ、表の途中で頭の行を押すと開き、
//     開き具合を onOffset と --ct-follow で知らせる。rAF の時刻が押したときより前のコマ（端末で、開く途中に貼り付きが外れた）でも開ききる
//  アプリが部品の置き場を足したら（src/ds-app.css）、このページにも入る
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const JS = read("src/lib/collapse.js").replace(/^export /gm, ""); // 素のページでは <script> にそのまま入れる
const DS = read("src/ds.css") + (existsSync(new URL("../src/ds-app.css", import.meta.url)) ? read("src/ds-app.css") : "");
const CSS = DS.slice(DS.indexOf("/* collapsing tile"), DS.indexOf("/* top app bar")); // 部品の土台の「collapsing tile」の節
const TOKENS = read("src/tokens.css");

test("名前：部品の JS と CSS が、置く所の要素を名指ししない", () => {
  const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, ""); // 注釈は数えない
  const bad = /#[a-z]|getElementById|ccard/;
  assert.ok(CSS.length > 200, "src/ds.css に collapsing tile の節がある");
  for (const [name, t] of [["src/lib/collapse.js", code(JS)], ["src/ds.css の collapsing tile", code(CSS)]]) {
    const m = t.match(bad);
    assert.equal(m, null, `${name} に置く所の名前（${m?.[0]}）`);
  }
});

const ROWS = Array.from({ length: 60 }, (_, i) => `<div class="row">行 ${i + 1}</div>`).join("");
const PAGE = (raf) => `<!doctype html><html><head><meta charset="utf-8"><style>${TOKENS}${DS}
  body { margin: 0; } #pane { height: 600px; overflow-y: auto; } .row { height: 40px; border-top: 1px solid var(--line); }
  .follow { position: sticky; top: var(--ct-follow, 56px); height: 20px; background: var(--tint); }</style></head><body>
  <div id="pane"><div id="box"></div></div>
  <script>${raf ? "const RAF = window.requestAnimationFrame; window.requestAnimationFrame = (f) => RAF((t) => f(t - 30));" : ""}
  ${JS}
  window.offs = [];
  const box = document.getElementById("box");
  box.innerHTML = collapsingTileHtml({ open: "条件", shut: "要約", body: '<div style="height:300px;background:var(--surface)">本体</div>' }) + '<div class="follow"></div>${ROWS}';
  window.ct = collapsingTile(document.getElementById("pane"), { snap: false, onOffset: (x) => window.offs.push(x) });
  ct.attach(box);
  box.addEventListener("click", (e) => { if (e.target.closest("[data-ct-toggle]")) ct.toggle(); });
  </script></body></html>`;

const state = (p) => p.evaluate(() => {
  const pane = document.getElementById("pane"), head = document.querySelector(".ct-head"), body = document.querySelector(".ct-body");
  const top = pane.getBoundingClientRect().top;
  return { s: Math.round(pane.scrollTop), shut: head.classList.contains("shut"), det: body.classList.contains("ct-det"), bodyTop: Math.round(body.getBoundingClientRect().top - top),
    headBottom: Math.round(head.getBoundingClientRect().bottom - top), follow: document.getElementById("box").style.getPropertyValue("--ct-follow"), last: window.offs.at(-1) };
});

for (const raf of [false, true]) {
  test(`素のページ：送ると閉じ、表の途中で押すと開いて開き具合を知らせる${raf ? "（rAF の時刻が押したときより 30ms 前）" : ""}`, async () => {
    const { chromium } = await import("@playwright/test");
    const cloud = "/opt/pw-browsers/chromium";
    const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
    try {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 700 }, reducedMotion: "no-preference" });
      const p = await ctx.newPage();
      const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
      await p.setContent(PAGE(raf));
      // 表の途中まで送る：本体は頭の行の下へくぐって閉じる
      await p.evaluate(() => { document.getElementById("pane").scrollTop = 1200; });
      await p.waitForFunction(() => document.querySelector(".ct-head").classList.contains("shut"));
      let st = await state(p);
      assert.equal(st.shut, true);
      assert.equal(st.last.fraction, 1, "閉じきった：fraction は 1");
      assert.equal(st.last.follow, null, "くっついている間は follow を知らせない");
      // 頭の行を押す：表の途中で開き、本体は頭の行のすぐ下に出る。列の頭は本体の下に貼り付く
      const n0 = await p.evaluate(() => window.offs.length);
      await p.click("[data-ct-toggle]");
      await p.waitForTimeout(800);
      st = await state(p);
      assert.equal(st.shut, false, "開いた");
      assert.equal(st.det, true, "本体は頭の行の下に貼り付いている");
      assert.equal(st.bodyTop, st.headBottom, `本体の上端（${st.bodyTop}）が頭の行の下端（${st.headBottom}）`);
      assert.equal(st.last.fraction, 0, "開ききった：fraction は 0");
      assert.equal(st.follow, `${(st.headBottom + 300 + 8).toFixed(1)}px`, "--ct-follow は本体の下端と隙間の下");
      assert.ok(st.s > 0 && st.s < 1200, "表の途中のまま（上端まで戻さない）");
      // 開いている途中のどのコマでも、貼り付きが外れていない（外れると本体が画面の外に出る）
      const fr = await p.evaluate((n) => window.offs.slice(n).map((x) => x.fraction), n0);
      assert.ok(fr.every((f, i) => i === 0 || f <= fr[i - 1] + 1e-9), `開く間 fraction は減るだけ（逆向きに動かない）：${fr.map((x) => x.toFixed(2)).join(",")}`);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}

// 表が短く、面を送れる量が本体の高さに足りないときも、頭の行を押せば閉じきる（部品が入れ物の最後に余白 .ct-room を置く）
test("素のページ：表が短くても、頭の行を押すと閉じきる", async () => {
  const { chromium } = await import("@playwright/test");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 700 }, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    await p.setContent(PAGE(false).replace("${ROWS}", "").replace(ROWS, '<div class="row">行 1</div><div class="row">行 2</div>'));
    assert.equal(await p.evaluate(() => !!document.querySelector("#box > .ct-room")), true, "余白の要素がある");
    await p.click("[data-ct-toggle]");
    await p.waitForFunction(() => document.querySelector(".ct-head").classList.contains("shut"));
    const st = await state(p);
    assert.equal(st.shut, true, "閉じきった");
    assert.equal(st.last.fraction, 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// stacked list item（src/lib/stacked-item.js と src/ds.css の「stacked list item」）が、置く所の中身と画面から切り離された部品であることを確かめる。
//  1. 名前：部品の JS と CSS が、置く所の要素を名指ししない（id の選び方、getElementById が無い）
//  2. 素のページ：トークンと部品の土台の CSS と部品の JS だけで組んだページ（アプリの JS も CSS も読まない）で、
//     閉じた形の代表を押すと選ぶ・外す、入口を押すと開いて代表の行が動かない、開いた中の代表を押しても外れずに閉じる、
//     ほかを選ぶと閉じて代表が替わる（オンになる）、候補が 1 つなら入口が無い、エラーが無い
//  アプリが部品の置き場を足したら（src/ds-app.css）、このページにも入る
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const JS = read("src/lib/stacked-item.js").replace(/^export /gm, ""); // 素のページでは <script> にそのまま入れる
const DS = read("src/ds.css") + (existsSync(new URL("../src/ds-app.css", import.meta.url)) ? read("src/ds-app.css") : "");
const CSS = DS.slice(DS.indexOf("/* stacked list item"), DS.indexOf("/* card（")); // 部品の土台の「stacked list item」の節
const TOKENS = read("src/tokens.css");

test("名前：部品の JS と CSS が、置く所の要素を名指ししない", () => {
  const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, ""); // 注釈は数えない
  const bad = /#[a-z]|getElementById/;
  assert.ok(CSS.length > 200, "src/ds.css に stacked list item の節がある");
  for (const [name, t] of [["src/lib/stacked-item.js", code(JS)], ["src/ds.css の stacked list item", code(CSS)]]) {
    const m = t.match(bad);
    assert.equal(m, null, `${name} に置く所の名前（${m?.[0]}）`);
  }
});

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>${TOKENS}${DS}
  body { margin: 0; padding: 16px; background: var(--bg); } #list { display: grid; gap: 8px; max-width: 420px; }
  .row { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; gap: 8px; align-items: center; min-height: 56px; padding: 6px 12px 6px 8px; box-sizing: border-box; }
  .pic { position: relative; width: 32px; height: 32px; border-radius: 50%; background: var(--tint); }</style></head><body>
  <div id="list"></div>
  <script>${JS}
  window.log = [];
  const row = (n, v) => '<span class="row"><i class="pic">' + stackedItemCheck() + '</i><span>' + n + '</span><b>' + v + '</b></span>';
  const opts = [["赤", 120], ["青", 110], ["黄", 90], ["緑", 80]].map(([n, v]) => ({ html: row(n, v), label: n + " " + v, value: n }));
  document.getElementById("list").innerHTML = stackedItemHtml({ options: opts, name: "色違い", cls: "a" }) + stackedItemHtml({ options: opts.slice(0, 1), cls: "b" });
  window.si = stackedItem(document.getElementById("list"), {
    onToggle: (x) => log.push(["toggle", x.value, x.on]), onOpen: () => log.push(["open"]), onPick: (x) => log.push(["pick", x.value, x.index]),
  });
  </script></body></html>`;

const state = (p) => p.evaluate(() => {
  const el = document.querySelector(".sli.a"), main = el.querySelector(".sli-row > .sli-main"), r = main.getBoundingClientRect();
  return { on: el.classList.contains("on"), open: el.classList.contains("open"), pressed: main.getAttribute("aria-pressed"), rep: el.dataset.sliRep,
    label: main.getAttribute("aria-label"), more: !!el.querySelector(".sli-more"), opts: el.querySelectorAll(".sli-opts > .sli-opt").length,
    top: Math.round(r.top), height: Math.round(r.height), log: window.log.slice() };
});
const settle = (p) => p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));

for (const motion of ["no-preference", "reduce"]) {
  test(`素のページ：選ぶ・外す、開く、選んで閉じる（動きを減らす設定：${motion}）`, async () => {
    const { chromium } = await import("@playwright/test");
    const cloud = "/opt/pw-browsers/chromium";
    const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
    try {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 700 }, reducedMotion: motion });
      const p = await ctx.newPage();
      const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
      await p.setContent(PAGE);
      let st = await state(p);
      assert.equal(st.more, true, "候補が 4 つ：入口がある");
      assert.equal(await p.locator(".sli.a .sli-more small").textContent(), "+3", "入口の数は代表を除いた数");
      assert.equal(await p.locator(".sli.b .sli-more").count(), 0, "候補が 1 つ：入口が無い");
      assert.equal(st.pressed, "false");
      // 閉じた形の代表を押す：選ぶ、もう一度押すと外す
      await p.click(".sli.a .sli-main");
      st = await state(p);
      assert.deepEqual([st.on, st.pressed], [true, "true"], "代表を押すと選ぶ");
      await p.click(".sli.a .sli-main");
      st = await state(p);
      assert.deepEqual([st.on, st.pressed], [false, "false"], "もう一度押すと外す");
      // 入口を押す：開き、代表の行は位置と高さが変わらない
      const before = st;
      await p.click(".sli.a .sli-more");
      await settle(p);
      st = await state(p);
      assert.equal(st.open, true, "開いた");
      assert.equal(st.opts, 3, "ほかの候補 3 つが代表の下に並ぶ");
      assert.deepEqual([st.top, st.height], [before.top, before.height], "代表の行は動かない");
      assert.equal(st.more, false, "開いている間は入口が無い（見出しも閉じるも無い）");
      // 外を押しても、Esc でも閉じない
      await p.mouse.click(380, 690); await p.keyboard.press("Escape");
      assert.equal((await state(p)).open, true, "選ばずには閉じない");
      // 開いた中の代表を押す：外さずに選んで閉じる
      await p.click(".sli.a .sli-row > .sli-main");
      await settle(p);
      st = await state(p);
      assert.deepEqual([st.open, st.on, st.rep], [false, true, "0"], "代表を選んで閉じた（外れない）");
      assert.equal(st.more, true, "閉じた形に入口が戻る");
      // もう一度開いて、ほかを選ぶ：閉じて、選んだものが代表になる（オン）
      await p.click(".sli.a .sli-more");
      await settle(p);
      await p.click('.sli.a .sli-opt[data-sli-i="2"]');
      await settle(p);
      st = await state(p);
      assert.deepEqual([st.open, st.on, st.rep, st.pressed], [false, true, "2", "true"], "ほかを選ぶと閉じて代表が替わる");
      assert.match(st.label, /^黄 90/, "代表の行の読み上げの名前も替わる");
      assert.deepEqual([st.top, st.height], [before.top, before.height], "閉じた形の代表の行は同じ位置と高さ");
      assert.deepEqual(st.log, [["toggle", "赤", true], ["toggle", "赤", false], ["open"], ["pick", "赤", 0], ["open"], ["pick", "黄", 2]]);
      // 部品の JS だけで開き直せる（描き直した後の template から候補を読む）。開いた並びは代表を先頭、ほかは元の順
      await p.click(".sli.a .sli-more");
      await settle(p);
      const order = await p.evaluate(() => [...document.querySelectorAll(".sli.a .sli-main, .sli.a .sli-opt")].map((b) => b.dataset.sliI));
      assert.deepEqual(order, ["2", "0", "1", "3"]);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}

// dropdown chip の選ぶ画面（src/lib/dropdown.js と src/ds.css の「dropdown chip の選ぶ画面」）を、置く所から切り離して確かめる。
//  1. 名前：部品の JS と CSS が、置く所の要素を名指ししない
//  2. 素のページ（トークンと部品の土台の CSS と部品の JS だけ）で、崩れを起こしうる変数を振る：
//     画面の大きさ（390×720、375×553）、chip の位置（左上、右端、下端、真ん中）、選び肢の数（2〜30）、選び肢の文字の長さ（短い、1 行に入らない）。
//     どれでも、面が画面の中（左右 16px の内側、上下の内側）に収まる、chip と重ならない、横にはみ出さない、今の値の行が見えている、選び肢の数が select と同じ
//  3. 操作：選ぶと select の値が替わり change が 1 回だけ出て閉じる、同じ値なら change を出さない、選べない値は押しても何も起きない、
//     外を押すと閉じてその押す操作は後ろに渡らない、Esc で閉じる、キーボードで開いて矢印と Enter で選ぶと焦点が select に戻る、
//     端末の「戻る」で閉じる（src/lib/overlay-back.js）、画面が送られると閉じる、エラーが無い
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
// 部品の JS を素のページに埋める（dropdown.js が import する overlay-back.js と app-surface.js も一緒に。import の行は外す）
const strip = (t) => t.replace(/^import [^\n]*\n/gm, "").replace(/^export /gm, "");
const JS = strip(read("src/lib/overlay-back.js")) + strip(read("src/lib/app-surface.js")) + strip(read("src/lib/dropdown.js"));
const DS = read("src/ds.css") + (existsSync(new URL("../src/ds-app.css", import.meta.url)) ? read("src/ds-app.css") : "");
const CSS = DS.slice(DS.indexOf("/* dropdown chip の選ぶ画面"), DS.indexOf("/* choice chip"));
const TOKENS = read("src/tokens.css");

test("名前：部品の JS と CSS が、置く所の要素を名指ししない", () => {
  const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  assert.ok(CSS.length > 200, "src/ds.css に dropdown chip の選ぶ画面の節がある");
  for (const [name, t] of [["src/lib/dropdown.js", code(JS)], ["src/ds.css の dropdown chip の選ぶ画面", code(CSS)]]) {
    const m = t.match(/#[a-z]|getElementById/);
    assert.equal(m, null, `${name} に置く所の名前（${m?.[0]}）`);
  }
});

const LONG = "とても長い名前の選び肢で一行には入りきらないので折り返して表示されるはずの値";
// [名前, 置く位置（CSS）, 選び肢の数, 長い文字か, 今の値の番号]
const CHIPS = [
  ["tl", "left:16px;top:16px", 3, false, 1],
  ["tr", "right:16px;top:16px", 5, true, 4],
  ["bl", "left:16px;bottom:16px", 6, false, 5],
  ["br", "right:16px;bottom:16px", 2, true, 0],
  ["mid", "left:40%;top:45%", 30, false, 20],
  ["midl", "left:16px;top:50%", 12, true, 11],
];
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>${TOKENS}${DS}
  html, body { margin: 0; height: 100%; background: var(--bg); font-family: var(--font); } .box { position: absolute; }
  .under { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }</style></head><body>
  <button type="button" class="under" id="under">後ろ</button>
  ${CHIPS.map(([n, pos, k, long, cur]) => `<div class="box" style="${pos}"><label class="tchip sel" data-n="${n}">値<b class="sv">v${cur}</b><select aria-label="値 ${n}">${
    Array.from({ length: k }, (_, i) => `<option value="v${i}"${i === cur ? " selected" : ""}${i === 1 && n === "tl" ? "" : ""}>${long && i % 2 ? `${LONG}${i}` : `v${i}`}</option>`).join("")}</select></label></div>`).join("")}
  <div class="box" style="left:16px;top:120px"><label class="tchip sel" data-n="dis">値<b class="sv">a</b><select aria-label="選べない値あり"><option value="a" selected>a</option><option value="b" disabled>b</option><option value="c">c</option></select></label></div>
  <div class="box" style="left:16px;top:200px" id="rrbox"></div>
  <script>${JS}
  // 選ぶと置き場ごと描き直す chip（アプリの面が change を受けて描き直すのと同じ）
  window.drawRR = (v) => { document.getElementById("rrbox").innerHTML = '<label class="tchip sel">再<b class="sv">' + v + '</b><select aria-label="描き直す" data-rr="1">' + ["a", "b", "c"].map((x) => '<option value="' + x + '"' + (x === v ? " selected" : "") + ">" + x + "</option>").join("") + "</select></label>"; };
  drawRR("a");
  document.addEventListener("change", (e) => { if (e.target.dataset.rr) drawRR(e.target.value); });
  window.log = []; window.under = 0;
  document.getElementById("under").addEventListener("click", () => under++);
  document.addEventListener("change", (e) => log.push(["change", e.target.closest(".tchip").dataset.n || "rr", e.target.value]));
  window.dd = dropdownChip(document.body);
  </script></body></html>`;

const geo = (p, n) => p.evaluate((n) => {
  const chip = document.querySelector(`.tchip.sel[data-n="${n}"]`), m = document.querySelector(".ddm");
  if (!m) return null;
  const r = m.getBoundingClientRect(), c = chip.getBoundingClientRect(), sel = m.querySelector('[aria-selected="true"]'), s = sel?.getBoundingClientRect();
  return { vw: innerWidth, vh: innerHeight, l: r.left, r: r.right, t: r.top, b: r.bottom, cl: c.left, cr: c.right, ct: c.top, cb: c.bottom,
    sw: m.scrollWidth, cw: m.clientWidth, n: m.querySelectorAll(".ddm-opt").length, k: chip.querySelector("select").options.length,
    selIn: !s || (s.top >= r.top - 1 && s.bottom <= r.bottom + 1), open: chip.classList.contains("open"),
    wrap: [...m.querySelectorAll(".ddm-opt")].some((o) => o.offsetHeight > 48) };
}, n);

const launch = async () => {
  const { chromium } = await import("@playwright/test");
  const cloud = "/opt/pw-browsers/chromium";
  return chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
};

for (const [vw, vh] of [[390, 720], [375, 553]]) {
  test(`素のページ ${vw}×${vh}：どの位置、数、長さでも画面に収まり、chip と重ならない`, async () => {
    const browser = await launch();
    try {
      const p = await (await browser.newContext({ viewport: { width: vw, height: vh }, reducedMotion: "reduce" })).newPage();
      const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
      await p.setContent(PAGE);
      for (const [n, , k, long] of CHIPS) {
        await p.click(`.tchip.sel[data-n="${n}"]`);
        const g = await geo(p, n);
        assert.ok(g, `${n}：開く`);
        assert.ok(g.open, `${n}：開いている間の chip に open`);
        assert.equal(g.n, k, `${n}：選び肢の数`);
        assert.ok(g.l >= 16 - 0.5 && g.r <= g.vw - 16 + 0.5, `${n}：左右 16px の内側（${g.l}〜${g.r}）`);
        assert.ok(g.t >= 0 && g.b <= g.vh + 0.5, `${n}：上下が画面の中（${g.t}〜${g.b}）`);
        assert.ok(g.b <= g.ct + 0.5 || g.t >= g.cb - 0.5, `${n}：chip と重ならない`);
        assert.ok(g.sw <= g.cw + 1, `${n}：横にはみ出さない`);
        assert.ok(g.selIn, `${n}：今の値の行が見えている`);
        if (long) assert.ok(g.wrap, `${n}：長い値は折り返す`);
        await p.keyboard.press("Escape");
        assert.equal(await p.$(".ddm"), null, `${n}：Esc で閉じる`);
      }
      assert.deepEqual(await p.evaluate(() => [log.length, under]), [0, 0], "開いて閉じるだけでは change も後ろの押す操作も無い");
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}

test("素のページ：選ぶ、同じ値、選べない値、外を押す、キーボード、送ると閉じる", async () => {
  const browser = await launch();
  try {
    const p = await (await browser.newContext({ viewport: { width: 390, height: 720 } })).newPage();
    const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    await p.setContent(PAGE);
    // 選ぶ
    await p.click('.tchip.sel[data-n="tl"]');
    await p.click(".ddm-opt >> nth=2");
    assert.equal(await p.$(".ddm"), null, "選ぶと閉じる");
    assert.deepEqual(await p.evaluate(() => log), [["change", "tl", "v2"]], "change が 1 回、新しい値で");
    assert.equal(await p.evaluate(() => document.querySelector('.tchip.sel[data-n="tl"]').classList.contains("open")), false);
    // 同じ値
    await p.click('.tchip.sel[data-n="tl"]');
    await p.click('.ddm-opt[aria-selected="true"]');
    assert.equal(await p.evaluate(() => log.length), 1, "同じ値では change を出さない");
    // 選べない値
    await p.click('.tchip.sel[data-n="dis"]');
    await p.click('.ddm-opt[aria-disabled="true"]', { force: true });
    assert.ok(await p.$(".ddm"), "選べない値を押しても閉じない");
    assert.equal(await p.evaluate(() => document.querySelector('.tchip.sel[data-n="dis"] select').value), "a");
    // 外を押す（後ろのボタンに渡らない）
    await p.mouse.click(300, 600);
    assert.equal(await p.$(".ddm"), null, "外を押すと閉じる");
    assert.equal(await p.evaluate(() => under), 0, "外を押した操作は後ろに渡らない");
    // キーボード：select に焦点、↓ で開く、↓ で 1 つ進み Enter で選ぶ、焦点が select に戻る
    await p.focus('.tchip.sel[data-n="bl"] select');
    await p.keyboard.press("ArrowDown");
    assert.ok(await p.$(".ddm"), "↓ で開く");
    assert.equal(await p.evaluate(() => document.activeElement.getAttribute("aria-selected")), "true", "開くと今の値の行に焦点");
    await p.keyboard.press("ArrowUp");
    await p.keyboard.press("Enter");
    assert.deepEqual(await p.evaluate(() => log.at(-1)), ["change", "bl", "v4"], "↑ と Enter で 1 つ前の値");
    assert.equal(await p.evaluate(() => document.activeElement?.matches('.tchip.sel[data-n="bl"] select')), true, "焦点が select に戻る");
    // 端末の「戻る」で閉じる（値は替わらず、ページの popstate の受け手には届かない）
    await p.evaluate(() => { window.pops = 0; addEventListener("popstate", () => pops++); });
    const n0 = await p.evaluate(() => log.length);
    await p.click('.tchip.sel[data-n="tl"]');
    await p.goBack(); await p.waitForTimeout(100);
    assert.equal(await p.$(".ddm"), null, "戻るで閉じる");
    assert.deepEqual(await p.evaluate(() => [log.length, pops]), [n0, 0], "戻るでは値が替わらず、ページの受け手に届かない");
    await p.click('.tchip.sel[data-n="tl"]');
    await p.keyboard.press("Escape"); await p.waitForTimeout(100);
    assert.equal(await p.evaluate(() => pops), 0, "Esc で閉じたときに外す印の戻りも、ページの受け手に届かない");
    // 送ると閉じる
    await p.evaluate(() => { document.body.style.height = "3000px"; });
    await p.click('.tchip.sel[data-n="tl"]');
    await p.evaluate(() => window.scrollBy(0, 40));
    await p.waitForTimeout(50);
    assert.equal(await p.$(".ddm"), null, "後ろが送られると閉じる");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("素のページ：開いている間に描き直されても付け替えて選べる、選んだ後の描き直しでも焦点が戻る、Tab で焦点が先頭へ飛ばない", async () => {
  const browser = await launch();
  try {
    const p = await (await browser.newContext({ viewport: { width: 390, height: 720 } })).newPage();
    const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    await p.setContent(PAGE);
    const frame = () => p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    // 開いたまま置き場を描き直す → 付け替えて開いたまま、選ぶと描き直した後の select に届く
    await p.click("#rrbox .tchip.sel");
    await p.evaluate(() => drawRR("a"));
    await frame();
    assert.ok(await p.$(".ddm"), "描き直しても開いたまま");
    assert.equal(await p.evaluate(() => document.querySelector("#rrbox .tchip.sel").classList.contains("open")), true, "描き直した chip に open");
    await p.click(".ddm-opt >> nth=2");
    assert.deepEqual(await p.evaluate(() => log.at(-1)), ["change", "rr", "c"], "描き直した後の select に change");
    assert.equal(await p.evaluate(() => document.querySelector("#rrbox select").value), "c");
    // 開いたまま置き場が消える → 閉じる
    await p.click("#rrbox .tchip.sel");
    await p.evaluate(() => { document.getElementById("rrbox").innerHTML = ""; });
    await frame();
    assert.equal(await p.$(".ddm"), null, "置き場が消えたら閉じる");
    await p.evaluate(() => drawRR("a"));
    // キーボードで選ぶ → 選んだ後に描き直されても、焦点は描き直した後の select
    await p.focus("#rrbox select");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await frame();
    assert.equal(await p.evaluate(() => document.querySelector("#rrbox select").value), "b");
    assert.equal(await p.evaluate(() => document.activeElement === document.querySelector("#rrbox select")), true, "焦点は描き直した後の select");
    // 指で開いて Tab → 焦点は body に落ちない
    await p.click('.tchip.sel[data-n="tl"]');
    await p.keyboard.press("Tab");
    assert.equal(await p.$(".ddm"), null, "Tab で閉じる");
    assert.notEqual(await p.evaluate(() => document.activeElement?.tagName), "BODY", "Tab の後に焦点がページの先頭へ飛ばない");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

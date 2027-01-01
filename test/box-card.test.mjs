// 「画像で保存」（src/box/app/56-card.js）：おてつだいを開いて歯車のメニューから、個体とおてつだいを 1 枚の PNG にして能力 downloads に渡す。
//   node --test test/box-card.test.mjs
// 入力は固定したデータの控え（test/fixtures/db）。CARD_OUT=<フォルダ> を付けると、作った画像をそこに書く（見た目を目で確かめるとき）
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../", import.meta.url).pathname;
const dist = mkdtempSync(join(tmpdir(), "box-card-"));
test.after(() => rmSync(dist, { recursive: true, force: true }));
const user = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };

async function withInfo({ downloads, id = "p001", before = async () => {} }, f) {
  const { chromium } = await import("@playwright/test");
  const { openApp, waitIdle } = await import("./lib/page.mjs");
  const cloud = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
  try {
    const p = await (await browser.newContext({ locale: "ja-JP", timezoneId: "Asia/Tokyo", deviceScaleFactor: 1 })).newPage();
    const errors = await openApp(p, { id: "box-card", title: "画像で保存", user, db: { docs: {} }, sample: null, downloads }, { distRoot: dist + "/", size: { width: 390, height: 720 } });
    await p.goto("https://app.test/");
    const idle = () => waitIdle(p, 60000);
    await idle();
    await p.click(`.tile[data-id="${id}"]`); await idle();
    await before(p, idle);
    await p.click("#gear");
    await f(p, idle);
    assert.deepEqual([...new Set(errors)], [], "コンソールとページのエラー");
  } finally { await browser.close(); }
}
const saved = (p) => p.evaluate(async () => {
  const f = window.__SAVED__.at(-1), im = await createImageBitmap(f.data), cv = Object.assign(document.createElement("canvas"), { width: im.width, height: im.height }), cx = cv.getContext("2d");
  cx.drawImage(im, 0, 0);
  const d = cx.getImageData(0, 0, im.width, im.height).data, colors = new Set();
  for (let i = 0; i < d.length; i += 4 * 97) colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
  const b = new Uint8Array(await f.data.arrayBuffer()); let s = ""; for (const x of b) s += String.fromCharCode(x);
  return { name: f.filename, type: f.data.type, w: im.width, h: im.height, corner: [d[0], d[1], d[2]], colors: colors.size, b64: btoa(s) };
});
// 作った画像の中の文字を確かめるため、画像に渡す SVG を控える
const spySvg = (p) => p.evaluate(() => { const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src"); Object.defineProperty(HTMLImageElement.prototype, "src", { ...d, set(v) { if (v.startsWith("data:image/svg+xml;charset")) window.__SVG__ = decodeURIComponent(v.slice(v.indexOf(",") + 1)); d.set.call(this, v); } }); });
const svgText = (p) => p.evaluate(() => { const d = new DOMParser().parseFromString(window.__SVG__, "image/svg+xml"); return { text: d.querySelector("foreignObject").textContent, blob: /(src|href)="(blob:|img\/)/.test(window.__SVG__), scaled: d.documentElement.hasAttribute("viewBox") || !!d.querySelector("foreignObject").closest("[transform]"), zoom: d.querySelector("foreignObject > *").style.zoom }; });
const out = (name, r) => { if (process.env.CARD_OUT) writeFileSync(join(process.env.CARD_OUT, `${name}.png`), Buffer.from(r.b64, "base64")); };

test("build：固定したデータ", () => {
  const r = spawnSync(process.execPath, ["scripts/build.mjs"], { cwd: REPO, encoding: "utf8", env: { ...process.env, DATA_DIR: join(REPO, "test/fixtures/db"), DIST_DIR: dist } });
  assert.equal(r.status, 0, r.stderr);
});

test("保存できない画面では、メニューに「画像で保存」を出さない", { timeout: 120000 }, async () => {
  await withInfo({ downloads: null }, async (p) => {
    assert.equal(await p.locator('#cmenu [data-act="img"]').count(), 0);
    assert.ok(await p.locator('#cmenu [data-act="bulk"]').count());
  });
});

test("画像を見せてから保存し、幅 1200px のダークの PNG を渡す。おてつだいの面は変わらない", { timeout: 120000 }, async () => {
  await withInfo({ downloads: {} }, async (p, idle) => {
    const text = () => p.evaluate(() => document.getElementById("detail").textContent), before = await text();
    await p.click('#cmenu [data-act="img"]');
    assert.ok(await p.locator('#carddlg [data-card="ok"]').isDisabled(), "作り終えるまでは押せない");
    await idle();
    await p.waitForSelector("#carddlg img");
    const box = await p.locator("#carddlg .cdlg > div").boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 720, "ダイアログが画面に収まる");
    if (process.env.CARD_OUT) await p.screenshot({ path: join(process.env.CARD_OUT, "dialog.png") });
    await p.click('#carddlg [data-card="ok"]');
    await p.waitForSelector("#carddlg", { state: "detached" });
    const r = await saved(p); out("plain", r);
    assert.match(r.name, /^.+_Lv70\.png$/);
    assert.equal(r.type, "image/png"); assert.equal(r.w, 1200); assert.ok(r.h > 1500 && r.h < 2600, `高さ ${r.h}`);
    assert.deepEqual(r.corner, [0x12, 0x13, 0x16], "地はダークの --bg"); assert.ok(r.colors > 30, "中身が描けている");
    assert.ok(await text() === before, "おてつだいの面の文字");
  });
});

test("仮定の Lv と条件、1 日の時間帯でも作れ、違う条件を画像に書く", { timeout: 120000 }, async () => {
  await withInfo({ downloads: {}, id: "p002", before: async (p, idle) => {
    await p.click('#detail [data-act="camp"]'); await idle();
    await p.click('#detail [data-act="fav"]'); await idle();
    await p.click("#detail [data-mint]"); await idle();
    await p.click('#detail [data-band="aw"]'); await idle();
    await p.locator('#detail [data-clv]:not([disabled])').last().click(); await idle();
    await spySvg(p);
  } }, async (p, idle) => {
    await p.click('#cmenu [data-act="img"]'); await idle();
    await p.click('#carddlg [data-card="ok"]');
    out("cond", await saved(p));
    const t = await svgText(p);
    for (const x of ["Lv.51 → Lv.", "で計算", "起床中", "睡眠中", "いいキャンプチケット", "好きなきのみ", "真っ白ミント"]) assert.ok(t.text.includes(x), `${x} が画像にある`);
    assert.ok(!/SP /.test(t.text), "仮定の Lv では SP を出さない"); assert.ok(!t.blob, "絵はどれも埋めてある");
    // 拡大は SVG の座標でなく中の HTML の zoom で掛ける（WebKit は foreignObject の中の position や opacity の部品に SVG の座標の拡大を掛けない。Chromium では崩れないので、形で確かめる）
    assert.ok(!t.scaled, "SVG の座標で拡大しない"); assert.equal(t.zoom, "3", "中の HTML の zoom で拡大する");
  });
});

test("産量の枠を開いていれば、画像にも内訳の円グラフが入る", { timeout: 240000 }, async () => {
  for (const [id, det, has] of [["p001", "i", "個"], ["p002", "b", "個"], ["p001", "s", "回（平均）"]]) {
    await withInfo({ downloads: {}, id, before: async (p, idle) => { await p.click(`#detail [data-det="${det}"]`); await idle(); await spySvg(p); } }, async (p, idle) => {
      await p.click('#cmenu [data-act="img"]'); await idle();
      await p.click('#carddlg [data-card="ok"]');
      out(`open-${id}-${det}`, await saved(p));
      const { text } = await svgText(p);
      assert.ok(text.includes(has), `${det} の内訳`); for (const x of ["起床中", "睡眠中", "一緒に眠った時間"]) assert.ok(text.includes(x), `${x} が画像にある`); assert.ok(!/食材活用|確率分布/.test(text), "入口は載せない");
    });
  }
});

test("保存に失敗したら理由を出し、利用者がやめたときは何も言わない", { timeout: 120000 }, async () => {
  for (const [code, msg] of [["host_unavailable", "ブラウザでボックスを開く"], ["declined", null]]) {
    await withInfo({ downloads: { fail: code } }, async (p, idle) => {
      await p.click('#cmenu [data-act="img"]'); await idle();
      await p.click('#carddlg [data-card="ok"]');
      await p.waitForSelector('#carddlg [data-card="ok"]:not([disabled])');
      const w = p.locator("#carddlg .warn");
      if (msg) assert.ok((await w.textContent()).includes(msg)); else assert.equal(await w.count(), 0);
      await p.keyboard.press("Escape");
      assert.equal(await p.locator("#carddlg").count(), 0);
    });
  }
});

test("レギュラー選抜の面では、前に開いた個体の「画像で保存」を出さない", { timeout: 120000 }, async () => {
  await withInfo({ downloads: {} }, async (p, idle) => {
    assert.equal(await p.locator('#cmenu [data-act="img"]').count(), 1);
    await p.keyboard.press("Escape");
    await p.click("#crumbs button >> nth=0"); await idle();
    await p.locator(".ftile[data-fam]").first().click(); await idle();
    await p.click("#gear");
    assert.equal(await p.locator('#cmenu [data-act="img"]').count(), 0);
  });
});

test("金種を選んだ画像には、産量と同じ、上げた後のスキル Lv を載せる", { timeout: 120000 }, async () => {
  const lv = (t) => +t.match(/Lv\.(\d+)/)[1];
  await withInfo({ downloads: {}, id: "p010", before: async (p, idle) => {
    await p.click('#detail [data-seed="gold"]'); await idle(); await spySvg(p);
  } }, async (p, idle) => {
    await p.click('#cmenu [data-act="img"]'); await idle();
    const now = lv(await p.evaluate(() => new DOMParser().parseFromString(window.__SVG__, "image/svg+xml").querySelector(".iskc").textContent));
    assert.ok(now > 2, `控えは Lv.2、画像は Lv.${now}`);
  });
});

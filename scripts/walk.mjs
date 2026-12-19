// 通し（検証の 3 つ目の確かめ方。.claude/rules/design-template.md の「検証」の「通し」、claude-app スキルの「公開する」の 2）：
// 利用者が指で触るように、場面ごとの状態に入って縦と横になぞり、導線を通しで使い、コマごとに絵と測った値を残す。
// 残したものを別のエージェントに渡して「違和感」を挙げさせ、利用者が当たり、半分、外れで判定する（台帳は docs/feel-ledger.md）。
//   npm run walk                 場面（A）と導線（B）の両方
//   npm run walk -- A [S1 S2]    場面だけ（id を並べればその場面だけ）
//   npm run walk -- B            導線だけ
// 出力：test-results/walk/（A/<場面>/、B/<導線>-<幅>x<高さ>/ の下に 01.png… と steps.json、全体の一覧 walk.json）。commit しない
// A. 場面（test/scenes.json）：回帰と同じ固定のデータ（test/.dist/）で場面の状態に入り、上へ 2 回、左へ 1 回なぞる。
//    広い画面の場面（scene.sizes の最初の幅が 720 以上）はマウスのホイールで、ほかは指（CDP の Input.dispatchTouchEvent）でなぞる
// B. 導線（test/journeys.json。アプリが書く。無ければ飛ばす）：正本のデータ（dist/）で、利用者の使い方を順に通す。大きさは 390×844 と 375×667 の 2 つ。
//    [{ "name": "眺める", "scene": "S1"（偽の利用者と DB を借りる場面。無ければオーナーで DB が空）, "steps": [
//       { "say": "一覧を上へなぞる", "swipe": "up" }（up、down、left、right。"times": 回数）,
//       { "say": "1 枚目の札を押す", "tap": ".cards .pc" }（見えている最初の 1 つ。"nth": 何番目）,
//       { "say": "探す欄に入れる", "type": ["#q", "上野"] }, { "say": "探す欄を空にする", "clear": "#q" },
//       { "say": "端末の「戻る」", "back": true } ] }]
//    端末の「戻る」とページの左端から右へなぞる操作は、ページに戻る先の履歴が無いと閉じた画面（about:blank）へ出る（道具の都合）。導線の最初の面では使わない
// コマごとに測るもの：送った面と量（なぞった向きと違う向きに動いた、40px 未満だけ動いて止まった は機械の決まり）、
//  体感の決まり（test/lib/feel.mjs）、文字の無い押す所（アイコンだけのもの。何に見えるかをエージェントに聞く）、html[data-state]、操作の失敗
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openApp, waitIdle } from "../test/lib/page.mjs";
import { FEEL, FRAME } from "../test/lib/feel.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const OUT = join(root, "test-results/walk");
const [part, ...only] = process.argv.slice(2);
const owner = { id: "u_owner", isOwner: true, canEdit: true, canWrite: true };
const scenes = JSON.parse(readFileSync(join(root, "test/scenes.json"), "utf8"));
const journeysFile = join(root, "test/journeys.json");
const journeys = existsSync(journeysFile) ? JSON.parse(readFileSync(journeysFile, "utf8")) : [];

// アイコンだけの押す所
const ICONS = () => [...document.querySelectorAll("button,a[href],[role=button]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0 && !e.textContent.trim() && e.querySelector("svg,img,i"); }).map((e) => ({ label: e.getAttribute("aria-label") || "", sel: e.id ? "#" + e.id : String(e.className) }));
// 送れる面と、その位置
const SCROLLS = () => { const o = {}; const name = (e) => (e === document.scrollingElement ? "ページ" : e.id ? "#" + e.id : e.className ? "." + String(e.className).split(" ")[0] : e.tagName); for (const e of [document.scrollingElement, ...document.querySelectorAll("*")]) { if (!e) continue; if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) { const cs = getComputedStyle(e); if (e === document.scrollingElement || /(auto|scroll)/.test(cs.overflowX + cs.overflowY)) o[name(e)] = [Math.round(e.scrollLeft), Math.round(e.scrollTop)]; } } return o; };

const browser = await chromium.launch(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
const index = [];

async function session({ scene, distRoot, size, touch, dir, label }) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ deviceScaleFactor: 1, locale: "ja-JP", timezoneId: "Asia/Tokyo", viewport: size, hasTouch: touch, isMobile: touch });
  const p = await ctx.newPage();
  const errors = await openApp(p, scene, { distRoot, size });
  await p.goto("https://app.test/");
  await waitIdle(p, 20000).catch(() => {});
  const cdp = await ctx.newCDPSession(p);
  const W = size.width, H = size.height, steps = [];
  let n = 0;
  const step = async (say, fn, kind = "tap") => {
    const before = await p.evaluate(SCROLLS).catch(() => ({}));
    let error = null;
    try { await fn(); } catch (e) { error = String(e.message || e).split("\n")[0].slice(0, 160); }
    await p.waitForTimeout(450);
    await waitIdle(p, 5000).catch(() => {});
    const after = await p.evaluate(SCROLLS).catch(() => ({}));
    const moved = [], mechanical = [];
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const a = before[k] || [0, 0], c = after[k] || [0, 0], dx = c[0] - a[0], dy = c[1] - a[1];
      if (dx) moved.push(`${k} が横に ${dx}px`);
      if (dy) moved.push(`${k} が縦に ${dy}px`);
      if (kind === "swipeY" && dx) mechanical.push({ kind: "変な向きに送れる", what: `縦になぞったのに ${k} が横に ${dx}px 動いた` });
      if (kind === "swipeX" && dy) mechanical.push({ kind: "変な向きに送れる", what: `横になぞったのに ${k} が縦に ${dy}px 動いた` });
      if (kind.startsWith("swipe") && ((dx && Math.abs(dx) < 40) || (dy && Math.abs(dy) < 40))) mechanical.push({ kind: "少しだけ動く", what: `${k} が ${dx ? "横に " + dx : "縦に " + dy}px だけ動いて止まる` });
    }
    n++;
    const file = `${String(n).padStart(2, "0")}.png`;
    await p.screenshot({ path: join(dir, file) }).catch(() => {});
    const feel = await p.evaluate(FEEL).then(async (a) => [...a, ...await p.evaluate(FRAME)]).catch((e) => [{ kind: "測れない", what: String(e) }]);
    steps.push({ n, file, say, moved, mechanical: [...mechanical, ...feel], icons: await p.evaluate(ICONS).catch(() => []), state: await p.evaluate(() => document.documentElement.dataset.state).catch(() => null), url: p.url(), error });
  };
  const swipe = async (x, y, dx, dy) => {
    if (!touch) { await p.mouse.move(x, y); await p.mouse.wheel(-dx, -dy); await p.waitForTimeout(300); return; }
    const k = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 40));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= k; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: Math.max(2, Math.min(W - 2, x + (dx * i) / k)), y: Math.max(2, Math.min(H - 2, y + (dy * i) / k)) }] });
      await p.waitForTimeout(12);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await p.waitForTimeout(250);
  };
  const swipes = { up: () => swipe(W / 2, H * 0.8, 0, -H * 0.55), down: () => swipe(W / 2, H * 0.25, 0, H * 0.55), left: () => swipe(W * 0.85, H * 0.5, -W * 0.6, 0), right: () => swipe(W * 0.3, H * 0.5, W * 0.6, 0) };
  const tap = async (sel, nth = 0) => {
    const loc = p.locator(sel).locator("visible=true").nth(nth);
    await loc.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
    const r = await loc.boundingBox({ timeout: 3000 });
    if (!r) throw new Error(`見えない：${sel}`);
    if (touch) await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
    else await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  };
  const done = async () => {
    writeFileSync(join(dir, "steps.json"), JSON.stringify({ label, size, touch, errors, steps }, null, 1));
    index.push({ label, dir: dir.slice(root.length), size, steps: steps.length, mechanical: steps.reduce((s, x) => s + x.mechanical.length, 0), failed: steps.filter((x) => x.error).map((x) => `${x.n} ${x.say}：${x.error}`) });
    console.log(`${label}：${steps.length} コマ` + (steps.some((x) => x.error) ? `（失敗 ${steps.filter((x) => x.error).map((x) => x.n).join("、")}）` : ""));
    await ctx.close();
  };
  return { p, step, swipes, tap, done };
}

// A. 場面ごとの状態に入り、縦と横になぞる
if (!part || part === "A") {
  for (const sc of scenes.filter((s) => !only.length || only.includes(s.id))) {
    const wide = (sc.sizes?.[0]?.width || 390) >= 720;
    const size = wide ? sc.sizes[0] : { width: 390, height: 844 };
    const s = await session({ scene: sc, distRoot: join(root, "test/.dist/"), size, touch: !wide, dir: join(OUT, "A", sc.id), label: `${sc.id} ${sc.title}` });
    await s.step(`状態に入る（${(sc.actions || []).map((a) => Object.keys(a)[0]).join("、") || "開くだけ"}）`, async () => {
      for (const act of sc.actions || []) {
        if (act.click) { await s.p.locator(act.click).first().click(); await waitIdle(s.p, 15000); }
        if (act.fill) await s.p.locator(act.fill[0]).fill(act.fill[1]);
        if (act.select) { await s.p.locator(act.select[0]).first().selectOption(String(act.select[1])); await waitIdle(s.p, 15000); }
        if (act.upload) { const fc = s.p.waitForEvent("filechooser"); await s.p.locator(act.upload[0]).first().click(); await (await fc).setFiles([act.upload[1]].flat().map((f) => join(root, "test", f))); await waitIdle(s.p, 30000); }
        if (act.waitFor) await s.p.waitForSelector(act.waitFor, { timeout: 15000 });
        if (act.pane) await s.p.evaluate((v) => { document.documentElement.dataset.pane = v; }, act.pane);
        if (act.scrollTo) await s.p.locator(act.scrollTo).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
      }
    });
    await s.step("縦に上へなぞる", s.swipes.up, "swipeY");
    await s.step("さらに上へなぞる", s.swipes.up, "swipeY");
    await s.step("横に左へなぞる", s.swipes.left, "swipeX");
    await s.done();
  }
}

// B. 導線を、正本のデータで通しで使う（2 つの大きさ）
if ((!part || part === "B") && journeys.length) {
  if (!existsSync(join(root, "dist"))) throw new Error("dist/ がありません。先に npm run build");
  for (const j of journeys.filter((x) => !only.length || only.includes(x.name))) {
    const base = scenes.find((s) => s.id === j.scene) || { user: owner, db: { docs: {} }, sample: null };
    for (const size of [{ width: 390, height: 844 }, { width: 375, height: 667 }]) {
      const s = await session({ scene: { ...base, id: `walk-${j.name}` }, distRoot: join(root, "dist/"), size, touch: true, dir: join(OUT, "B", `${j.name}-${size.width}x${size.height}`), label: `${j.name} ${size.width}×${size.height}` });
      await s.step("開いた", async () => {});
      for (const st of j.steps) {
        const say = st.say || JSON.stringify(st);
        if (st.swipe) await s.step(say, async () => { for (let i = 0; i < (st.times || 1); i++) await s.swipes[st.swipe](); }, st.swipe === "up" || st.swipe === "down" ? "swipeY" : "swipeX");
        else if (st.tap) await s.step(say, () => s.tap(st.tap, st.nth || 0));
        else if (st.type) await s.step(say, async () => { await s.tap(st.type[0]); await s.p.keyboard.type(st.type[1]); });
        else if (st.clear) await s.step(say, async () => { await s.p.locator(st.clear).fill(""); await s.p.locator(st.clear).blur(); });
        else if (st.back) await s.step(say, () => s.p.evaluate(() => history.back()));
        else throw new Error(`導線の手順が分からない：${say}`);
      }
      await s.done();
    }
  }
}

await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "walk.json"), JSON.stringify(index, null, 1));
console.log(`通しの記録：${OUT.slice(root.length)}/walk.json（${index.length} 本）`);

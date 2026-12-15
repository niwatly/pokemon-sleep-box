// 表示の回帰：振る舞いの場面（scenes.json）ごとに、固定したデータ（test/fixtures/db）で組み立てた画面（test/.dist。npm run build:fixed）を撮り、
//  基準画像と区画の決まり（zones.json）に一致するかを確かめる。正本のデータで開いて壊れないかは表示の健全性（test/health.spec.mjs）が見る。
// 撮る組み合わせ：
//  - 明るい色の 390×720 は全場面。場面の sizes があればその寸法（広い画面の場面）
//  - 375×553 は、寸法で変わる場面（narrow: true）だけ
//  - 暗い色は、面ごとの代表の場面（dark: true）だけ。暗い色の崩れは、トークン以外の色を書いていないかの静的な確かめ（下の「色はトークンから」）で補う
//  - 撮らない場面（shot: false）：絵がほかの場面と同じで、守るものが操作の check（面、個体、縦の位置、履歴の項目）にある場面。操作、check、区画の決まり、
//    コンソール、DB の後、動きの残りだけを確かめ、基準画像は持たない
//  - 撮り方：ふつうは html.shoot の下で、見ている面を 1 本の長いページに並べ直して撮る。画面の大きさで撮る場面（raw: true）は、面のスクロールと
//    sticky をそのままに、画面の大きさで撮る
// 1 回だけ自動でやり直す（playwright.config.mjs の retries）。やり直して通った場面は、最後の報告に flaky として出る（CLAUDE.md の決まりで 07 に書き足す）
import { test, expect } from "@playwright/test";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { openApp, waitIdle, READY, IDLE, SETTLED, measureAll, checkZones, runningAnimations, clippedFrames } from "./lib/page.mjs";
import { animateDurations } from "./lib/motion.mjs";
import { FRAME, checkFeel } from "./lib/feel.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
// 場面の偽の予定のタスクの印（__OWNER_TASK_MARK__）は、撮影の build（npm run build:fixed）が使う固定の持ち主の設定（test/fixtures/owner.json）の task_mark に置き換える
const fixedOwner = JSON.parse(read("./fixtures/owner.json"));
const scenes = JSON.parse(read("./scenes.json").replaceAll("__OWNER_TASK_MARK__", JSON.stringify(fixedOwner.task_mark).slice(1, -1)));
const distRoot = fileURLToPath(new URL("./.dist/", import.meta.url));
const W390 = { width: 390, height: 720 }, W375 = { width: 375, height: 553 };
// 体感の決まり（test/lib/feel.mjs）のうち、外枠と送れる箱（design-system.md の「外枠と送れる箱」）を測る。今は合っていない違反は test/feel-known.json（無くてよい）
const feelKnownFile = new URL("./feel-known.json", import.meta.url);
const feelKnown = existsSync(feelKnownFile) ? JSON.parse(readFileSync(feelKnownFile, "utf8")) : [];

for (const scene of scenes) {
  const shot = scene.shot !== false;
  const themes = scene.dark && shot ? ["light", "dark"] : ["light"];
  const sizes = scene.sizes || (scene.narrow && shot ? [W390, W375] : [W390]);
  for (const theme of themes) {
    for (const size of sizes) {
      // 暗い色は 390×720（場面の sizes があればその最初の寸法）でだけ撮る
      if (theme === "dark" && size !== sizes[0]) continue;
      const name = `${scene.id}-${theme}-${size.width}x${size.height}`;
      test(`${name} ${scene.title}`, async ({ page: p }) => {
        // 実物の画面収録と画面の写し（動画、スクリーンショット）は upstream に置かない。それを使う場面は、架空の素材ができるまで飛ばす
        const media = JSON.stringify(scene).match(/[\w./-]+\.(mp4|jpe?g|png)\b/g) || [];
        const missing = media.filter((f) => /^(\.\/)?(fixtures|cut)\//.test(f) && !existsSync(fileURLToPath(new URL(`./${f.replace(/^\.\//, "")}`, import.meta.url))));
        test.skip(missing.length > 0, `素材が無い：${missing.join(", ")}`);
        // 一括登録の場面は、読み取りの結果（test/fixtures/）を場面に入れて渡す
        const sceneIn = scene.bulkFile ? { ...scene, bulk: JSON.parse(read(`./${scene.bulkFile}`)) } : scene;
        const errors = await openApp(p, sceneIn, { distRoot, theme, size });
        // clock の場面は、読み込む前に時計を入れる
        if (scene.clock) await p.clock.install();
        await p.goto("https://app.test/");
        // 描き終えて、計算が終わる（比較の面の 1 体ずつの計算など）のを待ってから測る
        await p.waitForFunction(READY);
        if (!scene.clock) await waitIdle(p);
        const app = scene.app || "box";
        // 場面が決めた操作（押す、入れる、一番下まで送る）をしてから撮る
        // 区画を、読み込んだ後と操作のたびに測る（zones.json。区画が動かないかを確かめる）
        const shots = [{ act: "読み込み", m: await measureAll(p, app) }];
        // 選んでいる・いま見ている枠が、角の丸い祖先の角で切れていない（test/lib/page.mjs の CLIPPED_FRAMES）。読み込みと操作のたびに測る
        const clipped = new Set((await clippedFrames(p)).map((m) => `読み込み：${m}`));
        for (const act of scene.actions || []) {
          // 押して、計算が終わる（html[data-busy] が外れ、食材活用の料理の一覧の裏の計算が済む）のを待つ
          // 文書が縦に送る形（html.docscroll）で上に貼り付く帯の中を押すときは、画面の位置を押す。Playwright の click は押す前に要素を見える所へ送り、
          //  貼り付いた要素では文書を元の位置（一番上）へ送ってしまう（端末の指では起きない）
          if (act.click) {
            const el = p.locator(act.click).first();
            const box = await el.evaluate((e) => (document.documentElement.classList.contains("docscroll") && e.closest(".topbar") ? (({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }))(e.getBoundingClientRect()) : null));
            if (box) await p.mouse.click(box.x, box.y); else await el.click();
            await waitIdle(p);
          }
          if (act.fill) await p.locator(act.fill[0]).fill(act.fill[1]);
          if (act.select) { await p.locator(act.select[0]).first().selectOption(String(act.select[1])); await waitIdle(p); } // 選ぶ札（<select>）の値を選ぶ
          // ファイルを選ぶ画面に、test/ の下のファイルを渡す（[押す選び方, ファイル か ファイルの配列]。押すとページが選ぶ画面を開く）。
          //  選んだ後の処理（画像の読み取り）が終わる（html[data-busy] が外れる）のを待つ
          if (act.upload) { const fc = p.waitForEvent("filechooser"); await p.locator(act.upload[0]).first().click(); const dir = dirname(fileURLToPath(import.meta.url)); await (await fc).setFiles([act.upload[1]].flat().map((f) => join(dir, f))); await p.waitForFunction(() => !document.documentElement.dataset.busy); }
          // スライダー（input[type=range]）を値にして input と change を出す（[選び方, 値]）
          if (act.range) { await p.locator(act.range[0]).first().evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }, act.range[1]); await waitIdle(p); }
          // 要素が現れるまで待つ（食材活用が描き終えるのを待つなど）
          if (act.waitFor) await p.waitForSelector(act.waitFor, { timeout: 15000 });
          // 読み込み直す（公開し直しの代わり。sessionStorage と localStorage は残る）。"keep" は、ブラウザか枠が内側の .panes の横の位置を
          //  持ち越した形を真似る
          if (act.reload) {
            if (act.reload === "keep") { const x = await p.evaluate(() => document.getElementById("panes").scrollLeft); await p.addInitScript((x) => addEventListener("DOMContentLoaded", () => { document.getElementById("panes").scrollLeft = x; }), x); }
            await p.reload();
            // 描き終え、横の位置が見ている面（html[data-pane]）にそろうのを待つ。そろっていれば、指で滑らせたときの受け手（50-uc5.js、120ms）が
            //  面を決め直しても同じ面になる
            await p.waitForFunction(SETTLED);
          }
          // sessionStorage に書く（{キー: 値}。値はそのまま JSON にする）。続けて reload で、保存してあった状態から開く形を作る
          // 値の at が "now" なら今の時刻にする（続きから開くかは、保存した時刻から何分たったかで決まる。src/box/app/04-navfresh.js）
          if (act.session) await p.evaluate((o) => { for (const [k, v] of Object.entries(o)) sessionStorage.setItem(k, JSON.stringify(v?.at === "now" ? { ...v, at: new Date().toISOString() } : v)); }, act.session);
          // ページの中で式を評価し、真であることを確かめる（撮った絵に出ないもの。縦のスクロールの位置など）
          if (act.check) expect(await p.evaluate(act.check), `確かめ：${act.check}`).toBeTruthy();
          // 端末の「戻る」の代わりに history.back() を back 回呼ぶ。1 回ごとに popstate を待ち、横の位置が見ている面にそろうのを待つ
          for (let i = 0; i < (act.back || 0); i++) {
            await p.evaluate(() => new Promise((ok) => { addEventListener("popstate", () => Promise.resolve().then(ok), { once: true }); history.back(); }));
            await p.waitForFunction(SETTLED);
          }
          // 時計を止める。止める時刻はページの今から 1 秒先
          if (act.pauseClock) await p.clock.pauseAt(await p.evaluate(() => Date.now() + 1000));
          // 止めた時計を 2ms ずつ進めながら、要素が現れるまで待つ
          if (act.tickUntil) { for (let i = 0; i < 3000 && !(await p.locator(act.tickUntil).count()); i++) { await p.clock.runFor(2); await p.waitForTimeout(5); } await p.waitForSelector(act.tickUntil, { timeout: 1000 }); }
          // 見ている面を切り替える（撮るときだけ。指で横に滑らせる代わり）
          if (act.pane) await p.evaluate((n) => { document.documentElement.dataset.pane = n; }, act.pane);
          // 1 枚ずつの幅で文書が縦に送る形（html.docscroll）では、今の面（.pane-cur）の送りは文書を送る
          if (act.scroll) await p.locator(act.scroll).evaluate((el) => { if (document.documentElement.classList.contains("docscroll") && el.classList.contains("pane-cur")) scrollTo(0, document.scrollingElement.scrollHeight); else el.scrollTop = el.scrollHeight; });
          // 要素が面の上端に来るまで面を縦に送る（画面の大きさで撮る場面で、面の途中を見せる）
          if (act.scrollTo) await p.locator(act.scrollTo).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
          shots.push({ act: JSON.stringify(act), m: await measureAll(p, app) });
          for (const m of await clippedFrames(p)) clipped.add(`${JSON.stringify(act)} の後：${m}`);
        }
        // 外枠と送れる箱：利用者が見る画面のまま（長いページに並べ直す前に）測る
        const fc = checkFeel(scene.id, await p.evaluate(FRAME), feelKnown);
        if (fc.known.length) console.log(`${name}：今は合っていない外枠と送れる箱（test/feel-known.json）\n  ${fc.known.join("\n  ")}`);
        if (shot) {
          // 面ごとに縦スクロールするレイアウト（design-system.md の「レイアウト」）は、html.shoot の下で見ている面を 1 本の長いページに並べ直して撮る。raw の場面は画面の大きさのまま撮る
          // 文書が縦に送る形（html.docscroll）で送っていた分は、文書を戻して今の面の scrollTop に写す（面ごとに送る形と同じ所から並べ直す）
          if (!scene.raw) await p.evaluate(() => { const cur = document.querySelector(".pane-cur"), y = scrollY; document.documentElement.classList.add("shoot"); scrollTo(0, 0); if (cur) cur.scrollTop = y; });
          // 版の時刻（.build）は作るたびに変わるので、画面のまま撮る場面でも隠す
          else await p.addStyleTag({ content: ".build { visibility: hidden !important; }" });
          // 絵は届くのに加えて decode まで待ち、2 コマ描かせてから撮る
          // clock の場面は時計を入れたので requestAnimationFrame も止まっている。コマは待たない（待つと止まったまま時間切れになる）
          await p.evaluate(async (fakeClock) => {
            await document.fonts.ready;
            await Promise.all([...document.images].map((i) => i.complete || new Promise((ok) => { i.onload = i.onerror = ok; })));
            await Promise.all([...document.images].map((i) => (i.currentSrc ? i.decode().catch(() => {}) : null)));
            if (!fakeClock) await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
          }, !!scene.clock);
          await expect(p).toHaveScreenshot(`${name}.png`, { fullPage: !scene.raw, timeout: 20000 }); // 画面のまま撮る場面は、文書が縦に送る形でも画面の大きさで
        }
        expect(errors, "コンソールのエラー").toEqual([]);
        expect(fc.fails, "外枠と送れる箱（test/lib/feel.mjs の FRAME）に合わない所（根の外の絵、ページの一番外側の送り、決めていない送れる箱）").toEqual([]);
        expect([...clipped], "選んでいる枠が角の丸い面の角で切れる所（端の行の角を面と同じ丸みにする。design-system.md の「一覧」）").toEqual([]);
        // 操作の後の DB（場面の dbAfter：[{ coll: コレクション, count: 文書の数, ops: 各文書の ops の op の並び }]）。偽の DB（mock-claude.js）の中身で確かめる
        for (const want of scene.dbAfter || []) {
          const docs = Object.entries(await p.evaluate(() => window.__MOCK_DB__())).filter(([k]) => k.startsWith(want.coll + "/") && !k.slice(want.coll.length + 1).includes("/")).map(([, v]) => v);
          expect(docs.length, `DB の ${want.coll} の文書の数`).toBe(want.count);
          if (want.ops) expect(docs.map((d) => d.ops.map((o) => `${o.op}:${o.at?.[1]?.id ?? ""}`)), `DB の ${want.coll} の ops`).toEqual(want.ops);
        }
        // 区画の決まり（zones.json）。今は合っていない決まり（known）は飛ばし、一覧を出す
        // ZONES_LOG=<ディレクトリ> を付けて回すと、測った値を場面ごとに <場面>.json に書き出す（決まりを決めるときに見る）
        if (process.env.ZONES_LOG) { mkdirSync(process.env.ZONES_LOG, { recursive: true }); writeFileSync(join(process.env.ZONES_LOG, `${name}.json`), JSON.stringify(shots, null, 1)); }
        const zc = checkZones(scene.id, app, size, shots);
        if (zc.known.length) console.log(`[区画 今は合っていない] ${name}\n  ${zc.known.join("\n  ")}`);
        expect(zc.fails, "区画の決まり（test/zones.json）に合わない所").toEqual([]);
        // 動きを減らす設定で撮るので、撮る時点で動きが残っていない（CSS の transition と animation、Web Animations）
        expect(await runningAnimations(p), "動きを減らす設定で残っている動き").toEqual([]);
      });
    }
  }
}

// 書いた動きの長さ: CSS の transition と animation、JS の element.animate の duration が --duration（200ms）以内
//  例外は作業の画面のフェードスルー：入る側の 210ms は、出ていく側の 90ms の後に始める（「210ms ease-out 90ms」の形のときだけ許す）
//  と、比較の面の視点の表で視点を替えたときの列の幅と棒の 300ms
//  一括登録の面の CSS（src/box/bulk.css）は見ない（撮り方の説明の、繰り返す指の動きの絵がある。前から外していた）
const dir = (d) => readdirSync(fileURLToPath(new URL(d, import.meta.url))).filter((f) => /\.(js|css)$/.test(f)).map((f) => `${d}${f}`);
//  element.animate は、keyframes を括弧の対応で読み飛ばしてオプションの duration を読む（数、トークン、定数の名前、オプションを入れた名前。test/lib/motion.mjs）。
//  読めない書き方も失敗にする
//  src/box/ の CSS（info.css、ident.css など）も見る。部品の土台 src/ds.css、src/ds-app.css と src/lib/ の部品（collapse.js など）も見る
const srcFiles = () => ["../src/box.html", "../src/ds.css", "../src/ds-app.css", ...dir("../src/lib/"), "../src/uc5/style.css", ...dir("../src/uc5/app/"), ...dir("../src/box/app/"), ...dir("../src/box/").filter((f) => !f.endsWith("/bulk.css"))];
test("動きの長さが --duration 以内", () => {
  const bad = [];
  for (const f of srcFiles()) {
    const src = read(f);
    for (const m of src.matchAll(/(?:transition|animation)\s*:\s*([^;{}"`]+)/g)) for (const t of m[1].replace(/\b210ms ease-out 90ms\b/g, "").replace(/\b(grid-template-columns|width) 300ms ease-out\b/g, "").matchAll(/(?<![\w-])(\d*\.?\d+)(ms|s)\b/g)) { const ms = +t[1] * (t[2] === "s" ? 1000 : 1); if (ms > 200) bad.push(`${f}: ${m[0].trim()}`); }
    for (const a of animateDurations(src)) if (a.ms == null || a.ms > 200) bad.push(`${f}:${a.at}: animate duration ${a.expr ?? "（書き方を読めない）"}${a.ms == null ? "（読めない）" : ` ${a.ms}ms`}`);
  }
  expect(bad).toEqual([]);
});

// 色はトークンから：
//  CSS と JS に色の値（#rgb、rgb()、hsl()）を直に書くのは、次のどれかだけ。ほかはトークン（src/tokens.css。明るい色と暗い色の両方の値を持つ）の var(--…) を使う
//  - アプリが決めるカスタムプロパティの定義（--spec-…、食材活用の .uc5 の --short など）。明るい色と暗い色で値を変える定義は、両方を書く（下で確かめる）
//  - 黒の半透明（rgb(0 0 0 / α)、rgba(0,0,0,α)）：ダイアログの後ろを暗くする面と影（デザインシステムの「部品」）
//  - 白（#fff）の、地の色がテーマで変わらない部品：とくいの札の文字（.sptag）、スイッチのつまみ（.toggle::after）、性別と色違いのアイコンの記号
test("色はトークンから", () => {
  const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)/g;
  const OK_FIXED = [/^rgba?\(\s*0[\s,]+0[\s,]+0\s*[/,]\s*[\d.]+\s*\)$/, /^#fff$/i];
  const FIXED_SEL = [/\.sptag\b/, /\.toggle::after\b/, /\.sx\b/];
  const bad = [];
  for (const f of new Set([...srcFiles(), ...dir("../src/box/"), "../src/catalog.html"])) { // 部品のカタログ
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
    // 宣言ごとに見る（{ … } の中の「名前: 値」）。選び方は、宣言の前の最後の「{」の手前から取る
    for (const m of src.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      const sel = m[1].trim().split(/[;\n]/).at(-1).trim();
      for (const d of m[2].split(";")) {
        const i = d.indexOf(":"); if (i < 0) continue;
        const prop = d.slice(0, i).trim(), cols = d.slice(i + 1).match(COLOR); if (!cols) continue;
        if (prop.startsWith("--")) continue; // カスタムプロパティの定義
        for (const c of cols) {
          if (OK_FIXED[0].test(c)) continue;
          if (OK_FIXED[1].test(c) && FIXED_SEL.some((re) => re.test(sel))) continue;
          const line = src.slice(0, m.index).split("\n").length;
          bad.push(`${f}:${line} ${sel} { ${prop}: ${c} }`);
        }
      }
    }
  }
  // 食材活用（src/uc5/style.css）の .uc5 の色のカスタムプロパティは、暗い色の 2 つの書き方（prefers-color-scheme と data-theme="dark"）の両方で書き直す
  const uc5 = read("../src/uc5/style.css"), names = (re) => new Set([...(uc5.match(re)?.[1] ?? "").matchAll(/(--[\w-]+)\s*:\s*#/g)].map((x) => x[1]));
  const light = names(/\.uc5\s*\{([^}]*)\}/), dark1 = names(/:root:not\(\[data-theme="light"\]\) \.uc5\s*\{([^}]*)\}/), dark2 = names(/:root\[data-theme="dark"\] \.uc5\s*\{([^}]*)\}/);
  for (const n of light) for (const [w, d] of [["prefers-color-scheme", dark1], ["data-theme=dark", dark2]]) if (!d.has(n)) bad.push(`src/uc5/style.css: ${n} の暗い色（${w}）が無い`);
  expect(bad).toEqual([]);
});

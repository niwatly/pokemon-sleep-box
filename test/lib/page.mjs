// 撮影の試験（test/app.spec.mjs）と表示の健全性（test/health.spec.mjs）が共通に使う部品。
//  - openApp：Artifact の閲覧画面の代わりに、公開時と同じ骨組みでページを包み、偽の window.claude（test/mock-claude.js）を差し込んで開く
//  - READY、IDLE、waitIdle：描き終え（html[data-state]）、計算が終わる（html[data-busy] が外れる）のを待つ
//  - SETTLED：IDLE に加えて、面を横に並べるページ（.panes）の横の位置が、見ている面（html[data-pane]）にそろっている（読み込み直しと「戻る」の後に待つ）
//  - measureAll、checkZones：区画の決まり（test/zones.json。無くてよい）を測って突き合わせる
//  - runningAnimations：いま動いている動き（動きを減らす設定で開いたので、撮る時点で残っていないはず）
// アプリだけの待ち方（裏の計算など）は、ページが html[data-busy] を付けて知らせる（試験の側に足さない）。data-busy を付けられない裏の計算（関数に包んだ別の区画の中など）は、
//  ページか test/mock-claude-app.js が window.__busy に「途中なら true」を返す関数を置けば、IDLE と SETTLED がそれも待つ（無くてよい）
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
// 偽の window.claude。アプリだけの真似（ページが使う能力の足し）は test/mock-claude-app.js に置けば、後に続けて差し込む（無くてよい。テンプレートの取り込み直しで上書きされない）
const mock = readFileSync(here("../mock-claude.js"), "utf8") + (existsSync(here("../mock-claude-app.js")) ? "\n" + readFileSync(here("../mock-claude-app.js"), "utf8") : "");
// 場面が app を書かなければ、apps.json の最初のアプリを開く
export const firstApp = Object.keys(JSON.parse(readFileSync(here("../../apps.json"), "utf8")))[0];
// ページが外から読むスクリプト（版を固定した CDN の URL）を、手元の同じ版で返す：test/routes.json（無くてよい。テンプレートの取り込み直しで上書きされない）に
//  { "<URL の glob>": "<repository の根からのパス>" } と書く（撮影がネットにつながらない環境でも、同じ中身で動かすため）
const routesFile = here("../routes.json");
const routes = existsSync(routesFile) ? Object.entries(JSON.parse(readFileSync(routesFile, "utf8"))).filter(([k]) => k !== "_") : [];

// 公開時の骨組み（Artifact ツールの説明にある head と reset）を真似る
const skeletonOf = (page) => `<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>${page}</body></html>`;

// Google Fonts は撮影の揺れの元になるので、同じ書体を npm の @fontsource から手元で配る
const require = createRequire(import.meta.url);
const fontDir = dirname(require.resolve("@fontsource/noto-sans-jp/package.json"));
const fontCss = ["400", "500", "700"].map((w) => readFileSync(join(fontDir, `${w}.css`), "utf8")).join("\n").replaceAll("./files/", "https://fonts.test/");
// SHOOT_FONT_DELAY=<ms>：書体のファイルの返事を遅らせる（重い機械で書体が遅れて届くのを再現し、撮影の揺れを探す）
const fontDelay = +process.env.SHOOT_FONT_DELAY || 0;

// ページと一緒に公開するファイル（Artifact ツールの files。データの JSON、写真など）の代わり。
// ふつうは distDir の同じパスのファイルを返す。場面の files に { "data.json": {...} } と書けばその中身、null と書けば 404 を返す。
// 場面の filesFrom に { "data/x.json": "test/fixtures/....json" } と書けば、そのファイルの中身を返す
const types = { ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".css": "text/css", ".js": "text/javascript" };
const serveFile = (scene, distDir, route) => {
  const path = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
  if (scene.filesFrom && path in scene.filesFrom) return route.fulfill({ path: here(`../../${scene.filesFrom[path]}`), contentType: types[extname(path)] || "application/json" });
  const over = scene.files && path in scene.files ? scene.files[path] : undefined;
  if (over === null) return route.fulfill({ status: 404, body: "" });
  if (over !== undefined) return route.fulfill({ contentType: types[extname(path)] || "application/json", body: typeof over === "string" ? over : JSON.stringify(over) });
  const f = join(distDir, path);
  return existsSync(f) ? route.fulfill({ path: f, contentType: types[extname(path)] }) : route.fulfill({ status: 404, body: "" });
};

// distRoot：dist/（正本のデータ。健全性）か test/.dist/（固定のデータ。撮影）。場面の app が、開くアプリ（<distRoot>/<app>/index.html）を決める。
// extra：偽の window.claude の後に足す JS。返す値：ページのエラー（pageerror と console の error）を溜める配列
export async function openApp(p, scene, { distRoot, theme = "light", size = { width: 390, height: 720 }, extra = "" }) {
  const distDir = join(distRoot, scene.app || firstApp);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  // 読み込みの失敗を確かめる場面（files に null）では、404 のコンソールのエラーは意図したもの
  const expect404 = Object.values(scene.files || {}).includes(null);
  p.on("console", (m) => { if (m.type() === "error" && !(expect404 && m.text().includes("404"))) errors.push(m.text()); });
  await p.setViewportSize(size);
  // 動きを減らす設定で開く（撮る時点で動きが残らないように）
  await p.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await p.route("https://fonts.googleapis.com/**", (r) => r.fulfill({ contentType: "text/css", body: fontCss }));
  await p.route("https://fonts.test/**", async (r) => { if (fontDelay) await new Promise((ok) => setTimeout(ok, fontDelay)); await r.fulfill({ path: join(fontDir, "files", new URL(r.request().url()).pathname.slice(1)) }); });
  for (const [glob, file] of routes) await p.route(glob, (r) => r.fulfill({ contentType: types[extname(file)] || "text/javascript", path: here(`../../${file}`) }));
  const page = readFileSync(join(distDir, "index.html"), "utf8");
  await p.route("https://app.test/**", (r) => (new URL(r.request().url()).pathname === "/" ? r.fulfill({ contentType: "text/html", body: skeletonOf(page) }) : serveFile(scene, distDir, r)));
  await p.addInitScript(`window.__SCENE__ = ${JSON.stringify(scene)};\n${mock}\n${extra}`);
  return errors;
}

// 描き終えた（html[data-state] が ready、signed-out、error のどれか）うえで、計算が終わる（html[data-busy] が外れる）のを待つ
export const READY = () => ["ready", "signed-out", "error"].includes(document.documentElement.dataset.state);
export const IDLE = () => ["ready", "signed-out", "error"].includes(document.documentElement.dataset.state) && !document.documentElement.dataset.busy && !window.__busy?.();
export const waitIdle = (p, timeout) => p.waitForFunction(IDLE, null, timeout ? { timeout } : {});
// IDLE に加えて、面を横に並べるページ（design-system.md の「レイアウト」。外側が .panes、面は #<名前>-pane か .<名前>-pane）の横の位置が、
//  見ている面（html[data-pane]）の位置にそろっている。固定の時間を待つ代わりに、読み込み直し（act.reload）と「戻る」（act.back）の後に待つ。
//  1 枚ずつ見える幅（720px 未満）だけで比べる（2 枚・3 枚が並ぶ幅は、手前の面から並べるので位置が面の左端と違う）。面を並べないページは IDLE と同じ
export const SETTLED = () => {
  const d = document.documentElement;
  if (!["ready", "signed-out", "error"].includes(d.dataset.state) || d.dataset.busy || window.__busy?.()) return false;
  const panes = document.querySelector(".panes"), n = d.dataset.pane;
  const el = n && (document.getElementById(`${n}-pane`) || document.querySelector(`.${CSS.escape(n)}-pane`));
  // 1 枚ずつの幅で文書が縦に送る形（html.docscroll）は、面の並びを送らず、横の位置を --sx に持つ
  const x = d.classList.contains("docscroll") && !d.classList.contains("shoot") ? parseFloat(panes?.style.getPropertyValue("--sx")) || 0 : panes?.scrollLeft;
  return innerWidth >= 720 || !panes || !el || !el.offsetWidth || Math.abs(x - el.offsetLeft) < 1;
};

// 区画の決まり（test/zones.json。無くてよい。設計書「検証」の区画の表と 1 対 1 にそろえる）。形は zones.json の "_" に書く：
//  screens の 1 つが 1 つの画面（id、title、app：どのアプリの場面で測るか（既定は apps.json の最初）、host：ページの側でこれが合うときだけ測る、
//  when：これが合うときだけ画面が出ているとみなす、states：[名前, 選び方] を上から見て最初に合ったものがその時点の状態（どれにも合わなければ default）、
//  overflow：文書とこれらの要素が横にはみ出していないか、known：今は合っていない決まり [{ check, scenes?, sizes?, why }]）。
//  zones の 1 つが 1 つの区画（name、sel：選び方（最初に合った要素。each なら全部）、height：数か { eq|min|max }（値は数か "vh-56"）、
//  fits：縦にスクロールしない、above：最初の画面に見えている（true か寸法の配列）、steady：操作の前後で位置と高さが変わらない（"h" は高さだけ、"state" は同じ状態の間だけ）、
//  in：決まりが効く状態、sizes：効く寸法、required：画面を測れたのに区画が無ければ失敗（true はいつも、配列はその状態のときだけ））。
// 位置は面（.pane）の中の縦の位置で、面が無ければ画面の上から
const zonesFile = here("../zones.json");
const zoneDefs = existsSync(zonesFile) ? JSON.parse(readFileSync(zonesFile, "utf8")).screens : [];
const appOf = (s) => s.app || firstApp;
//  選び方（when、states、区画の sel）が誤っていて例外になれば、捨てずに返す（measureAll が { error } にし、checkZones が失敗に出す）
const MEASURE = (scr) => {
  if (scr.when && !document.querySelector(scr.when)) return null;
  const state = (scr.states || []).find(([, sel]) => document.querySelector(sel))?.[0] ?? "default";
  // 1 枚ずつの幅で文書が縦に送る形（html.docscroll）では、面の外（上に貼り付く帯など）は画面の中の位置で測る
  const doc = document.documentElement.classList.contains("docscroll") && !document.documentElement.classList.contains("shoot");
  const place = (e) => { const r = e.getBoundingClientRect(), sc = e.closest(".pane"); return { top: Math.round(r.top + (sc ? sc.scrollTop - sc.getBoundingClientRect().top : doc ? 0 : scrollY)), h: Math.round(r.height) }; };
  const zones = {}, missing = [], bad = [];
  for (const z of scr.zones) {
    let els;
    try { els = [...document.querySelectorAll(z.sel)].filter((e) => e.getBoundingClientRect().height); } catch (e) { bad.push(`${z.name}（${z.sel}）：${e.message}`); continue; }
    if (!els.length) { missing.push(z.name); continue; }
    const b = place(els[0]);
    if (z.each) b.hs = [...new Set(els.map((e) => place(e).h))].sort((x, y) => x - y);
    if (z.fits) b.scroll = els[0].scrollHeight - els[0].clientHeight;
    zones[z.name] = b;
  }
  const d = document.documentElement, over = { "文書": d.scrollWidth - d.clientWidth };
  for (const sel of scr.overflow || []) for (const e of document.querySelectorAll(sel)) if (e.getBoundingClientRect().height) over[sel] = Math.max(over[sel] ?? 0, e.scrollWidth - e.clientWidth);
  return { state, vh: innerHeight, zones, missing, bad, over };
};
// いまの時点の、そのアプリの全部の画面を測る（測る前に、書体が届くのと、動きが終わるのを待つ）。
// 書体（Noto Sans JP）は文字の範囲ごとのファイルに分かれ、新しい文字を描いたときに読み込まれる。届くまでは代わりの書体で描かれ、行の高さが 1〜3px 違う。
//  レイアウトを確定させて読み込みを始めさせてから待つ
export async function measureAll(p, app = firstApp, defs = zoneDefs) {
  const out = {};
  if (!defs.some((s) => appOf(s) === app)) return out;
  await p.evaluate(async () => { void document.body.offsetHeight; await document.fonts.ready; }).catch(() => {});
  for (const scr of defs.filter((s) => appOf(s) === app)) {
    if (scr.host && !(await p.locator(scr.host).count())) continue;
    await p.evaluate(() => Promise.race([Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))), new Promise((ok) => setTimeout(ok, 1000))])).catch(() => {});
    // 測れないとき（選び方の例外）は、黙って捨てずに { error } を置く（checkZones が失敗に出す）。ページが閉じたなどの例外も同じ
    const m = await p.evaluate(MEASURE, scr).catch((e) => ({ error: String(e?.message || e).split("\n")[0] }));
    if (m) out[scr.id] = m;
  }
  return out;
}
// 測った値（shots：[{ act: 操作, m: measureAll の値 }]）を決まりと突き合わせる。known（今は合っていない）に当たるものは別の一覧に分ける。
//  steady（操作で動かない）は、同じ中身の上で操作を重ねる撮影の場面だけで確かめる（健全性の確かめは中身を替えながら測るなら { steady: false }）
//  defs：画面の定義（既定は zones.json。test/zones-check.test.mjs が小さな定義で試す）
export function checkZones(sceneId, app, size, shots, { steady = true, defs = zoneDefs } = {}) {
  const sz = `${size.width}x${size.height}`, fails = [], known = [];
  const val = (v, vh) => (typeof v === "number" ? v : v === "vh" ? vh : +String(v).replace(/^vh([+-]\d+)$/, (_, n) => vh + +n));
  for (const scr of defs.filter((s) => appOf(s) === app)) {
    const all = shots.filter((x) => x.m[scr.id]).map((x) => ({ act: x.act, ...x.m[scr.id] }));
    // 測れなかった時点（MEASURE の例外）と、選び方の例外の区画は、決まりに関わらず失敗（known でも飛ばさない）
    for (const m of all) if (m.error) fails.push(`${scr.title}：操作 ${m.act} の後に測れない（${m.error}）`);
    for (const m of all) for (const b of m.bad || []) fails.push(`${scr.title}／${b}`);
    const ms = all.filter((m) => !m.error);
    if (!ms.length) continue;
    const add = (z, check, msg) => {
      const k = (z?.known || scr.known || []).find((k) => k.check === check && (!k.scenes || k.scenes.includes(sceneId)) && (!k.sizes || k.sizes.includes(sz)));
      (k ? known : fails).push(`${scr.title}／${z ? z.name : "画面"}：${msg}${k ? `（${k.why}）` : ""}`);
    };
    for (const z of scr.zones) {
      if (z.sizes && !z.sizes.includes(sz)) continue;
      // required：画面を測れたのに区画が無い（選び方が当たらない）。true はいつも、配列はその状態のときだけ
      if (z.required) for (const m of ms) if ((m.missing || []).includes(z.name) && (z.required === true || z.required.includes(m.state))) add(z, "required", `操作 ${m.act} の後に区画が無い（選び方 ${z.sel} が当たらない。状態 ${m.state}）`);
      const at = ms.filter((m) => m.zones[z.name] && (!z.in || z.in.includes(m.state)));
      if (z.height != null) {
        const r = typeof z.height === "object" ? z.height : { eq: z.height };
        for (const m of at) for (const h of m.zones[z.name].hs || [m.zones[z.name].h]) {
          const bad = (r.eq != null && h !== val(r.eq, m.vh)) || (r.min != null && h < val(r.min, m.vh)) || (r.max != null && h > val(r.max, m.vh));
          if (bad) add(z, "height", `操作 ${m.act} の後の高さ ${h}px（決まり ${JSON.stringify(r)}${typeof (r.eq ?? r.min ?? r.max) === "string" ? `、画面の高さ ${m.vh}px` : ""}）`);
        }
      }
      // above：最初の画面に見えている（面を縦に送らずに、下の端が画面の高さの中に入る）
      if (z.above && (z.above === true || z.above.includes(sz))) for (const m of at) { const b = m.zones[z.name]; if (b.top + b.h > m.vh) add(z, "above", `操作 ${m.act} の後の下の端 ${b.top + b.h}px が最初の画面（${m.vh}px）からはみ出す`); }
      if (z.fits) for (const m of at) if (m.zones[z.name].scroll > 0) add(z, "fits", `操作 ${m.act} の後に縦に ${m.zones[z.name].scroll}px スクロールする（決まり：スクロールしない）`);
      if (z.steady && steady) {
        // "state" は同じ状態の間だけで比べる
        for (const st of z.steady === "state" ? [...new Set(at.map((m) => m.state))] : [null]) {
          const seen = new Map();
          for (const m of at.filter((m) => st == null || m.state === st)) { const b = m.zones[z.name], k = JSON.stringify(z.steady === "h" ? { h: b.h } : { top: b.top, h: b.h }); if (!seen.has(k)) seen.set(k, m.act); }
          if (seen.size > 1) add(z, "steady", `操作で${z.steady === "h" ? "高さ" : "位置と高さ"}が変わる${st == null ? "" : `（状態 ${st} の間）`}（${[...seen].map(([k, a]) => `${a} の後 ${k}`).join("、")}）`);
        }
      }
    }
    // 横のはみ出し：撮影の場面は最後の時点で、健全性の確かめは測った時点ごとに
    for (const m of steady ? [ms.at(-1)] : ms) for (const [k, v] of Object.entries(m.over)) if (v > 0) add(null, "overflow", `${steady ? "" : `操作 ${m.act} の後に`}${k}が横に ${v}px はみ出す`);
  }
  return { fails, known };
}

// 動きを減らす設定で開いたので、いまの時点で動き（CSS の transition と animation、Web Animations）が 1 つも残っていない
export const runningAnimations = (p) => p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName || a.transitionProperty || a.id || "animate")).catch(() => []);
// 横のはみ出し（文書が画面より広い）
export const overflowX = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// 選んでいる・いま見ている枠が、角を丸めて切り取る祖先の角で切れていないか（デザインシステムの「一覧」「一覧の行」：角の丸い面に行を並べるときは、端の行の角を面と同じ丸みにする）。
//  枠を持つ要素：aria-current="true"、aria-selected="true"、.on、.cur のもの、と枠の色が --act のもの（border か内側の box-shadow）のうち、見える枠（透明でない色の border か box-shadow）を描くもの。
//  祖先のうち、はみ出しを切り（overflow が visible でない）、角の丸み（border-radius）を持つものについて、要素がその角に接している（祖先の内側の辺から 1px 以内で、その角の 2 辺に沿う）のに、
//  要素の同じ角の丸みが祖先の内側の丸みより小さければ、その角で枠が切れて見える。見つけた所を文で返す（無ければ空の配列）。
//  誤検知を減らすための絞り込み：
//   - .on と .cur は広く当たる（見えている面の印など）。枠の色が透明（場所を取るだけの border: 1px solid transparent など）なら枠を描かないとみなして外す
//   - スクロールする祖先（overflow が auto か scroll）では、要素が中身の端（最初の行の上の角、最後の行の下の角）にあるときだけを見る。
//     途中の行が送った位置でたまたま見えている端に重なっても、それは送る途中の見え方で、端の行の角の決まりの外なので数えない
//  見逃す形：外側の box-shadow（祖先の切り取りの外に描くので、角でなく辺で切れる）、outline（同じく外に描く。フォーカスの枠）、
//   ::before と ::after で描いた枠（擬似要素は querySelectorAll に入らない）、背景の色や画像だけで示す選び方、--act 以外の色の枠で印の class も持たないもの
export const CLIPPED_FRAMES = () => {
  const act = (() => { const s = document.createElement("i"); s.style.color = "var(--act)"; s.style.display = "none"; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); return c; })();
  const rad = (v, w, h) => { const n = parseFloat(v) || 0; return Math.min(/%$/.test(String(v).split(" ")[0]) ? (n / 100) * Math.min(w, h) : n, w / 2, h / 2); };
  const name = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${[...e.classList].map((c) => `.${c}`).join("")}${e.dataset.id ? `[data-id="${e.dataset.id}"]` : ""}`;
  const out = [];
  for (const e of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(e);
    const bw = ["Top", "Right", "Bottom", "Left"].map((k) => parseFloat(cs[`border${k}Width`]) || 0);
    const clear = (c) => c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c);
    const border = bw.some((w) => w > 0) && cs.borderStyle !== "none" && !["Top", "Right", "Bottom", "Left"].every((k, i) => bw[i] === 0 || clear(cs[`border${k}Color`]));
    const shadow = cs.boxShadow !== "none" && !cs.boxShadow.split(/,(?![^(]*\))/).every((l) => /^\s*(rgba\([^)]*,\s*0\)|transparent)/.test(l));
    if (!border && !shadow) continue;
    const marked = e.matches('[aria-current="true"], [aria-selected="true"], .on, .cur') || (shadow && /inset/.test(cs.boxShadow) && cs.boxShadow.includes(act)) || (border && [cs.borderTopColor, cs.borderLeftColor].includes(act));
    if (!marked) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || cs.visibility === "hidden") continue;
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const as = getComputedStyle(a);
      if (as.overflowX === "visible" && as.overflowY === "visible") continue;
      const ar = a.getBoundingClientRect();
      const ab = ["Top", "Right", "Bottom", "Left"].map((k) => parseFloat(as[`border${k}Width`]) || 0);
      const inner = { top: ar.top + ab[0], right: ar.right - ab[1], bottom: ar.bottom - ab[2], left: ar.left + ab[3] };
      const near = (x, y) => Math.abs(x - y) <= 1;
      // スクロールする祖先では、中身の端にある辺だけを角に接するとみなす（中身の座標で、上の端は 0、下の端は scrollHeight）
      const scrolls = /auto|scroll/.test(as.overflowY + as.overflowX);
      const atEdge = (side) => !scrolls || ({
        top: near(r.top - inner.top + a.scrollTop, 0),
        bottom: near(r.bottom - inner.top + a.scrollTop, a.scrollHeight),
        left: near(r.left - inner.left + a.scrollLeft, 0),
        right: near(r.right - inner.left + a.scrollLeft, a.scrollWidth),
      })[side];
      for (const [k, v, h] of [["TopLeft", "top", "left"], ["TopRight", "top", "right"], ["BottomRight", "bottom", "right"], ["BottomLeft", "bottom", "left"]]) {
        const ra = rad(as[`border${k}Radius`], ar.width, ar.height) - Math.max(ab[v === "top" ? 0 : 2], ab[h === "left" ? 3 : 1]);
        if (ra < 2 || !near(r[v], inner[v]) || !near(r[h], inner[h]) || !atEdge(v) || !atEdge(h)) continue;
        const re = rad(cs[`border${k}Radius`], r.width, r.height);
        if (re + 0.5 < ra) out.push(`${name(e)} の${{ TopLeft: "左上", TopRight: "右上", BottomRight: "右下", BottomLeft: "左下" }[k]}の角（丸み ${re}px）が、祖先 ${name(a)} の角（内側の丸み ${ra}px）で切れる`);
      }
    }
  }
  return out;
};
export const clippedFrames = (p) => p.evaluate(CLIPPED_FRAMES).catch((e) => [`測れない（${String(e?.message || e).split("\n")[0]}）`]);

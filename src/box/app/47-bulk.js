// ボックス 47-bulk.js：動画・画像で更新の面（要件 docs/notes/bulk-register-req.md、モジュール docs/notes/video-intake-modules.md、見本 docs/design-stage/11-bulk-confirm/）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。CSS は src/box/bulk.css（.bu の中だけに効く）。
// 画像（スクリーンショット）からも同じ流れで読む（2026-11-16 backlog 01。利用者「内部処理は積極的に動画の一括更新と揃えたい」）。違うのは画面の取り出し（M1）だけで、
//  画像は 1 枚ずつ画面として渡し（buImgFrames）、4 枚ずつ並べて（buImgTiles）同じ読み取り（buRead）、照合（buDecide）、確かめる段、更新する（buSave）、読み取りの記録に流す。
//  画像は画面に組の番号 pair（選んだ順に 2 枚ずつ）を付けて渡すが、照合（engine.js の toRecords）は上と下を値で対にする（選んだ順は当てにしない。2026-11-16）
// 1 つの面に 3 つの状態を持つ（排他）：before（撮り方と動画・画像を選ぶ）、busy（切り出し → 読み取り → 照合）、done（集計、更新する、個体の一覧）。
//  M1 切り出し：0.1 秒ごとにコマを受け取り、同じ中身が 2 コマ以上続いた組の絵を取る（PoC 版 19）。コマは、再生せずにデコーダ（WebCodecs。lib/frames.js）で取り出す。
//     使えない端末では、動画を 1 倍（やり直しは 0.5 倍）で再生して受け取る（2026-11-08 R9。試し docs/poc/07-webcodecs/）
//  M2 読み取り：4 画面を 2×2 に並べた 1 枚を、1 回に 4 枚までページの Claude に渡し、見えている文字と絵をそのまま報告させる
//  M3 決める：lib/engine.js（src/lib/intake/engine.js）が個体に束ね、種族を決め、ボックスと照らして新規、更新候補、更新に分ける
//  M4 確かめる：ゲームの個体の画面の並びのカード。「更新する」で変更の束を DB に書き（lib/writeback.js の queue）、ボックスに重ねて出す
// 正本（GitHub）への保存は 1 日 1 回の予定のタスク（docs/writeback-runbook.md）。それまでは一覧の札に「反映待ち」の印
// 切り出しの決まりと値（見る間隔、変わり目、同じ画面とみなす差）は lib/cut.js（src/lib/intake/cut.js）が持つ
const BU_PER = 4, BU_PARALLEL = 2;
const BU_LOCK = [10, 25, 50, 70, 80]; // サブスキルの開放レベル（docs/spec/individual-stats.md）
// サブスキルの等級（金 1・銀 2・白 3）。正本は docs/spec/individual-stats.md の「サブスキルの等級」（2026-11-07 利用者が確認）
const BU_TIER = { "きのみの数S": 1, "おてつだいボーナス": 1, "睡眠EXPボーナス": 1, "げんき回復ボーナス": 1, "ゆめのかけらボーナス": 1, "リサーチEXPボーナス": 1, "スキルレベルアップM": 1,
  "おてつだいスピードM": 2, "食材確率アップM": 2, "スキル確率アップM": 2, "スキルレベルアップS": 2, "最大所持数アップM": 2, "最大所持数アップL": 2,
  "おてつだいスピードS": 3, "食材確率アップS": 3, "スキル確率アップS": 3, "最大所持数アップS": 3 };
const bu = { view: "before", rate: 1, items: [], off: new Set(), skip: new Set(), show: new Set(), rows: new Set(), pv: null, shots: [], dialog: false, saved: null, focus: null, prog: null, error: null, failed: 0, seconds: 0, use: null, prevMed: null, prevRate: null };
let BU_E = null, BU_DEX = null, BU_READ = null, BU_BATCH = null, buSample = undefined, buVideo = null, buFrames = [], buTiles = [], buGroups = [], buScreens = [], buBatches = [];

// 部品を読む（初めて開くときだけ）。engine.js は window.ENGINE を置く（build が足す）
async function buDeps() {
  if (!BU_E) {
    await new Promise((ok, ng) => { const s = document.createElement("script"); s.src = "lib/engine.js"; s.onload = ok; s.onerror = () => ng(new Error("lib/engine.js")); document.head.append(s); });
    BU_E = window.ENGINE;
  }
  BU_READ ??= await import("./lib/read.js");
  BU_BATCH ??= await import("./lib/batch.js"); // 断られたときの待ち方、記録の分け方（src/lib/intake/batch.js。node --test で試す）
  // 食材の個数の札を見本で読む部品と見本（2026-11-08。読めないときは LLM の読みを使うので、読み込めなくても止めない）
  if (!BU_TAGS) { BU_TAGS = await import("./lib/tags.js").catch(() => null); BU_TAGT = await fetch("lib/tag-templates.json").then((r) => r.ok ? r.json() : null).then((j) => j?.digits || null, () => null); }
  // 鍵の枠の食材の絵を照らす見本（食材の絵。2026-11-21。読めなければ照らさず、今までどおり LLM の名前と札の数で決める）
  if (BU_TAGS?.ingRefs && !BU_TAGR) BU_TAGR = await BU_TAGS.ingRefs(Object.entries(U.INGREDIENT_JA).map(([k, ja]) => [ja, imgUrl(`ing/${k}.webp`)])).catch(() => null);
  if (!BU_DEX) { const r = await fetch("lib/dex.json"); if (!r.ok) throw new Error(`lib/dex.json: ${r.status}`); BU_DEX = await r.json(); }
  // 色違いを読む見本（種族のふつうと色違いの絵の色の代表。2026-12-04 backlog 21）。読めなければ色違いを決めない（null）
  if (BU_DEX && !BU_DEX.shiny_pal) BU_DEX.shiny_pal = await fetch("lib/shiny-pal.json").then((r) => (r.ok ? r.json() : null), () => null);
  if (buSample === undefined) {
    // テスト（test/mock-claude.js）は読み取りの結果（画面ごとの JSON）を __BULK__ に置き、切り出しと読み取りを飛ばす
    // （個別登録の場面は、一括登録の結果を置いたうえで、画像の読み取りに偽の Claude を使う。2026-11-09 から __BULK__ があっても sample を取る）
    buSample = await within(window.claude.use("sample"), 5000).catch(() => null);
    if (buSample) { const lim = await buSample.limits().catch(() => null); if (!lim?.images) buSample = null; else bu.maxImages = Math.min(4, lim.images.maxCount || 4); }
  }
  // 前回の読み取り結果（intake/last-<端末>）が残っていて、まだ更新に使っていなければ、そこから続けられるようにする（R8 の小さい形。2026-11-08 利用者
  //  「個体選別中にスリープ挟んだら読み込み結果消えた」。Android の Chrome は、画面が消えている間にページを捨てて開き直すことがある）
  if (bu.resume === undefined) {
    bu.resume = null;
    // ボックスの DB の準備（WB）を待たずに、DB を直接取る（WB がまだ無いと、残っている結果を見落とした）
    const cdb = await within(window.claude.use("db"), 5000).catch(() => null);
    const d = cdb ? await within(cdb.doc(`intake/last-${buDev()}`).get(), 5000).catch(() => null) : null;
    let v = d?.exists ? d.data() : null;
    // 長い動画の画面の中身は、別の文書（intake/last-<端末>-1、-2…）に分けて残している（buLog）。あれば戻して、続きから使えるようにする
    if (v?.parts > 0 && cdb) {
      const ps = await Promise.all(Array.from({ length: v.parts }, (_, k) => within(cdb.doc(`intake/last-${buDev()}-${k + 1}`).get(), 5000).then((x) => (x?.exists ? x.data() : null), () => null)));
      v = BU_BATCH.joinParts(v, ps);
    }
    buPrev(v);
    if (v && !v.saved_at && Array.isArray(v.screens) && v.screens.length && v.screens.some((x) => x.ingredients || x.subskills) && Date.now() - Date.parse(v.at) < 7 * 864e5) bu.resume = { at: v.at, n: v.screens.length, seconds: v.seconds || 0, screens: v.screens, shots: Array.isArray(v.shots) ? v.shots : [], src: v.src || "video", failed: v.failed_batches || 0 };
  }
}
// 作業の画面を開いたときに呼ばれる（05-navstate.js の openWork。2026-11-16 backlog 11。前は横並びの 2 枚目の面）。
//  閉じても bu は消さないので、読み取り中や確かめる段で閉じて開き直すと、同じ段から続く
function openBulk() {
  renderBulk();
  buDeps().then(() => { renderBulk(); if (window.__BULK__ && bu.view === "before") buDecide(window.__BULK__.screens, window.__BULK__.seconds || 0); }, (e) => { bu.error = String(e?.message || e); renderBulk(); });
}

// ボックスの個体を、読み取りと同じ形の写しにする（照合の相手）
const buBox = () => data.db.pokemon.map((p) => ({ id: p.id, verified: !!p.verified, nickname: p.nickname, species: p.species_ja, level: p.level, candy: p.candy ?? null, nature: p.nature,
  main_skill: p.main_skill?.name ?? null, skill_level: p.main_skill?.level ?? null, subskills: (p.subskills || []).map((s) => s.name ?? null),
  ingredients: (p.ingredients || []).map((i) => i.key ? [U.INGREDIENT_JA[i.key] || i.key, i.count] : null), exp: p.exp_to_next ?? null, sleep: p.sleep_together_minutes ?? null, sp: p.screen?.sp ?? null, caught: p.caught_at ?? null, field: p.caught_field ?? null, gender: p.gender ?? null, shiny: p.shiny ?? null }));
const BU_KEY_OF = () => Object.fromEntries(Object.entries(U.INGREDIENT_JA).map(([k, v]) => [v, k]));

// 各段の時刻の記録（読み取りの記録 intake/last-<端末> に入れる。止まった所を後から調べるため。2026-11-08 利用者「進捗止まるが、別ページ行って戻ってくると再開したり」）
const BU_T0 = performance.now();
const buSec = () => +((performance.now() - BU_T0) / 1000).toFixed(2);
const buTrace = (ev, note = "") => { if (bu.trace && bu.trace.length < 400) bu.trace.push([buSec(), ev, note, document.visibilityState]); };
document.addEventListener("visibilitychange", () => { if (bu.view === "busy") buTrace(document.hidden ? "前面から外れた" : "前面に戻った", bu.prog?.step || ""); });

// canvas を JPEG にする
const buJpeg = (c) => new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));

// ── M1 切り出し ──
let buWake = null, buHold = 0;
// 裏に回るとブラウザが画面の点灯を手放すので、手放された知らせで持ち直せるようにする
const buLock = async () => { try { if (!buWake && navigator.wakeLock) { buWake = await navigator.wakeLock.request("screen"); buWake.addEventListener("release", () => { buWake = null; }, { once: true }); } } catch { buWake = null; } };
const buHoldScreen = async () => { buHold++; await buLock(); };
const buRelease = () => { buHold = Math.max(0, buHold - 1); if (!buHold && buWake) { buWake.release().catch(() => {}); buWake = null; } };
// ブラウザは、ページが前面にない間、動画の再生と処理を止める。前面に戻ったら画面を点けたままにし直し、再生を続ける
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !buHold) return;
  buLock();
  if (buVideo && buVideo.paused && !buVideo.ended && bu.prog?.step === "cut" && bu.cutBy === "play") buVideo.play().catch(() => {});
});
// ファイルを選ぶ画面を開く（動画、画像、確かめる段の画像で読み直すで共通）。onFiles は選んだファイルの配列を受け取る
function buPickFiles(accept, multiple, onFiles, onNoPicker) {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = accept; inp.multiple = multiple;
  inp.addEventListener("change", () => { const fs2 = [...inp.files]; if (fs2.length) onFiles(fs2); }, { once: true });
  // Android の Claude アプリの閲覧画面は、ファイルを選ぶ画面を開かずに、すぐ取り消し（cancel）を返す（2026-11-08、試し docs/poc/06-android-picker。
  //  押して 2〜23ms）。人が取り消すには 0.5 秒より長くかかるので、それより早い取り消しは「この画面では選べない」とみて、Chrome で開くよう案内する
  const t0 = performance.now();
  inp.addEventListener("cancel", () => { if (performance.now() - t0 < 500) { bu.noPicker = true; onNoPicker?.(); renderBulk(); } }, { once: true });
  inp.click();
}
const buPick = () => buPickFiles("video/*", false, (fs2) => buStart(fs2[0]));
const buPickImages = () => buPickFiles("image/*", true, (fs2) => buStartImages(fs2));
async function buStart(file, rate = 1) {
  bu.src = "video";
  bu.resume = null; bu.trace = []; bu.stats = { dec: {}, cut: {} }; bu.use = null; bu.cutRedo = false; bu.cutT0 = null; buTrace("選んだ", `${(file.size / 1e6).toFixed(1)}MB ${file.type}`);
  buLive(true);
  bu.file = file; bu.rate = rate; bu.error = null; bu.view = "busy"; bu.prog = { step: "load" }; bu.off.clear(); bu.skip.clear(); bu.saved = null;
  renderBulk();
  await buHoldScreen();
  try {
    bu.seconds = 0;
    await buCut();
    buTrace("切り出し済み", `${buFrames.length} 枚（${bu.cutBy}）`);
    await buRead();
    buTrace("読み取り済み", `${buScreens.length} 画面`);
    buLog();
    buDecide(buScreens, bu.seconds);
  } catch (e) { bu.error = String(e?.message || e); bu.view = "before"; renderBulk(); }
  finally { buRelease(); buLive(false); }
}
// 画像（スクリーンショット）から読む。動画の buStart と同じ段を通り、切り出し（buCut）の代わりに画像を画面にする（buImgFrames、buImgTiles）
const BU_IMG_MAX = 20; // 一度に選べる画像（10 体分）。数体を想定し、利用枠を一度に使いすぎない
async function buStartImages(files) {
  if (files.length > BU_IMG_MAX) { bu.error = `画像は ${BU_IMG_MAX} 枚（${BU_IMG_MAX / 2} 体）まで選んでください`; renderBulk(); return; }
  bu.src = "image"; bu.resume = null; bu.trace = []; bu.stats = null; bu.use = null; bu.cutRedo = false; bu.cutT0 = null; bu.cutBy = "image"; buTrace("選んだ", `画像 ${files.length} 枚`);
  buLive(true);
  bu.file = null; bu.rate = 1; bu.error = null; bu.shotErr = null; bu.view = "busy"; bu.prog = { step: "load" }; bu.off.clear(); bu.skip.clear(); bu.saved = null;
  busyOn("bulk"); // 撮影は、読み終えて確かめる段を描くまで待つ
  renderBulk();
  await buHoldScreen();
  try {
    bu.seconds = 0;
    await buDeps();
    if (!buSample) throw new Error("この画面ではページの Claude を呼べないので、画像を読めません");
    buFrames = await buImgFrames(files); buTiles = buImgTiles(buFrames); buGroups = [];
    buTrace("画像を画面にした", `${buFrames.length} 枚`);
    await buRead();
    buTrace("読み取り済み", `${buScreens.length} 画面`);
    buLog();
    buDecide(buScreens, 0);
  } catch (e) { bu.error = String(e?.message || e); bu.view = "before"; renderBulk(); }
  finally { buRelease(); buLive(false); busyOff("bulk"); }
}
// デコーダで取り出す形を先に試し、使えなければ（形式に対応しない、途中で失敗した）再生して読む形でやり直す
let BU_FR = null, BU_CUT = null, BU_TAGS = null, BU_TAGT = null, BU_TAGR = null;
async function buCut() {
  BU_CUT ??= await import("./lib/cut.js");
  // 0.5 倍でやり直すのは、再生の形で読んだ後だけ。そのときは再生の形のまま読み直す
  if (bu.rate === 1) try {
    BU_FR ??= await import("./lib/frames.js");
    bu.cutBy = "decode";
    await buCutWith(async (onSample) => { await BU_FR.decodeFrames(bu.file, { step: BU_CUT.CUT.STEP_DECODE, stats: bu.stats.dec, onInfo: (i) => { bu.seconds = i.duration; bu.prog.dur = i.duration; bu.cutT0 = buSec(); renderBulkProg(); buTrace("箱を解いた", `${i.codec} ${i.width}×${i.height} ${i.duration.toFixed(1)} 秒`); }, onFrame: (f, t) => onSample(f, t) }); });
    return;
  } catch (e) {
    console.warn("デコーダで取り出せなかったので、再生して読む", e); buTrace("デコーダの失敗", String(e?.message || e));
    // 途中まで進んでから失敗したときだけ、切り出しの行で言う（0 秒から戻って見えるので。始めから使えない形式なら、何も言わずに再生の形で読む）
    if (bu.prog?.at > 0) { bu.cutRedo = true; renderBulkProg(); }
  }
  bu.cutBy = "play";
  await buLoadVideo();
  bu.cutT0 = buSec();
  await buCutWith(BU_CUT.playFeed(buVideo, { rate: bu.rate }));
}
// 再生の形だけが使う動画の要素を読む（デコーダの形は使わない。iPhone で、要素の読み込みが画面を切り替えるまで始まらず、進みが止まって見えた。2026-11-08）
async function buLoadVideo() {
  if (!buVideo) { buVideo = document.createElement("video"); buVideo.muted = true; buVideo.playsInline = true; buVideo.setAttribute("playsinline", ""); buVideo.preload = "auto"; }
  if (buVideo.src) URL.revokeObjectURL(buVideo.src);
  buVideo.src = URL.createObjectURL(bu.file);
  await new Promise((ok, ng) => { buVideo.onloadedmetadata = ok; buVideo.onerror = () => ng(new Error("動画を読めませんでした")); buVideo.load(); });
  bu.seconds = buVideo.duration;
  buTrace("動画の要素を読んだ", `${bu.seconds.toFixed(1)} 秒`);
}
// コマの出どころ（feed）から受け取ったコマを、画面ごとに 1 枚ずつ切り出す（lib/cut.js。切り出しの試験 test/cut/ と同じ部品）
async function buCutWith(feed) {
  buFrames = []; buTiles = []; buGroups = [];
  bu.prog = { step: "cut", at: 0, dur: bu.seconds };
  let shown = 0;
  const r = await BU_CUT.cut(feed, { tile: BU_READ.tileCanvas, jpeg: buJpeg, per: BU_PER, stats: bu.stats.cut, pick: BU_TAGS && BU_TAGT ? (c) => { const t = BU_TAGS.readTags(c, BU_TAGT, BU_TAGR); return t ? { counts: t.counts, same: t.same, icon_d: t.icon_d, ...(t.ing_sc ? { ing_sc: t.ing_sc } : {}), ...(t.pk ? { pk: t.pk } : {}) } : null; } : null, onProgress: (t) => { bu.prog.at = t; if (performance.now() - shown > 250) { shown = performance.now(); renderBulkProg(); } } });
  buFrames = r.frames; buTiles = r.tiles; buGroups = r.groups;
}

// ── M2 読み取り ──
// 読み取りの指示、4 画面を 1 枚に並べる処理、返事から JSON を取り出す処理は lib/read.js（src/lib/intake/read.js）
const buPrompt = (k) => BU_READ.prompt(BU_DEX, k);
const buTile = (fs2) => BU_READ.tile(fs2, buJpeg);
const buParse = (text) => BU_READ.parse(text);
// ページの Claude を呼び、使った量を数える（利用枠の見える化。2026-11-11 利用者「トークン周り、進捗同じく可視化」）。
//  sample の結果はトークン数を返さない（契約 0.2.96 の SampleResult は text、truncated、modelTierApplied、modelApplied だけ）ので、
//  呼んだ回数、失敗した回数、送った絵の大きさ、返ってきた字数を数え、そこからトークン数を見積もる（画面には「推定」と書く）。見積もりの式：
//  - 絵 1 枚 = 1,530 トークン。Claude は画像を「幅 × 高さ ÷ 750」トークンと数える（Anthropic の Vision の文書）。読み取りの絵は lib/read.js の tile が
//    1.15 メガ画素に縮めているので 1.15e6 ÷ 750 ≒ 1,533。画面が 4 つに満たない最後の絵はそれより小さいので、多めの見積もりになる
//  - 文字（指示と返事）：ASCII の字は 4 字で 1 トークン、ほかの字（日本語）は 1 字で 1 トークン（英語の 1 トークン ≒ 4 字と、日本語の 1 字 ≒ 1 トークンの目安）
//  - 失敗した呼び出しも、送った分（絵と指示）は使ったものとして数える（どこまで数えられたかは分からないので、多めの側に寄せる）
const BU_IMG_TOK = 1530;
const buTok = (t) => { let a = 0, o = 0; for (const ch of String(t)) ch.charCodeAt(0) < 128 ? a++ : o++; return Math.ceil(a / 4) + o; };
async function buCall(text, images, opts = {}) {
  const u = bu.use ??= { calls: 0, fails: 0, bytes: 0, chars: 0, tok: 0 };
  u.calls++; u.bytes += images.reduce((n, b) => n + (b?.size || 0), 0); u.tok += images.length * BU_IMG_TOK + buTok(text);
  try {
    const out = await BU_READ.sampleTimed(buSample, text, { images, cache: false, ...opts }, buSec);
    const t = String(out.res?.text ?? ""); u.chars += t.length; u.tok += buTok(t);
    return out;
  } catch (e) { u.fails++; throw e; }
}
// 使った量の 1 行（進みの表示と、読み終えた画面に出す）
const buUseLine = () => {
  const u = bu.use; if (!u?.calls) return "";
  const tok = u.tok >= 1e4 ? `${(u.tok / 1e4).toFixed(1)} 万` : u.tok.toLocaleString();
  return `<p class="muted use">Claude ${u.calls} 回${u.fails ? `（うち失敗 ${u.fails}）` : ""} / 絵 ${u.bytes < 1e6 ? `${Math.round(u.bytes / 1024)}KB` : `${(u.bytes / 1e6).toFixed(1)}MB`} / 返事 ${u.chars.toLocaleString()} 字 / 推定 ${tok} トークン</p>`;
};
async function buReadBatch(b) {
  b.state = "run"; b.tries = (b.tries || 0) + 1; buTrace("読み取りの組を送った", `組 ${b.i}`);
  // 1 組の時刻の記録（読み取りの記録の reads。秒は trace と同じ物差し）：sent 組を始めた、tiled 絵（JPEG）を作り終えた、call / first / end Claude を呼んだ、最初の文字、終えた。
  //  kb 送った絵の大きさ、lag 前面にある間に 1 秒の刻みが遅れた最大（ミリ秒。ページの処理が詰まっていたか）。読み方は scripts/intake-timing.mjs（2026-11-09。01-register.md の未決定事項 6）
  const rec = { i: b.i, n: b.tl.reduce((n, tl) => n + tl.fr.length, 0), sent: buSec(), tiled: null, kb: null, lag: 0 };
  b.rec = rec; bu.reads?.push(rec);
  try {
    for (const tl of b.tl) if (!tl.blob) tl.blob = await buTile(tl.fr);
    rec.tiled = buSec(); rec.kb = Math.round(b.tl.reduce((n, tl) => n + (tl.blob?.size || 0), 0) / 1024);
    // 返事を少しずつ受け取り、書き終えた画面（"pos" の数）を数えて進みに出す（2026-11-08 利用者「進捗表示が大雑把過ぎて動いてないように見える」）
    //  読み直す組は、前に受け取った数より下げない（棒が戻って見えないように）
    b.size = rec.n;
    const { res, rec: r } = await buCall(buPrompt(b.tl.length), b.tl.map((tl) => tl.blob), {
      onText: ({ text }) => { const n = Math.min(b.size, (String(text).match(/"pos"\s*:/g) || []).length); if (n > (b.got || 0)) { b.got = n; renderBulkProg(); } } });
    Object.assign(rec, r);
    const out = buParse(res.text);
    const arr = Array.isArray(out) ? out : [out];
    buScreens = buScreens.filter((r) => r.batch !== b.i).concat(buScreensOf(b.tl, arr, b.i));
    b.state = "done"; b.got = b.size; buTrace("読み取りの組が返った", `組 ${b.i}`);
  } catch (e) { if (e?.rec) Object.assign(rec, e.rec, { code: e?.code || "error" }); buTrace("読み取りの組の失敗", `組 ${b.i} ${e?.code || ""} ${e?.message || e}`); b.state = "fail"; b.code = e?.code || null; if (["not_granted", "sampling_disabled", "images_unavailable"].includes(e?.code)) b.stopAll = true; }
}
// 返事（画面ごとの JSON の配列）を、並べた絵の画面（tl[].fr[]）に当てる。動画、画像、画像で読み直すで共通
//  食材の個数は、札を見本で読めた枠だけ札の数にする（lib/read.js の applyTags）。画像の画面は組の番号 pair を持ち越す
const buScreensOf = (tl, arr, batch) => tl.flatMap((t, j) => t.fr.map((f, k) => {
  const raw = arr.find((x) => x && Number(x.image) === j + 1 && Number(x.pos) === k + 1) || {}, tags = f.pick || null;
  return { ...BU_READ.applyTags(raw, tags), ...(tags ? { tag_counts: tags } : {}), t: +f.t.toFixed(2), ...(f.pair != null ? { pair: f.pair } : {}), ...(batch != null ? { batch } : {}) };
}));
async function buRead(only = null) {
  if (!buSample) throw new Error(`この画面ではページの Claude を呼べないので、${bu.src === "image" ? "画像" : "動画"}を読めません`);
  bu.rl = 0; bu.pauseUntil = 0; // 断られた回数と待ち（下の列の回し方）
  if (!only) {
    const tiles = buTiles; // 切り出し（lib/cut.js）が BU_PER 画面ずつ並べた絵
    buBatches = []; buScreens = []; bu.reads = [];
    // 組の i は通し番号（記録の「組 n」。2026-11-11 までは最初の 2×2 の絵の番号だった）
    for (let i = 0; i < tiles.length; i += bu.maxImages) buBatches.push({ i: buBatches.length, tl: tiles.slice(i, i + bu.maxImages), state: "wait" });
  }
  const list = only || buBatches;
  for (const b of list) { b.got = 0; b.tries = 0; b.state = "wait"; } // 進みの表示は、読む組だけを 0 から数える（「失敗した所を読み直す」で分子と分母がずれた）
  bu.prog = { step: "read", list, frames: list.reduce((n, b) => n + b.tl.reduce((m, tl) => m + tl.fr.length, 0), 0), start: performance.now() };
  renderBulkProg();
  // 返事を待つ間も、経過の秒が進む。刻みの遅れ（前面にある間だけ）を、送っている組の記録（lag）に残す
  let last = performance.now();
  const tick = setInterval(() => { const n = performance.now(), lag = Math.round(n - last - 1000); last = n; if (!document.hidden) for (const b of buBatches) if (b.state === "run" && b.rec && lag > b.rec.lag) b.rec.lag = lag; renderBulkProg(); }, 1000);
  // 組を列から 1 つずつ取って送る（BU_PARALLEL 組を並べる）。
  //  - 裏に回っている間は次の組を送らない。前面に戻るまで待つ（ページが前面から外れると、呼び出しは数秒で「接続が切れた」（upstream_error）で失敗し、
  //    失敗を積んで利用枠も使う。2026-11-08 Android の記録、2026-11-11 レビューの 3）
  //  - 接続が切れた組は、その場で列の後ろに戻し、前面に戻ったらすぐ 1 回だけ読み直す（2026-11-08 利用者「おけ、入れて」の 1 回。前は最後まで待ってから読み直した）
  let stop = false, soloBusy = false;
  const queue = [...list];
  bu.solo = false;
  await Promise.all(Array.from({ length: BU_PARALLEL }, async () => {
    while (!stop && queue.length) {
      // 前面に戻った直後と、失敗した直後は、1 組ずつ送る（読み直しの組と次の組を一度に送って断られた。2026-11-21）。1 組が読めたら並べて送るのに戻す
      if (document.hidden) { await buFront(); bu.solo = true; }
      while (bu.solo && soloBusy) await new Promise((ok) => setTimeout(ok, 200));
      const b = queue.shift();
      if (stop || !b) break;
      await buPause();
      if (stop) { queue.unshift(b); break; }
      const held = bu.solo; if (held) soloBusy = true;
      await buReadBatch(b);
      if (held) soloBusy = false;
      // 返った組の後の回し方は lib/batch.js の afterBatch（断られたら待って列の頭に戻す（2026-11-21 iPhone の 11 分の動画：前面に戻った直後に、読み直しの 2 組と
      //  次の 2 組を一度に送って断られ、残りの 27 組を止めた）、接続が切れた組は列の後ろに 1 回だけ戻す、失敗の直後は 1 組ずつ送る）
      const nx = BU_BATCH.afterBatch({ rl: bu.rl, solo: bu.solo }, b);
      bu.rl = nx.rl; bu.solo = nx.solo;
      if (nx.act === "stop") { stop = true; if (!b.stopAll) buTrace("断られ続けたので止めた", `組 ${b.i}`); }
      else if (nx.act === "head") { bu.pauseUntil = Math.max(bu.pauseUntil || 0, performance.now() + nx.wait * 1000); b.state = "wait"; queue.unshift(b); buTrace("断られたので待つ", `組 ${b.i} ${nx.wait} 秒`); }
      else if (nx.act === "tail") { b.state = "wait"; queue.push(b); buTrace("接続が切れた組を列に戻した", `組 ${b.i}`); }
      renderBulkProg();
    }
  }));
  clearInterval(tick);
  buScreens.sort((x, y) => x.t - y.t);
  bu.failed = buBatches.filter((b) => b.state !== "done").length; // 止まって読めなかった残り（wait）も数える
}
// 断られた後の待ち（bu.pauseUntil まで）。待っている間は進みの見込みの所に残りの秒を出す
const buPause = async () => { while (bu.pauseUntil && performance.now() < bu.pauseUntil) await new Promise((ok) => setTimeout(ok, Math.min(1000, bu.pauseUntil - performance.now()))); };
// ページが前面に戻るまで待つ（前面にあればすぐ）
const buFront = () => document.hidden ? new Promise((ok) => { const f = () => { if (!document.hidden) { document.removeEventListener("visibilitychange", f); ok(); } }; document.addEventListener("visibilitychange", f); }) : Promise.resolve();

// ── 残りの見込み ──
// 読み取り：1 組の時間（組を始めてから返るまで）の中央値 × 残りの組 ÷ 並べる数。送っている組は、経過した分を引く（2026-11-11 レビューの 4。
//  前は「経過 × 残りの画面 ÷ 読めた画面」で、画面の数が組ごとに階段で増えるので揺れた）。この回に返った組が無い間は、前回の記録（intake/last-<端末> の reads）の中央値を使う
const buMed = (xs) => { const a = xs.filter((x) => x > 0).sort((p, q) => p - q); return a.length ? a[Math.floor(a.length / 2)] : null; };
// 前回の記録から、1 組の時間の中央値と、動画 1 秒あたりの組の数（切り出しの間に、読み取りの見込みを出すため）を取る
function buPrev(v) {
  const rs = (v?.reads || []).filter((r) => !r.code && r.end != null && r.sent != null);
  const med = buMed(rs.map((r) => r.end - r.sent));
  if (!med) return;
  bu.prevMed = med; bu.prevRate = v.seconds > 0 ? new Set(v.reads.map((r) => r.i)).size / v.seconds : null;
}
const buReadLeft = (p) => {
  const med = buMed(p.list.filter((b) => b.state === "done" && b.rec?.end != null).map((b) => b.rec.end - b.rec.sent)) ?? bu.prevMed;
  if (!med) return null;
  const left = p.list.filter((b) => b.state === "wait" || b.state === "run"), now = buSec();
  if (!left.length) return 0;
  const ran = left.filter((b) => b.state === "run" && b.rec).reduce((n, b) => n + Math.min(med, now - b.rec.sent), 0);
  return Math.max(0, (med * left.length - ran) / Math.min(BU_PARALLEL, left.length));
};
// 切り出し：見た動画の時刻の進みの速さから。まだ進んでいなければ、動画の長さ（再生の形の 0.5 倍は 2 倍）
const buCutLeft = (p) => !p.dur ? null : p.at > 0 && bu.cutT0 != null ? (buSec() - bu.cutT0) * (p.dur - p.at) / p.at : p.dur / bu.rate;
const buMin = (s) => s < 60 ? "1 分ほど" : `${Math.ceil(s / 60)} 分ほど`;
const buEta = () => {
  const p = bu.prog || {};
  if (p.step === "read" && bu.pauseUntil > performance.now()) return `呼び出しが多いと断られたので、${Math.ceil((bu.pauseUntil - performance.now()) / 1000)} 秒待ってから続けます`;
  if (p.step === "read") { const r = buReadLeft(p); return r == null ? "見込みを計算中" : `全体であと ${buMin(r)}`; }
  if (p.step !== "cut") return "見込みを計算中";
  const c = buCutLeft(p), r = bu.prevMed && bu.prevRate && p.dur ? bu.prevMed * Math.ceil(p.dur * bu.prevRate) / BU_PARALLEL : null;
  return c == null ? "見込みを計算中" : r == null ? `切り出しはあと ${buMin(c)}` : `全体であと ${buMin(c + r)}`;
};

// 動いている間の進みを、5 秒ごとと前面の出入りのたびに DB（intake/live-<端末>）へ書く。止まった回は読み取りの記録（intake/last-<端末>）が残らないので、
//  どの数が増えなくなったかで、止まった所を調べる（2026-11-08 利用者「まだ止まるな」。切り出しの最後で止まった）。処理は変えない。書けなくても止めない
const buDev = () => /iPhone|iPad/.test(navigator.userAgent) ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "other";
let buLiveTimer = null;
const buLiveWrite = (end = false) => {
  const db = WB?.db; if (!db?.doc) return;
  const doc = { at: new Date().toISOString(), end, ua: navigator.userAgent, view: bu.view, step: bu.prog?.step || null, at_sec: bu.prog?.at ?? null, cut_by: bu.cutBy || null, stats: bu.stats || null, frames: buFrames.length, read: bu.prog?.step === "read" ? { done: bu.prog.list.filter((b) => b.state === "done" || b.state === "fail").length, total: bu.prog.list.length } : null, reads: (bu.reads || []).slice(-6), visible: document.visibilityState, trace: (bu.trace || []).slice(-40) };
  Promise.resolve().then(() => db.doc(`intake/live-${buDev()}`).set(doc)).catch(() => {});
};
function buLive(on) {
  clearInterval(buLiveTimer); buLiveTimer = null;
  if (on) { buLiveWrite(); buLiveTimer = setInterval(() => buLiveWrite(), 5000); } else buLiveWrite(true);
}
document.addEventListener("visibilitychange", () => { if (buLiveTimer) buLiveWrite(); });

// 直近の読み取りの記録を、端末の種類ごとに DB（intake/last-ios、last-android、last-other）に 1 件ずつ残す。端末によって画面が欠ける原因を、チャットの Claude が ArtifactData で読んで調べるため
//  （2026-11-08 利用者「失敗増えた？」。iPhone で、再生の形でもデコーダの形でも同じ個体の下の画面が欠けた）。絵は残さない。書けなくても止めない
function buLog() {
  const db = WB?.db;
  if (!db?.doc) return;
  // DB の 1 文書は 256KiB まで。収まらなければ調べるための欄を外し、それでも大きいときは画面の中身を別の文書（intake/last-<端末>-1、-2…）に分ける（lib/batch.js の splitLog）
  const { doc, parts } = BU_BATCH.splitLog({ at: new Date().toISOString(), ua: navigator.userAgent, src: bu.src || "video", cut_by: bu.cutBy || null, rate: bu.rate, seconds: bu.seconds, frames: buFrames.map((f) => f.t), groups: buGroups, trace: bu.trace || [], reads: bu.reads || [], use: bu.use, failed_batches: bu.failed, screens: buScreens });
  buPrev(doc); // 次の回の初めの見込みに使う
  Promise.resolve().then(async () => {
    for (let k = 0; k < parts.length; k++) await db.doc(`intake/last-${buDev()}-${k + 1}`).set(BU_BATCH.partDoc(doc, parts, k));
    await db.doc(`intake/last-${buDev()}`).set(doc);
  }).catch((e) => console.warn("読み取りの記録を書けなかった", e));
  // 書いた読み取り結果を、続きの候補にする（ページが開き直されなかったときに「別の動画で始め直す」から戻っても選べる）
  bu.shots = []; // 新しい読み取りの記録には、まだ画像の結果は無い
  const full = parts.length ? buScreens : doc.screens;
  if (Array.isArray(full) && full.some((x) => x.ingredients || x.subskills)) bu.resume = { at: doc.at, n: full.length, seconds: doc.seconds || 0, screens: full, shots: [], src: doc.src, failed: doc.failed_batches || 0 };
}

// ── 個別登録：スクリーンショット（上と下の画面の 2 枚）から 1 体を読む（2026-11-09 docs/backlog/01-register.md の 4） ──
// 画像の取り出し（buImgFrames、buImgTiles）、返事の当て方（buScreensOf）、読み取りの指示、札の読み、照合（toRecords と judge）は、最初の段の画像の入口と同じものを使う。
//  読み取りの組の列（buRead）だけは使わない：buRead は確かめる段が持つ動画の読み取り（buScreens、buBatches、失敗した所を読み直す）を作り直すので、
//  1〜2 枚を 1 回で読む小さな形（buShotRead）にしている（2026-11-16 backlog 01）
// 入口は一括登録の確認画面のスキップの行と「選ぶ」の個体だけ（2026-11-09 親：MVP。一覧の上の入口は作らない）。
// target（bu.items の i）の個体を、読んだ結果で置き換え、同じ確認画面と同じ束で書く
const BU_SHOTS = 2;
function buShotPick(target) {
  buPickFiles("image/*", true, (fs2) => buShotStart(fs2, target), () => { bu.shotErr = "この画面では画像を選べません（Android の Claude アプリは、ページからファイルを選ぶ画面を開けません）。Chrome で claude.ai を開き、このボックスを開き直してください"; });
}
// 画像を 1 枚ずつ画面にする：動画から切り出した絵と同じ幅（lib/cut.js の CUT.W）の絵にし、食材の個数の札を読む。
//  t は選んだ順、pair は組の番号（選んだ順に 2 枚ずつ：上・下）
async function buImgFrames(files) {
  BU_CUT ??= await import("./lib/cut.js");
  const W = BU_CUT.CUT.W;
  return Promise.all(files.map(async (f, k) => {
    const bm = await createImageBitmap(f);
    const c = document.createElement("canvas"); c.width = W; c.height = Math.round(bm.height * W / bm.width);
    const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; x.drawImage(bm, 0, 0, c.width, c.height); bm.close?.();
    const tg = BU_TAGS && BU_TAGT ? BU_TAGS.readTags(c, BU_TAGT, BU_TAGR) : null;
    return { t: k, pair: Math.floor(k / 2), blob: await buJpeg(c), pick: tg ? { counts: tg.counts, same: tg.same, icon_d: tg.icon_d, ...(tg.ing_sc ? { ing_sc: tg.ing_sc } : {}), ...(tg.pk ? { pk: tg.pk } : {}) } : null };
  }));
}
// 画面を BU_PER 枚ずつ並べる組（動画の切り出し lib/cut.js の tiles と同じ形。絵は読み取りの組が buTile で作る）
const buImgTiles = (frames) => Array.from({ length: Math.ceil(frames.length / BU_PER) }, (_, i) => ({ fr: frames.slice(i * BU_PER, (i + 1) * BU_PER) }));
// 1〜2 枚を 1 枚に並べ（2 画面なので左右に並ぶ）、ページの Claude に 1 回で読ませる
async function buShotRead(frames) {
  const tl = buImgTiles(frames);
  const { res } = await buCall(buPrompt(tl.length), await Promise.all(tl.map((t) => buTile(t.fr))));
  const out = buParse(res.text);
  return buScreensOf(tl, Array.isArray(out) ? out : [out], null);
}
// 画像で読んだ画面を照合し、target（bu.items の i）の個体を置き換える。画面が 2 体分なら、2 体目からは後ろに足す
function buShotApply(screens, target) {
  const bx = buBox(), recs = BU_E.toRecords(BU_DEX, screens.map((x) => ({ ...x })), BU_E.hintFrom(bx));
  if (!recs.length) throw new Error("ポケモンの詳細の画面として読めませんでした。上と下の画面のスクリーンショットか確かめてください");
  let next = bu.items.reduce((n, x) => Math.max(n, x.i + 1), 0);
  const made = recs.map((r) => { const r0 = structuredClone(r), j = BU_E.judge(BU_DEX, r, bx); return { r, r0, j }; });
  made.forEach(({ r, r0, j }, k) => {
    const i = k === 0 ? target : next++;
    const it = { ...buItem(r, j, i, bx), r0, cands: j.status === "要選択" ? j.cands : null, pickWhy: j.status === "要選択" ? j.issues[0] : null, chosen: null, shot: true };
    const at = bu.items.findIndex((x) => x.i === i);
    if (at >= 0) { bu.items[at] = it; bu.off.delete(i); for (const key of [...bu.skip]) if (key.startsWith(`${i}:`)) bu.skip.delete(key); } else bu.items.push(it);
    buAsk(bu.items.findIndex((x) => x.i === i), bx);
  });
  buDup();
}
async function buShotStart(files, target) {
  bu.shotErr = null;
  if (files.length > BU_SHOTS) { bu.shotErr = `画像は ${BU_SHOTS} 枚まで（1 体の上と下の画面）選んでください`; renderBulk(); return; }
  const back = bu.view, sc = document.scrollingElement, y = sc?.scrollTop ?? 0; // 読み終えたら押す前の位置に戻す（2026-11-21 利用者「更新後にいちいち上に戻されるの辛い」）
  bu.view = "busy"; bu.prog = { step: "shot", n: files.length, start: performance.now() }; renderBulk();
  const tick = setInterval(() => { const el = $("bu-shot-sec"); if (el) el.textContent = buMmss(bu.prog?.start); }, 1000);
  busyOn("shot"); // 撮影は、読み終えて確認画面を描くまで待つ
  await buHoldScreen();
  try {
    await buDeps();
    if (!buSample) throw new Error("この画面ではページの Claude を呼べないので、画像を読めません");
    const screens = await buShotRead(await buImgFrames(files));
    buShotApply(screens, target);
    // 画像で読んだ結果も読み取りの記録に足す。「前回の読み取り結果から続ける」で、動画の分と一緒に戻す（2026-11-11 利用者「やり直しデータの範囲に画像登録の結果も含めたい」）
    bu.shots.push({ target, screens: screens.map(({ blob, ...x }) => x) });
    if (WB?.db?.doc) Promise.resolve().then(() => WB.db.doc(`intake/last-${buDev()}`).update({ shots: bu.shots })).catch(() => {});
    bu.view = "done"; bu.dialog = false;
  } catch (e) { bu.shotErr = String(e?.message || e?.code || e); bu.view = back; }
  finally { clearInterval(tick); buRelease(); bu.prog = null; renderBulk(); if (sc) sc.scrollTop = y; busyOff("shot"); }
}

// ── M3 決める ──
function buDecide(screens, seconds) {
  // 照合は同期の処理で、描く間が無く速い（Android の 389 画面で 0.5 秒ほどの見込み。クラウドで 40ms）ので、進みの行を持たない（2026-11-11 レビューの 7）
  const bx = buBox(), E = BU_E, dex = BU_DEX;
  // judge は rec を書き換えるので、候補を選び直すとき（buChoose）のために、照合の前の写しを残す
  const res = E.toRecords(dex, screens.map((x) => ({ ...x })), E.hintFrom(bx)).map((r) => { const r0 = structuredClone(r); return { r, r0, j: E.judge(dex, r, bx) }; });
  bu.stamp = Date.now().toString(36);
  bu.batch = WB?.wb?.newId ? WB.wb.newId() : null; // この照合から書く束の id（押し直しても同じ文書に書く）
  bu.items = res.map(({ r, r0, j }, i) => ({ ...buItem(r, j, i, bx), r0, cands: j.status === "要選択" ? j.cands : null, pickWhy: j.status === "要選択" ? j.issues[0] : null, chosen: null }));
  // 読み取りに失敗した組があれば、上か下の画面が欠けた個体は「読み取れなかった」として今回の更新から外す（確かめるにもスキップにも出さない）。
  //  失敗は Claude の応答の側の一時的なもので、利用者が判断することではない。取りこぼしは次の一括更新で拾う（2026-11-21 利用者「その方針で進めて」。
  //  前は失敗した組の画面が無いだけの個体が「確かめる」に勧めの答えつきで並び、iPhone の 11 分の動画で 176 体になった）
  bu.unread = 0;
  if (bu.failed) { const n = bu.items.length; bu.items = bu.items.filter((x) => x.screens.top && x.screens.bottom); bu.unread = n - bu.items.length; }
  buDup();
  bu.items.forEach((_, k) => buAsk(k, bx));
  bu.rows.clear(); bu.pv = null;
  // 読み終えた後の「N 体は決まりませんでした」のダイアログはやめた（2026-11-11。確かめる段が画面の上で同じことを言う）
  bu.view = "done"; bu.dialog = false;
  bu.prog = null;
  renderBulk();
}
// 確かめる段（2026-11-11 利用者。見本 docs/mock/01-confirm/、分析 docs/notes/confirm-ux-2026-11-11.md）：照合が決めきれなかった個体に、勧めの答えを最初から選んでおく。
//  利用者は違うと思ったものだけ押し直し、何も押さずに「更新する」1 回で登録できる（間違いは、毎朝の反映までは一覧の頭から一括登録ごと取り消せる）
//  - 似た個体がいる新規（judge の near）：同じニックネームで合わない枠が 1 つ以下なら「同じ個体」、ほかは「別の個体」を勧める
//  - 決めきれなかった既存（確かめる所がある）：「同じ個体」を勧める。違う所は動画の値を採る。性格がおてつだい時間と合わない（読み違いの疑い）ときは、性格だけボックスの値
//  - 候補が 2 体以上（要選択）：同じニックネームの候補が 1 体だけなら、それを勧める。ほかは選ぶまでスキップ
const BU_ID_KEYS = ["species", "nature", "skill", "sub0", "sub1", "sub2", "sub3", "sub4", "ing0", "ing1", "ing2"];
const buShown = (x) => x == null ? null : BU_E.canon(String(x).replace(/\s+\d+$/, ""));
// 違う所の名前の並び。3 つ以上なら数だけ。「サブスキル 5」のように数で終わる名前の後ろには空白を入れる
const buLabels = (L) => { const t = L.length > 2 ? `${L.length} か所` : L.join("・"); return /\d$/.test(t) ? `${t} ` : t; };
function buAsk(k, bx) {
  const it = bu.items[k];
  // 確認が必要な個体は、どれも初めは新規として選んでおく（2026-12-01 利用者「更新セクションに入れられないって時点で一致度は高くないんじゃないの？」）。
  //  候補は「ボックスの個体を更新」の選択肢として行に並べ、選ぶとダイアログで更新の中身を見せる。行の頭は動画で読んだ値（vp）のまま
  const fresh = () => { buChoose(it.i, "new"); const n = bu.items[k]; n.vp = buAsP(n); };
  //  確からしさで 3 つに分ける（同じ日、利用者「更新セクションに入る = 99%〜 / 新規セクションだが更新の選択肢がでる = 50%〜」）：
  //  - 更新：照合が 1 体に決まり、違う所も無い
  //  - 新規の組に入れ、更新の選択肢を出す：似た個体がボックスにいる（judge の near、合わない枠が 1 つの既存、候補が 2 体以上）。
  //    候補が 2 体以上なら stacked list item に重ね、同じニックネームの候補を代表にする（同じ日、利用者「複数あるときは stacked list 使おうか」。前はスキップ）
  if (it.cands) { const same = (c) => !!c.nickname && buShown(c.nickname) === buShown(it.nickname); it.opt = [...it.cands.filter(same), ...it.cands.filter((c) => !same(c))]; fresh(); return; }
  if (!it.species) return;
  const target = it.isNew ? it.near?.id : it.flags.length ? it.match?.id : null;
  const p = target && bx.find((x) => x.id === target); if (!p) return;
  const cmp = buItem(null, null, it.i, bx, { pick: target, r0: it.r0 });
  const val = (f, side) => buIsIng(f) ? buIng(side === "o" ? f.oldIng : f.readIng) : side === "o" ? f.old : f.read;
  const dif = cmp.fields.filter((f) => BU_ID_KEYS.includes(f.key) && f.changed && (buIsIng(f) ? f.oldIng : f.old) != null).map((f) => ({ key: f.key, label: f.label, o: val(f, "o"), n: val(f, "n") }));
  const sameName = !!it.nickname && buShown(p.nickname) === buShown(it.nickname);
  const rec = it.isNew ? (sameName && it.near.bad.length <= 1 ? "same" : "new") : "same";
  const misread = !it.isNew && it.flags.some((x) => /おてつだい時間/.test(x)) && dif.some((d) => d.key === "nature");
  const L = dif.map((d) => d.label), who = rec === "same" ? "同じ個体" : "別の個体";
  const why = misread ? "性格がおてつだい時間と合わない → ボックスの値を採る"
    : !L.length ? `${buWhy(it.flags[0] || "ボックスに当てはまる個体")} → ${who}とみた`
    : rec === "same" ? `${buLabels(L)}${L.length === 1 ? "だけ" : "が"}違う → ${who}とみた`
    : `${sameName ? "名前は同じ、" : ""}${buLabels(L)}が違う → ${who}とみた`;
  bu.items[k].q = { id: target, nick: p.nickname, species: p.species, level: p.level, dif, why, rec, misread };
  bu.items[k].opt = [{ id: target, nickname: p.nickname, species: p.species, level: p.level }];
  fresh();
}
// ゲームの 2 体が同じボックスの個体に照合されたら、どちらも確かめが要る（同じ個体に食い違う値を書かない）
const BU_DUP = "ボックスの同じ個体に、読んだ 2 体が当たった"; // 動画か画像かは出すときに buSrcName で入れる（2026-11-16 利用者「文言直して」）
function buDup() {
  const n = new Map(); for (const it of bu.items) { it.flags = it.flags.filter((x) => x !== BU_DUP); if (it.match && !it.isNew) n.set(it.match.id, (n.get(it.match.id) || 0) + 1); }
  for (const it of bu.items) if (it.match && !it.isNew && n.get(it.match.id) > 1) { it.flags.push(BU_DUP); it.status = "check"; }
}
// 照合が絞れなかった個体（要選択）で、利用者が候補か新規を選んだ。選んだ相手で照合し直し、カードを作り直す（2026-11-09 docs/backlog/01-register.md の 2）
function buChoose(i, pick) {
  const k = bu.items.findIndex((x) => x.i === i), old = bu.items[k], bx = buBox();
  const r = structuredClone(old.r0), j = BU_E.judge(BU_DEX, r, bx, { pick });
  // 画面が片方しか無いことは、利用者が選んだので止めない（読めなかった値は、更新ではボックスの値のまま、新規では空のまま書く）
  r.flags = r.flags.filter((f) => f.field !== "screens");
  bu.items[k] = { ...buItem(r, j, i, bx), r0: old.r0, cands: old.cands, pickWhy: old.pickWhy, chosen: pick, q: old.q ?? null, kind: old.kind, shot: old.shot, vp: old.vp, opt: old.opt };
  bu.off.delete(i); for (const key of [...bu.skip]) if (key.startsWith(`${i}:`)) bu.skip.delete(key);
  buDup();
}
function buItem(r, j, i, bx, cmp = null) {
  if (cmp) { r = structuredClone(cmp.r0); j = BU_E.judge(BU_DEX, r, bx, { pick: cmp.pick }); } // 確かめる段で、似た個体と並べて比べるための写し（buAsk）
  const dex = BU_DEX;
  {
    const p = j.db_id ? bx.find((x) => x.id === j.db_id) : null;
    const ch = (lab) => j.changes.find((c) => c[0].replace(/\s+$/, "").startsWith(lab));
    const f = (key, label, read, old) => { const c = ch(label); return { key, label, read: read ?? null, old: p ? (old ?? null) : undefined, changed: !!c }; };
    const ingOut = (x) => x && x[0] ? { name: x[0], n: x[1] } : null;
    const fields = [
      // ニックネーム：名前で照合した個体は同じ名前なので出ない。更新候補（名前が違う）だけ変わる所に出る
      { key: "nick", label: "ニックネーム", read: r.nickname ?? null, old: p ? p.nickname : undefined, changed: !!p && !!r.nickname && p.nickname !== r.nickname },
      f("level", "Lv", r.level, p?.level),
      { key: "exp", label: "次の Lv まで", read: r.exp ?? null, old: p ? p.exp : undefined, changed: !!p && r.exp != null && r.exp !== p.exp },
      // 一緒に眠った時間（下の画面）。増えていれば変わる所に出す
      { key: "sleep", label: "眠った時間", read: r.sleep_min ?? null, old: p ? p.sleep : undefined, changed: !!p && r.sleep_min != null && (p.sleep == null || r.sleep_min > p.sleep) },
      f("candy", "アメ", r.candy, p?.candy),
      // 出会った日（下の画面。2026-11-20）。ゲームの値は変わらないので、ボックスに無いときだけ埋める（ある値は上書きしない。違えば下の flags で確かめる所に出す）
      { key: "caught", label: "出会った日", read: r.caught_at ?? null, old: p ? p.caught : undefined, changed: !!p && r.caught_at != null && p.caught == null },
      // 出会ったフィールド（下の画面。将来のため記録だけ。2026-11-21 利用者「出会ったフィールドも記録するようにしておいて」）。出会った日と同じく、ボックスに無いときだけ埋める
      { key: "field", label: "出会ったフィールド", read: r.caught_field ?? null, old: p ? p.field : undefined, changed: !!p && r.caught_field != null && p.field == null },
      // 性別（上の画面の「せいべつ」。2026-12-04 backlog 21）。捕まえた後に変わらないので、出会った日と同じくボックスに無いときだけ埋める（違えば照合が別の個体とみなす）
      { key: "gender", label: "性別", read: r.gender ?? null, old: p ? p.gender : undefined, changed: !!p && r.gender != null && p.gender == null },
      // 色違い（上の画面の大きな絵の色を見本と比べる。engine.js の shinyRead。2026-12-04 backlog 21）。決まらなければ null で書かない。
      //  ボックスの値（旧版で RaenonX から取り込んだもの）と違えば変わる所に出す（利用者が行の「除外」で外せる）
      { key: "shiny", label: "色違い", read: r.shiny ?? null, old: p ? p.shiny : undefined, changed: !!p && r.shiny != null && r.shiny !== (p.shiny ?? null) },
      // SP（上の画面）。一覧の並び順に使う（2026-11-08 利用者「ボックスの sp 順ってまだ維持されてるの？」。前は読んでも書かず、一括で入れた個体は SP が無かった）
      { key: "sp", label: "SP", read: r.sp ?? null, old: p ? p.sp : undefined, changed: !!p && r.sp != null && r.sp !== p.sp },
      f("nature", "性格", r.nature, p?.nature),
      f("skill", "メインスキル", r.main_skill, p?.main_skill),
      f("skill_level", "スキル Lv", r.skill_level, p?.skill_level),
      ...[0, 1, 2, 3, 4].map((k) => { const sk = r.subskills?.[k]; return { ...f(`sub${k}`, `サブスキル ${k + 1}`, sk?.name, p?.subskills?.[k]), lockLv: BU_LOCK[k], locked: (r.level ?? p?.level) != null && (r.level ?? p?.level) < BU_LOCK[k] }; }),
      ...[0, 1, 2].map((k) => { const c = ch(`食材 ${k + 1}`); return { key: `ing${k}`, label: `食材 ${k + 1}`, readIng: ingOut(r.ingredients?.[k]), oldIng: p ? ingOut(p.ingredients?.[k]) : undefined, changed: !!c }; }),
    ];
    const spc = ch("種族（進化）");
    if (spc) fields.unshift({ key: "species", label: "種族", read: spc[2], old: spc[1], changed: true });
    const flags = [...r.flags.map((x) => x.why), ...j.issues];
    if (p && p.caught && r.caught_at && p.caught !== r.caught_at) flags.push(`出会った日がボックスと違う（${buYmd(p.caught)} → ${buYmd(r.caught_at)}）`);
    const status = flags.length ? "check" : j.status === "新規" ? "new" : j.cand ? "cand" : j.changes.length || fields.some((x) => x.changed) ? "changed" : "same";
    return { i, newId: `n${bu.stamp}${i.toString(36)}`, isNew: j.status === "新規", cand: !!j.cand, nickname: r.nickname, species: r.species, status, flags, match: p ? { id: p.id, nickname: p.nickname, species: p.species, level: p.level } : null,
      screens: r.screens, sp: r.sp, fields, near: j.near ?? null, chg: j.changes };
  }
}

// ── M4 確かめる（見本 docs/design-stage/11-bulk-confirm/src.html と同じ形） ──
const BF = (it, key) => it.fields.find((f) => f.key === key);
const buIsIng = (f) => f.readIng !== undefined;
const buUnread = (f) => buIsIng(f) ? !f.readIng : f.read == null;
const buSkipped = (f, it) => f.changed && !it.isNew && bu.skip.has(`${it.i}:${f.key}`);
// 更新候補を新規に移したときは、照合先（別の個体かもしれない）の値を使わない
const buCur = (f, it) => (it.cand && it.isNew) ? (buIsIng(f) ? f.readIng : f.read) : (buUnread(f) || buSkipped(f, it)) ? (buIsIng(f) ? f.oldIng : f.old) : (buIsIng(f) ? f.readIng : f.read);
const buLv = (it) => { const f = BF(it, "level"); return f ? buCur(f, it) : null; };
// 新規の個体の区分（backlog 03。2026-11-11 利用者）：既定は Lv50 以下が育成候補、Lv51 以上がレギュラー（Lv が読めなければ育成候補）。カードの区切りで切り替える。
//  ボックスの個体と照合した（更新の）カードには出さず、区分を変えない
const buKindOf = (it) => it.kind ?? ((buLv(it) ?? 0) <= 50 ? "candidate" : "regular");
const buIng = (x) => x ? `${x.name}×${x.n}` : "—";
const buYmd = (d) => d == null ? "—" : String(d).slice(0, 10).replaceAll("-", "/"); // 出会った日（"2024-07-22" → 2024/07/22。比較の面の行と同じ書き方）
const buHours = (m) => m == null ? "—" : `${Math.floor(m / 60)}時間`; // 眠った時間は 24 時間を超えても「2063時間」（デザインシステムの例外）
// 読み取った個体を、個体の行のコンポーネント（15-ident.js。設計書「個体の識別」、2026-11-22 backlog 24）に渡す形にする。
//  値は確かめる段で採る値（buCur：読めた値、読めなかった・ボックスの値を採った所はボックスの値）。レギュラーの印は、新規なら区分、更新ならボックスの個体の区分。
//  スキップの行も同じ形（2026-11-21 利用者「名前と画像だけじゃどの個体なのかわからん」「二行だけでおけ」で作った 2 行を、この部品に寄せた）
function buAsP(it) {
  const KEY = BU_KEY_OF(), cur = (k) => { const f = BF(it, k); return f ? buCur(f, it) : null; };
  const box = it.match ? data.db.pokemon.find((x) => x.id === it.match.id) : null;
  return { id: it.newId, nickname: cur("nick") ?? it.nickname ?? box?.nickname ?? null, species_ja: cur("species") ?? it.species ?? "", level: cur("level"), nature: cur("nature"),
    ingredients: [0, 1, 2].map((k) => { const x = cur(`ing${k}`); return { slot_level: [1, 30, 60][k], key: x ? KEY[x.name] ?? null : null, count: x?.n ?? null }; }),
    subskills: [0, 1, 2, 3, 4].map((k) => ({ unlock_level: BU_LOCK[k], name: cur(`sub${k}`) })),
    caught_at: cur("caught") ?? box?.caught_at ?? null, gender: cur("gender") ?? box?.gender ?? null, shiny: cur("shiny") ?? box?.shiny ?? null, verified: true,
    // 個体の行の見出し（identRowHead）と開いた中身（個体情報の部品）に要るもの：とくい、SP、メインスキル、眠った時間
    specialty: BU_DEX?.species.find((s) => s.n === (cur("species") ?? it.species))?.spec ?? box?.specialty ?? null, screen: { sp: cur("sp") ?? it.sp ?? box?.screen?.sp ?? null },
    main_skill: { name: cur("skill"), level: cur("skill_level") }, sleep_together_minutes: cur("sleep"),
    status: it.isNew || !box ? (buKindOf(it) === "candidate" ? "candidate" : undefined) : box.status };
}
const buPk = (name) => IMG.pokemon[name] ? `<img src="${imgUrl(`${IMG.pokemon[name]}`)}" alt="">` : `<span class="noimg"></span>`;
// ボックスの個体の呼び名。ニックネームが無い個体は「種族名（Lv）」（2026-11-08 利用者「null と同じなので、はおかしい」）
const buMatchName = (m) => m.nickname || `${m.species}（Lv${m.level}）`;
// 確認が必要な個体（照合が決めきれなかった）の行（2026-12-01 利用者「表示は揃えたいが、精度の低い文と高い文を区別して確認できる、ユーザ側のtodo がわかりやすい」、
//  見本の案 C へのコメント（「確認が必要」「散文削除」「確定 のボタンで」「他と揃えて右寄せ」「新規って動線ここに必要なんだっけ」
//  「複数ある場合どう選ぶの？」「ゲーム画面ベースで直感的に」）と「一旦はその場で書く形で作ってみようか」）。
//  新規・更新と同じ行の形：頭（個体の行の見出し。押すとその場で開く）、下の段に勧めの答えの 1 行と、右に「除外」「確定」。開くと、候補と「新規として登録する」の行、
//  選んだ候補（ボックス）と動画の個体を個体情報の部品で上下に並べた比べ、「画像で読み直す」。「確定」「除外」で決めた行は、答えの組（新規か更新）へ移る
const isAsk = (x) => !!x.opt;
const buAskCands = (it) => it.opt;
//  2026-12-01 見本 2 回目（利用者のコメント「基本的には新規と同じ感じで並べる、一致度の高い既存個体がいる場合はその選択肢を追加表示」「カードをexpand するのではなく、選択肢の選択状態に応じて展開」
//  「新規のときは展開不要」「やっぱりダイアログで…更新箇所だけ切り替わる」「動画から読み取った不安定なデータなのか、ボックスの正本なのかわからない」）：
//  頭はいつも動画で読んだ値。下の段は新規の行と同じ区切りのボタン。その下に候補ごとの「『名』を更新」の行。押すとダイアログ（buPvDialog）、もう一度押すと新規に戻る。
//  更新を選んだ行の下の段は、更新の行と同じ変わる所と「更新する｜除外」。上か下の画面が無い個体だけ、選択肢の下に「画像で読み直す」
const buAskRow = (it) => {
  const off = bu.off.has(it.i), upd = it.chosen && it.chosen !== "new", cands = buAskCands(it);
  // 更新の選択肢は stacked list item（候補が 1 体なら入口の無いただの選べる行）。選んでいる（更新する）は ✓。代表は選んでいる候補、無ければ先頭
  const options = cands.map((c) => ({ value: c.id, label: `${buMatchName(c)}を更新`, html: `<span class="bu-o"><span class="bu-pic">${buPk(c.species)}${stackedItemCheck()}</span><span>${esc(buMatchName(c))}を更新</span><span class="bu-lv">Lv${esc(c.level ?? "—")}</span></span>` }));
  const repI = Math.max(0, cands.findIndex((c) => c.id === it.chosen));
  const ft = upd ? `<span class="bu-rs">${esc(buUpdSum(it))}</span>${buSeg(it, [["upd", "更新する"], ["off", "除外"]], off ? "off" : "upd", `${buRowName(it)}の更新`)}`
    : buSeg(it, [["candidate", "育成候補"], ["regular", "レギュラー"], ["off", "除外"]], off ? "off" : buKindOf(it), `${buRowName(it)}の登録`);
  return `<div class="bu-r bu-rk${off ? " bu-off" : ""}" data-brow="${it.i}"><div class="bu-rh0">${identRowHead(it.vp || buAsP(it))}</div>
    <div class="bu-ft">${ft}</div><div class="opts"><p class="gh warn">ボックスに似ている個体がいます</p>${stackedItemHtml({ options, rep: repI, on: upd, name: "ボックスの似ている個体", attrs: `data-bi="${it.i}" data-bcands="${esc(cands.map((c) => c.id).join(" "))}"` })}${it.r0?.flags?.some((f) => f.field === "screens") ? `<button type="button" class="btnt" data-bshot="${it.i}">画像で読み直す</button>` : ""}</div></div>`;
};
// 候補を押したときのダイアログ：ボックスの今の個体と、更新した後の個体を重ね、上の層（今）を薄くしたり戻したりして、変わる所だけが切り替わって見えるようにする
const buPvDialog = () => {
  const { i, id } = bu.pv, it = bu.items.find((x) => x.i === i), box = data.db.pokemon.find((p) => p.id === id); if (!it || !box) return "";
  const after = buAsP(buItem(null, null, i, buBox(), { pick: id, r0: it.r0 }));
  const lay = (x, c) => `<div class="${c}">${identRowHead(x)}${infoBrief(x)}</div>`;
  return `<div class="cdlg bu-pv" role="dialog" aria-modal="true" aria-labelledby="bu-pvh"><div><h2 id="bu-pvh">${esc(buMatchName(box))}を更新</h2>
    <p class="bu-pvs"><span class="a">ボックスの今</span><span class="b">更新した後</span></p>
    <div class="bu-pvc">${lay(box, "bu-cb")}${lay(after, "bu-cv")}</div>
    <div class="row"><button type="button" class="btn2" data-bpv="no">やめる</button><button type="button" class="btn1" data-bpv="ok">更新する</button></div></div></div>`;
};
// 決まらなかった個体はスキップし、画像で更新に回す（個々に選ばせない。2026-11-07 利用者）
// 答えを選んだ確かめる段の個体（chosen）は、印が残っていてもスキップにしない。ボックスの同じ個体に 2 体が当たったときはいつもスキップ
const buIsSkip = (x) => x.flags.includes(BU_DUP) || (x.flags.length > 0 && x.chosen == null);
// 理由の文を、利用者に分かる「原因 → 結果」の短い 1 行にする（2026-11-09 利用者「下の画面がない → 個体の特定に失敗」のように）。
//  照合（engine.js）の文は、試験と調べ物のために詳しいまま残し、画面に出すときだけ言い換える。当てはまらない文は、括弧の中を除いてそのまま
const BU_WHY = [
  [/^上の画面が無い/, () => "上の画面がない → 値が足りない"],
  [/^下の画面が無いので/, () => "下の画面がない → 個体の特定に失敗"],
  [/^下の画面が無い/, () => "下の画面がない → 値が足りない"],
  [/^ボックスに、値の合う個体が (\d+) 体/, (m) => `値の合う個体が ${m[1]} 体 → 個体の特定に失敗`],
  [/^ボックスに当てはまる個体/, () => "当てはまる個体が複数 → 個体の特定に失敗"],
  [/^ボックスの同じ個体に、読んだ 2 体/, () => `${buSrcName()}の 2 体が同じ個体に当たった → 取り違えの疑い`],
  [/^(?:「.*」の系統が図鑑に無い|アメの名前が読めていない)/, () => "アメの名前が読めない → 種族の特定に失敗"],
  [/^どの候補も合わない/, () => "値が種族と合わない → 種族の特定に失敗"],
  [/^段が決まらない/, () => "進化の段が決まらない → 種族の特定に失敗"],
  [/^最大所持数が/, () => "最大所持数が合わない → 進化の段の特定に失敗"],
  [/^メインスキルが.+のもの/, () => "メインスキルが種族と合わない → 読み違いの疑い"],
  [/^とくいが/, () => "とくいが種族と合わない → 読み違いの疑い"],
  [/^食材 (\d) (?:が決まらない|に、)/, (m) => `食材 ${m[1]} が種族と合わない → 読み違いの疑い`],
  [/^サブスキル (\d) の票が割れた/, (m) => `サブスキル ${m[1]} の読みが割れた → 値が決まらない`],
  [/票が割れた/, () => "読みが割れた → 値が決まらない"],
  [/^スキル Lv が下がっている/, () => "スキル Lv が下がった → 別の個体の疑い"],
  [/^(メインスキル|サブスキル \d|食材 \d) が違う/, (m) => `${m[1]}がボックスと違う → 別の個体の疑い`],
];
const buWhy = (t) => { for (const [re, f] of BU_WHY) { const m = String(t).match(re); if (m) return f(m); } return String(t).replace(/（.*$/, ""); };
const buSkipWhy = (x) => !x.screens.top ? buWhy("上の画面が無い") : !x.screens.bottom ? buWhy("下の画面が無い") : buWhy(x.flags[0]);
const buHas = (x) => x.fields.some((f) => f.changed && !bu.skip.has(`${x.i}:${f.key}`));
const buCounts = () => {
  const live = bu.items.filter((x) => !bu.off.has(x.i) && !buIsSkip(x));
  return { add: live.filter((x) => x.isNew).length, upd: live.filter((x) => !x.isNew && buHas(x)).length, same: live.filter((x) => !x.isNew && !buHas(x)).length, skip: bu.items.filter(buIsSkip).length, off: bu.off.size };
};
// 撮り方の動く例の板（ゲームの詳細の画面を図にしたもの。実画像は使わない）
const buPgTop = (k) => `<span class="pg bu-c${k}"><span class="bu-num">${k}</span><span class="av"></span><span class="bu-ln s"></span><span class="bu-pl"><span class="bu-ln"></span><span class="bu-ln"></span><span class="bu-ln"></span></span></span>`;
const buPgBot = (k) => `<span class="pg bu-c${k}"><span class="bu-num">${k}</span><span class="bu-ln s"></span><span class="bu-ln"></span><span class="bu-pl">${[[1, 2, 3, 2, 1], [2, 3, 1, 3, 2], [3, 1, 2, 2, 3], [1, 1, 3, 2, 2]][k - 1].map((g) => `<i class="bu-g${g}"></i>`).join("")}</span></span>`;
const buViewBefore = () => `
  ${bu.error ? `<div class="note"><b>止まりました</b><p>${esc(bu.error)}</p></div>` : ""}
  ${BU_E && !buSample && !window.__BULK__ ? `<p class="note">この画面ではページの Claude を呼べないので、動画と画像を読めません。Android は Claude アプリではなく Chrome で開いてください。</p>` : ""}
  ${bu.noPicker ? `<div class="note"><b>この画面ではファイルを選べません</b><p>Android の Claude アプリは、ページからファイルを選ぶ画面を開けません。Chrome で claude.ai を開き、このボックスを開き直してください。</p><p class="url selectable">__APP_URL_box__</p></div>` : ""}
  <section class="wsec"><h2 class="sh">撮り方</h2><div class="panel">
    <ol class="how steps">
      <li><span class="pic stepno a1" role="img" aria-label="上の画面を左へ送り、1 体ごとに止める動き"><span class="bu-scr"><span class="strip">${[1, 2, 3, 4].map(buPgTop).join("")}</span><span class="finger"></span></span></span><div class="stx"><b>詳細の画面の上を、横に送って全員を見る</b><span>1 体ごとに少し（0.3 秒ほど）止める。止めずに送った画面は読めません</span></div></li>
      <li><span class="pic stepno a2" role="img" aria-label="下へスクロールしてサブスキルを出す動き"><span class="bu-scr"><span class="bu-tall">${buPgTop(1)}${buPgBot(1)}</span><span class="finger"></span></span></span><div class="stx"><b>下へスクロールする</b><span>サブスキルと食材が見える所まで</span></div></li>
      <li><span class="pic stepno a3" role="img" aria-label="下の画面のまま右へ送り、逆の順に戻る動き"><span class="bu-scr"><span class="strip">${[1, 2, 3, 4].map(buPgBot).join("")}</span><span class="finger"></span></span></span><div class="stx"><b>横に送って、逆の順に戻る</b><span>こちらも 1 体ごとに少し止める</span></div></li>
    </ol>
    <p class="muted">ボックスの全員を 1 本の動画で撮ってかまいません。数体だけなら、1 体につき詳細の画面の上と下のスクリーンショット 2 枚を、上・下の順に選んでもかまいません。動画と画像は端末の外に出しません。</p>
    <div class="picks"><button type="button" class="btn1" data-bu="pick"${BU_E && (buSample || window.__BULK__) ? "" : " disabled"}>動画を選ぶ</button><button type="button" class="btn2" data-bu="pick-img"${BU_E && (buSample || window.__BULK__) ? "" : " disabled"}>スクリーンショットを選ぶ</button></div>
    ${bu.resume && BU_E ? `<button type="button" class="btn2" data-bu="resume">前回の読み取り結果から続ける（${esc(new Date(bu.resume.at).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }))}、${bu.resume.n} 画面）</button>` : ""}
  </div></section>`;
// 経過（m:ss）
const buMmss = (t0) => { const s = Math.floor((performance.now() - (t0 ?? performance.now())) / 1000); return `経過 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
// 読み取りの進み：読む組の受け取った画面の数と経過。残りの見込みは下の 1 行（buEta）が全体で言う
const buReadProg = (p, bar) => {
  const got = p.list.reduce((n, b) => n + (b.got || 0), 0);
  return `<span class="bu-num">${got} / ${p.frames} 画面・${buMmss(p.start)}</span>${bar(got / (p.frames || 1))}`;
};
const buProgHtml = () => {
  const p = bu.prog || {}, order = ["load", "cut", "read"], at = order.indexOf(p.step);
  const row = (k, name, body) => { const i = order.indexOf(k); return `<div${i > at ? ' class="wait"' : ""}><span class="k">${name}</span><span class="v${i < at ? " ok" : ""}">${body}</span></div>`; }; // 名前と値の並び（部品の .kv。2026-12-03 backlog 34 周 7 の問い 1。前は .bu-st で名前の列 5.5em、名前 500、行の間 12px）
  const bar = (r) => `<div class="pbar"><i style="width:${Math.round(Math.min(1, r) * 100)}%"></i></div>`;
  // 切り出し：箱を解く（onInfo）までは動画の長さが分からないので「動画を開いています」。デコーダの形が途中で失敗したら「別の読み方でやり直しています」
  const cutNow = bu.cutRedo ? `別の読み方でやり直しています${p.dur ? bar((p.at || 0) / p.dur) : ""}` : p.dur ? `<span class="bu-num">${Math.floor(p.at || 0)} / ${Math.ceil(p.dur)} 秒</span>${bar((p.at || 0) / p.dur)}` : "動画を開いています";
  if (bu.src === "image") return `<div class="kv">${row("cut", "画像", at > 1 ? `<span class="bu-num">済み（${buFrames.length} 枚）</span>` : "画像を開いています")
    + row("read", "読み取り", at === 2 ? buReadProg(p, bar) : "画像を開いた後")}</div>`
    + `<p class="muted">${buEta()}。ほかのアプリに移ると止まるので、このページを前面に開いたままにしてください。</p>${buUseLine()}`;
  return `<div class="kv">${row("cut", "切り出し", at > 1 ? `<span class="bu-num">済み（${buFrames.length} 枚）</span>` : at === 1 ? cutNow : "動画を開いています")
    + row("read", "読み取り", at === 2 ? buReadProg(p, bar) : "切り出しの後")}</div>`
    + `<p class="muted">${buEta()}。ほかのアプリに移ると止まるので、このページを前面に開いたままにしてください。</p>${buUseLine()}`;
};
const buViewBusy = () => bu.prog?.step === "shot" ? `
  <section class="wsec"><h2 class="sh">画像を読み取っています</h2><div class="panel">
    <p class="muted"><span role="status">${bu.prog.n} 枚の画像を Claude が読んでいます。このページを前面に開いたままにしてください。</span> <span class="bu-num" id="bu-shot-sec">${buMmss(bu.prog.start)}</span></p>
  </div></section>` : `
  <section class="wsec"><h2 class="sh">読み取っています</h2><div class="panel">
    <div class="prog" id="bu-prog" data-step="${bu.prog?.step || ""}">${buProgHtml()}</div>
  </div></section>`;
const renderBulkProg = () => { const el = $("bu-prog"); if (el) { el.dataset.step = bu.prog?.step || ""; el.innerHTML = buProgHtml(); } else if (bu.view === "busy") renderBulk(); };
// 「更新する」は 1 回押しで DB に書く（2026-11-08 利用者「1 回で書くほうがよければ直す、でお願い」。前は 1 回目で確認の文を出し、2 回目で書いていた）
const buGo = (c) => `<div class="bu-go"><button type="button" class="btn1" data-bu="go"${c.add + c.upd && !bu.saving ? "" : " disabled"}>${bu.saving ? "更新しています…" : "更新する"}</button></div>`;
const buSrcName = () => bu.src === "image" ? "画像" : "動画";
// まとめて受け入れる段：見出しの下に内訳の 1 行と 1 体ずつの行（buNewRow、buUpdRow）
const buFmt = (f) => buIsIng(f) ? [f.oldIng ? buIng(f.oldIng) : "未登録", buIng(f.readIng)] : f.key === "sleep" ? [f.old == null ? "未登録" : buHours(f.old), buHours(f.read)] : f.key === "caught" ? [f.old == null ? "未登録" : buYmd(f.old), buYmd(f.read)] : f.key === "shiny" ? [f.old == null ? "未登録" : f.old ? "色違い" : "ふつう", f.read == null ? "—" : f.read ? "色違い" : "ふつう"] : [f.old ?? "未登録", f.read ?? "—"];
// 更新の行の変わる所：「項目 前 → 後」を「 / 」でつなぐ（2026-11-30 利用者「before → after / before → after / ... のフォーマットで揃えたい」。
//  前は名前・種族・Lv・せいかく・スキル Lv だけ前後を書き、サブスキルと食材は番号だけ）。アメ、眠った時間、EXP、SP は、ほかに変わる所が無いときだけ
const BU_MINOR = ["candy", "sleep", "exp", "sp", "caught", "field", "gender", "shiny"];
const buUpdSum = (it) => {
  const ch = it.fields.filter((f) => f.changed && !bu.skip.has(`${it.i}:${f.key}`));
  const main = ch.filter((f) => !BU_MINOR.includes(f.key));
  return (main.length ? main : ch).map((f) => { const [o, n] = buFmt(f); return `${f.key === "nick" ? "名前" : f.label} ${o} → ${n}`; }).join(" / ");
};
const buUpdKind = (it) => it.chg?.some((c) => /未確認/.test(c[0]) || (/^(Lv|種族)/.test(c[0]) && c[1] != null && (typeof c[1] === "number" ? c[2] < c[1] : true))) ? "fix" : it.cand ? "name" : "grow";
// 新規・更新の 1 体の行（2026-11-30 利用者。見本 docs/mock/34-bulk-row/ の 2 回目と、その後のコメント。docs/notes/ds-bulk-row.md の 3 回目）：
//  組の面（.same）の中の一覧の行（カードにしない。行の間は 1px の線）。頭は個体の行の見出し（identRowHead。おてつだいの面の上部と同じ形と情報）。
//  頭の下の段に、更新は変わる所（2 行まで）、どちらも右に区切りのボタン（新規「育成候補｜レギュラー｜除外」、更新「更新する｜除外」。閉じた形でも出す）。
//  新規は頭を押すとその場で中身（個体情報の部品を詰めた形 infoBrief。55-info.js）が開く。開けるのは 1 つずつ、開いた頭は貼り付かない。
//  更新は開かない（前後の値の表は出さない。利用者「更新は 展開なくしたいな」）。区切りのボタンと同じことを言う表示（頭の区分、「登録しません」）は出さない。
//  除外した行は個体の見出しと変わる所と中身を 45% に薄める（区切りのボタンは薄めない）
const BU_CHEV = `<span class="disc" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg></span>`; // 開閉の印（デザインシステムの .disc）
const buRowName = (it) => it.nickname || it.species || "名前が読めない";
const buSeg = (it, opts, cur, label) => `<span class="seg2" role="group" aria-label="${esc(label)}">${opts.map(([k, l]) => `<button type="button" class="${cur === k ? "on" : ""}" data-bset="${it.i}:${k}" aria-pressed="${cur === k}">${l}</button>`).join("")}</span>`;
const buNewRow = (it) => {
  const off = bu.off.has(it.i), open = bu.rows.has(it.i);
  return `<div class="bu-r bu-rn${off ? " bu-off" : ""}${open ? " open" : ""}" data-brow="${it.i}"><button type="button" class="bu-rh" data-bopen="${it.i}" aria-expanded="${open}" aria-controls="bu-rb-${it.i}">${identRowHead(buAsP(it))}${BU_CHEV}</button>
    <div class="bu-ft">${!it.species ? `<span class="bu-rs">種族が決まらない</span>` : ""}${buSeg(it, [["candidate", "育成候補"], ["regular", "レギュラー"], ["off", "除外"]], off ? "off" : buKindOf(it), `${buRowName(it)}の登録`)}</div>
    ${open ? `<div class="bu-rb" id="bu-rb-${it.i}">${infoBrief(buAsP(it))}</div>` : ""}</div>`;
};
const buUpdRow = (it) => {
  const off = bu.off.has(it.i);
  return `<div class="bu-r bu-ru${off ? " bu-off" : ""}" data-brow="${it.i}"><div class="bu-rh0">${identRowHead(buAsP(it))}</div>
    <div class="bu-ft"><span class="bu-rs">${esc(buUpdSum(it))}</span>${buSeg(it, [["upd", "更新する"], ["off", "除外"]], off ? "off" : "upd", `${buRowName(it)}の更新`)}</div></div>`;
};
// 「新規」「更新」の組は畳まず、要約の文の下に 1 体ずつの一覧をいつも出す（2026-11-30 利用者「新規/更新ともに、セクション単位では畳まなくていいんじゃないかなもう だいぶスリムになったし」。
//  前は組の見出しを押して開閉する「畳める組の見出し」、その前は「一覧を開く」の行）
const buFold = (k, list, row) => `<div class="lst"><div class="same">${list.map(row).join("")}</div></div>`;
const buViewDone = () => {
  const skips = bu.items.filter(buIsSkip);
  const rest = bu.items.filter((x) => !buIsSkip(x));
  // 新規の組：更新の選択肢を持つ個体（似た個体がボックスにいる）を先に
  //  更新を選んでも、行は新規の組に残す（選択肢を押し直せるように）
  const news = [...rest.filter(isAsk), ...rest.filter((x) => x.isNew && !isAsk(x))], upds = rest.filter((x) => !isAsk(x) && !x.isNew && buHas(x)), same = rest.filter((x) => !isAsk(x) && !x.isNew && !buHas(x));
  const c = buCounts();
  // 組の内訳は、見出しの右端に「名前 数」を並べる（2026-12-01 利用者「sticky header 直下の散文、構造かして header に追加したいな」。前は見出しの下の文）
  const gx = (xs) => { const t = xs.filter(([, n]) => n); return t.length ? `（${t.map(([l, n]) => `${l} ${n}`).join(" / ")}）` : ""; };
  const grp = (title, list, inner, ex = []) => list.length ? `<section class="bu-grp"><h2 class="sh">${title}<small>${list.length} 体${gx(ex)}</small></h2>${inner}</section>` : ""; // section の見出し（件数と内訳は右端の 1 つ。2026-12-02 backlog 34 周 5 の問い 3、4）
  const live = (xs) => xs.filter((x) => !bu.off.has(x.i));
  const nCand = live(news).filter((x) => x.isNew && buKindOf(x) === "candidate").length, nReg = live(news).filter((x) => x.isNew).length - nCand, nUp = live(news).filter((x) => !x.isNew).length;

  const uk = { grow: 0, fix: 0, name: 0 }; for (const x of live(upds)) uk[buUpdKind(x)]++;

  return `
  ${bu.shotErr ? `<div class="note"><b>画像を読めませんでした</b><p>${esc(bu.shotErr)}</p></div>` : ""}
  ${bu.error ? `<div class="note"><b>書き込めませんでした</b><p>${esc(bu.error)}</p></div>` : ""}
  ${bu.failed ? `<div class="note"><b>読み取れなかった画面があります</b><p>${bu.unread ? `そこにいた ${bu.unread} 体は` : "そこにいた個体は"}、今回は更新しません（次の一括更新で拾えます）。</p>${buBatches.some((x) => x.state !== "done") ? `<button type="button" class="btnt" data-bu="reread">読み直す</button>` : ""}</div>` : ""}
  <div class="panel">
    <div class="vals"><span class="val"><small>新規</small><b class="res">${c.add}</b></span><span class="val"><small>更新</small><b class="res">${c.upd}</b></span><span class="val"><small>変化なし</small><b class="res">${c.same}</b></span></div>
    ${buGo(c)}
    ${buUseLine()}
  </div>
  ${grp("スキップ", skips, `<div class="same">${skips.map((it) => `<div class="bu-row bu-sk">${identPic(buAsP(it))}<span class="bu-tx">${identText(buAsP(it))}<span class="why2">${esc(buSkipWhy(it))}</span></span><button type="button" class="btn2 shot" data-bshot="${it.i}">画像で更新</button></div>`).join("")}</div>`)}
  ${grp("新規", news, buFold("new", news, (x) => isAsk(x) ? buAskRow(x) : buNewRow(x)), [["育成候補", nCand], ["レギュラー", nReg], ["更新", nUp]])}
  ${grp("更新", upds, buFold("upd", upds, buUpdRow), [["増えた値", uk.grow], ["未確認を直す", uk.fix], ["名前", uk.name]])}
  ${same.length ? `<p class="plain">変わる所なし <b>${same.length}</b> 体</p>` : ""}
  <button type="button" class="btnt" data-bu="again">別の動画・画像で始め直す</button>`;
};
const buSavedDialog = () => `<div class="cdlg" role="dialog" aria-modal="true" aria-labelledby="bu-sh"><div><h2 id="bu-sh">更新しました</h2>
    <p>新規 <b>${bu.saved.add}</b> 体と更新 <b>${bu.saved.upd}</b> 体をボックスに反映しました。</p>
    <p>バックアップに反映されるまでの間は、「反映待ち」の印 <span class="bu-mk" role="img" aria-label="反映待ち">${CLOCK}</span> が付きます。<b>その間は、ボックスの一覧の上から、この一括登録をまとめて取り消せます。</b></p>
    <div class="row"><button type="button" class="btn1" data-bu="tobox">閉じる</button></div></div></div>`;
function renderBulk() {
  const el = $("bulk");
  if (!BU_E && !bu.error) { el.innerHTML = loading("読み込み中…"); return; }
  const v = { before: buViewBefore, busy: buViewBusy, done: buViewDone }[bu.view];
  el.innerHTML = `<div class="bu">${v()}${bu.saved ? buSavedDialog() : ""}${bu.pv ? buPvDialog() : ""}<div class="dock" id="bu-dock" inert><div class="bu-in">${bu.view === "done" ? buGo(buCounts()) : ""}</div></div></div>`;
  buWatch(); buMarkDif(el);
}
// 更新のダイアログ：今と更新した後で違う所に、両方の層で注意の枠を付ける
function buMarkDif(root) {
  for (const rb of root.querySelectorAll(".bu-pvc")) {
    const a = rb.querySelector(".bu-cb"), b = rb.querySelector(".bu-cv"); if (!a || !b) continue;
    for (const sel of [".iings > *", ".iskc", ".isubs > *", ".irows:last-of-type > .irw:first-child", ".nm .lv", ".nm .idn"]) {
      const A = [...a.querySelectorAll(sel)], B = [...b.querySelectorAll(sel)];
      B.forEach((n, k) => { if (A[k] && A[k].textContent.trim() !== n.textContent.trim()) { n.classList.add("bu-dx"); A[k].classList.add("bu-dx"); } });
    }
  }
}
// 下に貼り付く帯：上の「更新する」が面から外れたときだけ出す（デザインシステムの「下に貼り付く操作の帯」）
let buIO = null;
function buWatch() {
  buIO?.disconnect();
  const dock = $("bu-dock"), top = $("bulk").querySelector(".panel .bu-go");
  if (!dock) return;
  if (!top || bu.view !== "done") { dock.classList.remove("show"); return; }
  buIO = new IntersectionObserver(([en]) => {
    const show = !en.isIntersecting && !bu.dialog && !bu.saved && !bu.pv;
    dock.classList.toggle("show", show); dock.inert = !show;
    top.setAttribute("aria-hidden", String(show));
  }, { root: $("bulk-pane") });
  buIO.observe(top);
  if (bu.focus) { const box = bu.focus === "dock" ? dock : top; box.querySelector(`[data-bu="go"]`)?.focus({ preventScroll: true }); bu.focus = null; }
}

// ── 書き込み：変更の束を作り、DB に書き、ボックスに重ねる ──
function buOps() {
  const today = new Date().toISOString().slice(0, 10), KEY = BU_KEY_OF(), ops = [], ids = [];
  const sp = (name) => BU_DEX.species.find((s) => s.n === name);
  // サブスキルはいつも 5 枠、食材は 3 枠を書く。分からない枠は空のまま残す（計算は空の枠を「未登録」として止める。resolver.js）
  const subsOf = (it) => [0, 1, 2, 3, 4].map((k) => ({ unlock_level: BU_LOCK[k], name: buCur(BF(it, `sub${k}`), it) ?? null }));
  const ingsOf = (it) => [0, 1, 2].map((k) => { const x = buCur(BF(it, `ing${k}`), it); return x ? { slot_level: [1, 30, 60][k], key: KEY[x.name] || null, count: x.n } : { slot_level: [1, 30, 60][k], key: null, count: null }; });
  for (const it of bu.items) {
    if (bu.off.has(it.i) || buIsSkip(it)) continue;
    if (it.isNew) {
      const s = sp(it.species), skill = buCur(BF(it, "skill"), it), sid = it.newId; // id は照合のときに 1 度だけ決める（押し直しても同じ）
      const exp = SP_BY[it.species]?.exp ?? null;
      ops.push({ op: "add", at: ["pokemon"], value: { id: sid, nickname: it.nickname, label: it.nickname, species_ja: it.species, species_key: s?.key ?? null, level: buCur(BF(it, "level"), it),
        specialty: s?.spec ?? null, nature: buCur(BF(it, "nature"), it), subskills: subsOf(it), ingredients: ingsOf(it), main_skill: { name: skill, level: buCur(BF(it, "skill_level"), it) },
        sleep_together_minutes: buCur(BF(it, "sleep"), it), exp_to_next: buCur(BF(it, "exp"), it), exp_type: exp, candy: buCur(BF(it, "candy"), it), candy_recorded_at: today,
        ...(BF(it, "sp")?.read != null ? { screen: { sp: BF(it, "sp").read } } : {}), ...(BF(it, "caught")?.read != null ? { caught_at: BF(it, "caught").read } : {}), ...(BF(it, "field")?.read != null ? { caught_field: BF(it, "field").read } : {}), ...(BF(it, "gender")?.read != null ? { gender: BF(it, "gender").read } : {}), ...(BF(it, "shiny")?.read != null ? { shiny: BF(it, "shiny").read } : {}), ...(buKindOf(it) === "candidate" ? { status: "candidate" } : {}), recorded_at: today, source: "video", verified: true, verified_at: today } });
      ids.push(sid);
      continue;
    }
    if (!buHas(it)) continue;
    const id = it.match.id, P = data.db.pokemon.find((x) => x.id === id);
    if (!P) continue;
    const at = (...k) => ["pokemon", { id }, ...k];
    const set = (path, from, to) => { if (JSON.stringify(from ?? null) !== JSON.stringify(to ?? null)) ops.push({ op: "set", at: at(...path), from: from ?? null, to }); };
    const on = (key) => { const f = BF(it, key); return f && f.changed && !bu.skip.has(`${it.i}:${key}`) ? f : null; };
    let f;
    if ((f = on("nick"))) { set(["nickname"], P.nickname, f.read); if (P.label === P.nickname) set(["label"], P.label, f.read); }
    if ((f = on("species"))) { set(["species_ja"], P.species_ja, f.read); set(["species_key"], P.species_key, sp(f.read)?.key ?? null); }
    if ((f = on("level"))) set(["level"], P.level, f.read);
    if ((f = on("exp"))) set(["exp_to_next"], P.exp_to_next, f.read);
    if ((f = on("sleep"))) set(["sleep_together_minutes"], P.sleep_together_minutes, f.read);
    if ((f = on("caught")) && !P.caught_at) set(["caught_at"], P.caught_at, f.read); // 一度入ったら上書きしない
    if ((f = on("field")) && !P.caught_field) set(["caught_field"], P.caught_field, f.read); // 出会ったフィールドも同じ
    if ((f = on("gender")) && !P.gender) set(["gender"], P.gender, f.read); // 性別も同じ（2026-12-04 backlog 21）
    if ((f = on("shiny"))) set(["shiny"], P.shiny, f.read); // 色違い（読んだ方を採る。違うときは変わる所に出ている）
    if ((f = on("candy"))) { set(["candy"], P.candy, f.read); set(["candy_recorded_at"], P.candy_recorded_at, today); }
    if ((f = on("sp"))) set(["screen"], P.screen, { ...(P.screen || {}), sp: f.read });
    if ((f = on("nature"))) set(["nature"], P.nature, f.read);
    if ((f = on("skill"))) set(["main_skill", "name"], P.main_skill?.name, f.read);
    if ((f = on("skill_level"))) set(["main_skill", "level"], P.main_skill?.level, f.read);
    if ([0, 1, 2, 3, 4].some((k) => on(`sub${k}`))) set(["subskills"], P.subskills, subsOf(it));
    if ([0, 1, 2].some((k) => on(`ing${k}`))) set(["ingredients"], P.ingredients, ingsOf(it));
    set(["recorded_at"], P.recorded_at, today);
    if (!P.verified) { set(["verified"], P.verified, true); set(["verified_at"], P.verified_at, today); }
    ids.push(id);
  }
  return { ops, ids };
}
async function buSave() {
  bu.saving = true; bu.error = null; renderBulk();
  try {
    const { ops, ids } = buOps();
    if (!WB?.db) throw new Error("この画面では DB に書けません");
    const counts = buCounts();
    // 一括登録の束には印（kind、数、端末）を付ける。毎朝の反映までは、一覧の頭から束ごと取り消せる（10-list.js の bulkUndoRow。2026-11-11 利用者）
    const bundles = await WB.wb.queue(WB.db, WB_FILE, ops, new Date(), bu.batch || undefined, { kind: "bulk", counts: { add: counts.add, upd: counts.upd }, dev: buDev() });
    bulkNote(bundles);
    // 書いた束を、いま出しているボックスにも重ねる（開き直さなくても反映待ちの印が付く）
    data.db = WB.wb.applyOps(data.db, ops, { strict: false }).doc;
    for (const id of ids) PENDING.add(id);
    clearMemos(); sortRows();
    renderList();
    await uc5Pending(); // 食材活用の写しも、書いた値で作り直す
    bu.saved = counts;
    // 更新に使った読み取り結果は、続きの候補から外す
    WB.db.doc(`intake/last-${buDev()}`).update({ saved_at: new Date().toISOString() }).catch(() => {}); bu.resume = null;
  } catch (e) { bu.error = String(e?.message || e?.code || e); }
  finally { bu.saving = false; renderBulk(); if (bu.saved) requestAnimationFrame(() => $("bulk").querySelector(".cdlg .btn1")?.focus()); }
}

document.addEventListener("click", async (e) => {
  if (e.target.closest("[data-act='bulk']")) { openWork("bulk"); return; }
  const b = e.target.closest("#bulk [data-bu], #bulk [data-bpick], #bulk [data-bshot]"); if (!b) return;
  if (b.dataset.bshot != null) { buShotPick(+b.dataset.bshot); return; }
  if (b.dataset.bpick != null) { const [i, id] = b.dataset.bpick.split(":"); buChoose(+i, id); renderBulk(); $("bulk").querySelector(`[data-bpick="${b.dataset.bpick}"]`)?.focus({ preventScroll: true }); return; }
  const a = b.dataset.bu;
  if (a === "pick") buPick();
  else if (a === "pick-img") buPickImages();
  else if (a === "resume" && bu.resume) {
    const r = bu.resume; bu.src = r.src || "video"; bu.file = null; bu.cutBy = null; bu.rate = 1; bu.failed = r.failed || 0; buBatches = []; bu.error = null; bu.off.clear(); bu.skip.clear(); bu.saved = null; buScreens = r.screens; bu.seconds = r.seconds;
    buDecide(buScreens, bu.seconds);
    // 画像で読み直した結果も、同じ順に当て直す（読み取りの結果と同じ照合なので、同じ個体に当たる）
    bu.shots = [...(r.shots || [])]; for (const x of bu.shots) { try { buShotApply(x.screens, x.target); } catch (e2) { /* 当てられない画像の結果は飛ばす */ } }
    if (bu.shots.length) renderBulk();
  }
  else if (a === "reread") { bu.dialog = false; bu.off.clear(); bu.skip.clear(); await buHoldScreen(); try { bu.view = "busy"; renderBulk(); await buRead(buBatches.filter((x) => x.state !== "done")); buLog(); buDecide(buScreens, bu.seconds); } catch (e2) { bu.error = String(e2?.message || e2); bu.view = "before"; renderBulk(); } finally { buRelease(); } }
  else if (a === "go") buSave();
  else if (a === "again") { bu.view = "before"; bu.items = []; bu.error = null; bu.shotErr = null; renderBulk(); }
  else if (a === "tobox") { bu.saved = null; bu.view = "before"; bu.items = []; renderBulk(); closeWork(); } // 書き終えたら、作業の画面を閉じて開く前の面へ
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("#bulk [data-bkind]"); if (!b) return;
  const [i, k] = b.dataset.bkind.split(":"), it = bu.items.find((x) => x.i === +i); if (!it) return;
  it.kind = k; renderBulk(); $("bulk").querySelector(`[data-bkind="${i}:${k}"]`)?.focus({ preventScroll: true });
});
// Esc は確かめのダイアログの安全な側のボタン（このまま進む、戻る）と同じ
document.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; const x = $("bulk")?.querySelector('.cdlg [data-bu="tobox"]'); if (x) x.click(); });
// 新規の行の更新の選択肢（stacked list item）：選んでいない候補を選ぶとダイアログを開き、「更新する」で決める（やめれば描き直して前の形に戻す）。
//  選んでいる代表を押すと新規に戻す
stackedItem($("bulk"), {
  onToggle: ({ el, value, on }) => { const i = +el.dataset.bi; if (on) buPvOpen(i, value); else { buChoose(i, "new"); renderBulk(); } },
  onPick: ({ el, value }) => { const i = +el.dataset.bi, it = bu.items.find((x) => x.i === i); if (it?.chosen === value) return; buPvOpen(i, value); },
});
// 端末の「戻る」は「やめる」と同じ（デザインシステムの「重なりと戻る」。src/lib/overlay-back.js）
function buPvOpen(i, id) { bu.pv = { i, id, ov: overlayOpen(() => $("bulk")?.querySelector('.cdlg [data-bpv="no"]')?.click()) }; renderBulk(); requestAnimationFrame(() => $("bulk").querySelector('.cdlg [data-bpv="ok"]')?.focus()); }
// ダイアログの外（暗くした後ろ）を押しても、やめると同じ（2026-12-01 利用者「枠外タップでキャンセルしたい」。確かめのダイアログの例外）
document.addEventListener("click", (e) => {
  const b = e.target.closest("#bulk [data-bpv]") || (e.target.matches?.("#bulk .cdlg.bu-pv") ? $("bulk").querySelector('.cdlg [data-bpv="no"]') : null); if (!b) return;
  const pv = bu.pv; bu.pv = null; if (!pv) return;
  overlayClosed(pv.ov); // 「戻る」で閉じたときは何もしない
  if (b.dataset.bpv === "ok") { buChoose(pv.i, pv.id); const it = bu.items.find((x) => x.i === pv.i); if (it?.q?.misread && it.q.id === pv.id) bu.skip.add(`${pv.i}:nature`); }
  renderBulk(); $("bulk").querySelector(`.sli[data-bi="${pv.i}"] .sli-main`)?.focus({ preventScroll: true });
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("bulk")?.querySelector('.cdlg [data-bpv="no"]')?.click(); });
// 新規・更新の行の区切りのボタン：新規は区分か除外、更新は更新するか除外
document.addEventListener("click", (e) => {
  const b = e.target.closest("#bulk [data-bset]"); if (!b) return;
  const [i, k] = b.dataset.bset.split(":"), it = bu.items.find((x) => x.i === +i); if (!it) return;
  if (k === "off") bu.off.add(it.i); else { bu.off.delete(it.i); if (k !== "upd") it.kind = k; }
  renderBulk(); $("bulk").querySelector(`[data-bset="${b.dataset.bset}"]`)?.focus({ preventScroll: true });
});
// 新規の行の頭：押すとその場で中身を開く・閉じる。開いたときだけ中身を描く（94 体の中身を全部描かない）。開けるのは 1 つずつで、前の行は動きなしに閉じ、
//  押した行の頭が画面の同じ位置に残るよう面の縦の位置を合わせる。中身の高さと薄さを --duration で動かす（動きを減らす設定では止める）
const buRowNode = (it) => { const t = document.createElement("div"); t.innerHTML = isAsk(it) ? buAskRow(it) : buNewRow(it); buMarkDif(t); return t.firstElementChild; };
document.addEventListener("click", (e) => {
  const h = e.target.closest("#bulk [data-bopen]"); if (!h) return;
  const i = +h.dataset.bopen, row = h.closest(".bu-r"), it = bu.items.find((x) => x.i === i); if (!it || !row) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (bu.rows.has(i)) { // 閉じる：中身を縮めてから描き直す
    bu.rows.delete(i);
    const body = row.querySelector(".bu-rb"), done = () => { if (row.isConnected && !bu.rows.has(i)) { const nr = buRowNode(it); row.replaceWith(nr); nr.querySelector(".bu-rh").focus({ preventScroll: true }); } };
    row.querySelector(".bu-rh").setAttribute("aria-expanded", "false");
    if (!body || calm) done(); else body.animate([{ height: `${body.offsetHeight}px`, opacity: 1 }, { height: "0px", opacity: 0 }], { duration: 200, easing: "ease-out" }).finished.then(done, done);
    return;
  }
  const pane = $("bulk-pane"), y0 = row.getBoundingClientRect().top;
  for (const j of [...bu.rows]) { bu.rows.delete(j); const r = $("bulk").querySelector(`.bu-r[data-brow="${j}"]`), jt = bu.items.find((x) => x.i === j); if (r && jt) r.replaceWith(buRowNode(jt)); }
  bu.rows.add(i);
  const nr = buRowNode(it); row.replaceWith(nr);
  if (pane) pane.scrollTop += nr.getBoundingClientRect().top - y0;
  nr.querySelector(".bu-rh").focus({ preventScroll: true });
  const body = nr.querySelector(".bu-rb");
  if (body && !calm) body.animate([{ height: "0px", opacity: 0 }, { height: `${body.offsetHeight}px`, opacity: 1 }], { duration: 200, easing: "ease-out" });
});

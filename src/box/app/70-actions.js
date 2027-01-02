// ボックス 70-actions.js：操作（計算中の出し方、滑り終えてからの計算、パンくず、押す、スライダー）と起動。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える
// 押したらまず面を移し、計算は面に「計算中」を出してから次の描画で行う。
// 計算が終わるまで html[data-busy] を付ける（撮影はこれが外れるのを待つ）
const loading = (t = "計算中…") => `<p class="loading" role="status">${t}</p>`;
// f の中で長い計算を始めた所（比較の面の candCalc。data-busy="cand" に書き替え、1 体ずつ計算して終えたら外す）は、その印を消さない
//  印は呼ぶたびに別のもの（01-busy.js の busyTake。"1:<連番>"）を付け、終えたら自分の印だけを外す。ほかの計算（"uc5"、"cand" など）の印も、
//  続けて押した後の呼び出しの印も消さない
const later = (f, tag = busyTake("1")) => { requestAnimationFrame(() => setTimeout(() => { try { f(); } finally { busyOff(tag); } }, 0)); };
// 面を滑らせ始めたら、次の描画で計算する。
// 滑りは 00-base.js の slideTo（--duration）。滑り終わりは待たない（下の afterSlide。前は滑り終わりを待ってから計算していた）。
// 滑った後は中身を薄く出さない。滑らないとき（面が並ぶ幅）だけ .fin で薄く出す
let slideWait = null;
const fadeIn = (id) => { const el = $(id).firstElementChild; if (el) el.classList.add("fin"); }; // 食材活用は #growth の外（#uc5box）にあり、入れ物の側で薄く出す（box.html の .uc5w > .uc5）
const afterSlide = (moved, f, ids = []) => {
  const tag = busyTake("1"); // 取り消した前の呼び出しは、自分の印だけを外す（この呼び出しの印は残る）
  if (slideWait) slideWait.cancel();
  if (!moved) { slideWait = null; for (const id of ids) { $(id).innerHTML = loading(); delete $(id).dataset.key; } later(() => { f(); ids.forEach(fadeIn); }, tag); return; }
  // 滑り始めた次の描画で計算して描く。滑りは面の transform の動き（element.animate）で、
  //  描画の別の流れ（コンポジター）が動かすので、計算で止まらない。前は着くまで行き先の面が空のままで、着いてから中身が出た
  let done = false;
  slideWait = { cancel: () => { done = true; } };
  later(() => { if (done) return; slideWait = null; f(); }, tag);
};
// 3 枚目の面へ滑らせ始める前に、中身を行き先のものにする。行き先と同じもの（同じ面の種類と個体）を描いてあればそのまま、
//  違えば前の中身を消して「計算中…」（食材活用は「読み込み中…」。中のページの入れ物と同じ文と位置）にし、取ってある食材活用は隠す。計算は滑り始めた次の描画（afterSlide）
function prep3() {
  const g = $("growth");
  if (!g.hidden && g.dataset.key === thirdKey(current)) return;
  uc5Show(false); setGrowth(loading(third === "uc5" ? "読み込み中…" : "計算中…"));
}
// パンくずの 3 枚目の名前。面を滑らせる前に書き換える
const thirdName = () => ({ skill: "スキル", uc5: "食材活用", rank: "個体分析" })[third] ?? "個体情報";
// パンくずの帯: 見えている一番右の面までの道筋。手前の面は押すとその面へ、最後（いまの面）は太字
//  見えている面: 720px 未満は html[data-pane] の 1 枚、720〜1079px は 2 枚（一覧＋おてつだい か おてつだい＋3 枚目）、1080px 以上は 3 枚。個体を選んでいなければ一覧まで
function renderTopbar() {
  const row = rows.find((r) => r.p.id === current) || (REMOVED.has(current) ? { p: REMOVED.get(current).p } : null), pane = document.documentElement.dataset.pane || "list";
  const two = matchMedia("(min-width: 720px) and (max-width: 1079px), (horizontal-viewport-segments: 2)").matches, wide = !two && matchMedia("(min-width: 1080px)").matches;
  const seq = flowSeq(), i = Math.max(0, seq.indexOf(pane)), k = wide ? 3 : two ? 2 : 1;
  const depth = crumbDepth(seq, i, k, (seq === FLOWS.ind || seq === FLOWS.candd) && !row);
  // 一覧はどの道筋でも「ボックス」
  const NAME = { list: "ボックス", detail: row ? row.p.nickname || row.p.species_ja : "おてつだい", growth: thirdName(), cand: candName() };
  const items = crumbItems(seq.slice(0, depth + 1), k === 1);
  $("crumbs").innerHTML = items.map((x, j) => {
    if (x.more) return `<button type="button" class="more" data-go="${x.more.at(-1)}" aria-label="${esc(x.more.map((m) => NAME[m]).join(" › "))}">…</button><span aria-hidden="true">›</span>`;
    return j === items.length - 1 ? `<b aria-current="page">${esc(NAME[x])}</b>` : `<button type="button" data-go="${x}">${esc(NAME[x])}</button><span aria-hidden="true">›</span>`;
  }).join("");
}
// 一覧の頭の段：件数と並び、右に動画で一括更新（文字のボタン）と歯車（バックアップ。保存できなかった変更があれば注意の点）
const GEAR = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`;
// パンくずの帯の右端の歯車。
//  どの面でも同じ位置に出し、押すと部品「メニュー」（36-menu.js の openCMenu）に「チャットで相談」（個体か系統を開いているときだけ。38-consult.js）、「画像で保存」（おてつだいを開いているときだけ。56-card.js）、「ボックス更新」「バックアップ設定」「ライセンス」を出す。項目を押すと作業の画面（05-navstate.js の openWork）で開く。
//  一括更新を途中で閉じていれば、項目に「読み取り中」「確かめ待ち」を添える。作業の画面を開いている間は、歯車を出さない
//  保存できなかった変更（WB.failed）があるときは、歯車とメニューの項目に --err の点を付ける（前は一覧の頭の段の歯車に付けていた）
function renderGear() {
  const bad = !!WB?.failed?.length, g = $("gear");
  g.innerHTML = `${GEAR}${bad ? `<i class="dot"></i>` : ""}`;
  g.setAttribute("aria-label", `設定${bad ? "（保存できなかった変更があります）" : ""}`);
}
// お試しモードの印：帯の歯車の左に「お試し」の札。押すとバックアップの面（自分専用モードへの案内）を開く。
//  歯車の注意の点（保存できなかった変更、--warn）とは分ける（Fable のレビュー 2026-12-16）
$("trialb").hidden = !TRIAL;
$("gear").addEventListener("click", (e) => {
  const bad = !!WB?.failed?.length;
  const st = bu.view === "busy" ? "読み取り中" : bu.view === "done" && !bu.saved && bu.items.length ? "確かめ待ち" : "";
  openCMenu(e.currentTarget, `${consultItem()}${cardItem()}<button type="button" role="menuitem" data-act="bulk">${MI_BULK}ボックス更新${st ? `<small>${st}</small>` : ""}</button><button type="button" role="menuitem" data-act="backup">${MI_BACKUP}${TRIAL ? "お試しモード" : "バックアップ設定"}${bad ? `<i class="dot" aria-hidden="true"></i>` : ""}</button><button type="button" role="menuitem" data-act="license">${MI_LICENSE}ライセンス</button>`);
});
new MutationObserver(renderTopbar).observe(document.documentElement, { attributes: true, attributeFilter: ["data-pane", "data-flow"] });
addEventListener("resize", renderTopbar);
function setCrumb() {
  renderTopbar();
  $("growth-pane").setAttribute("aria-label", third === "skill" ? "スキルの確率分布" : third === "uc5" ? "食材活用" : third === "rank" ? "個体分析" : "個体情報");
}
$("list").addEventListener("click", (e) => {
  // 受けるのは個体のタイル（data-id を持つボタン）だけ。系統のタイル（.ftile）は 35-cand.js が受ける。図鑑の押せないタイル（div.tile.off）と
  //  読み込み中の札（div.tile.skel）は受けない
  const b = e.target.closest("button.tile[data-id]:not(.ftile)"); if (!b) return;
  setCurrent(b.dataset.id);
  delete st[current]; envReset(); lvReset(current); setDet(null); setLvsec("sim"); setBand("aw"); // 開き直すと初めの値。産量の詳細は閉じる
  document.documentElement.dataset.flow = "ind";
  // 一覧は描き直さず、選択の印だけを付け替える
  for (const el of $("list").querySelectorAll(".tile")) el.setAttribute("aria-current", String(el.dataset.id === current));
  // 同じ個体を押し直したときは、開いている食材活用のページを残す。ほかの個体なら 3 枚目を個体情報に戻して空にし、取ってある食材活用は隠す
  if (!(third === "uc5" && uc5Frame())) { setThird("info"); setGrowth(""); uc5Show(false); } setCrumb();
  afterSlide(showPane("detail"), () => { renderDetail(); renderGrowth(); }, ["detail"]);
});
$("detail").addEventListener("click", (e) => {
  // おてつだい結果の時間帯。押した後のフォーカスは同じボタンへ
  // 産量の指標の詳細（食材、スキル）：押すと値の行の下に開く。同じ指標をもう一度押すと閉じる
  const ls = e.target.closest("[data-lvsec]"); if (ls) { // シミュレーション設定とレベリングの切り替え
    const h0 = $("detail").querySelector(".lvsw")?.offsetHeight ?? 0; // 前に見えていた中身の高さ（隠れた方は高さを持たない）
    setLvsec(ls.dataset.lvsec); renderDetail(); $("detail").querySelector("[data-lvsec]")?.focus({ preventScroll: true });
    // 動き：道は動かさず、道の下の中身を横に滑らせて入れ替える。レベリングへは右から、シミュレーション設定へは左から入る。高さは変わらない
    //  高さは滑りと一緒に動かす。動きを減らす設定では動かさない（element.animate は CSS の設定で止まらない）
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const d = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--duration")) || 200, dir = LVSEC === "lv" ? 1 : -1, o = { duration: d, easing: "ease-out" };
      const cnd = $("detail").querySelector(".cnd"), inP = cnd?.querySelector(`[data-lvp="${LVSEC}"]`), outP = cnd?.querySelector(`[data-lvp]:not([data-lvp="${LVSEC}"])`);
      inP?.animate({ transform: [`translateX(${dir * 100}%)`, "translateX(0)"] }, o);
      outP?.animate({ transform: ["translateX(0)", `translateX(${-dir * 100}%)`], visibility: ["visible", "visible"], height: [`${h0}px`, `${h0}px`] }, o);
      // card の高さは見えている方の中身で決まる。切り替えの間に前の高さから今の高さへ動かす
      const sw = cnd?.querySelector(".lvsw"), h1 = sw?.offsetHeight ?? 0;
      if (sw && h0 && h0 !== h1) sw.animate({ height: [`${h0}px`, `${h1}px`] }, o);
      cnd?.querySelector(".lvt > :not([aria-hidden])")?.animate({ opacity: [0, 1] }, o);
    }
    return;
  }
  const dt = e.target.closest("[data-det]");
  if (dt) { const snap = yvalsSnap(); setDet(DET === dt.dataset.det ? null : dt.dataset.det); renderDetail(); yvalsAnim(snap); kiraStop(); $("detail").querySelector(`[data-det="${dt.dataset.det}"]`)?.focus({ preventScroll: true }); return; }
  const bd = e.target.closest("[data-band]");
  //  「起床中」「睡眠中」の 2 つのボタン。押すとその時間帯、もう一度押すと 1 日に戻る
  if (bd) { const b2 = bd.dataset.band; setBand(BAND === b2 ? "day" : b2); renderDetail(); if (third === "skill" || third === "rank") renderGrowth(); /* 確率分布と個体分析の面も時間帯に合わせる */ $("detail").querySelector(`[data-band="${b2}"]`)?.focus({ preventScroll: true }); return; }
  // 銀種・金種（計算レベルによらず 1 つの値。育成計画の条件と同じ値）
  const sd = e.target.closest("[data-seed]");
  if (sd) { const c = cond(current), k = sd.dataset.seed; c[k] = !c[k]; renderDetail(); renderGrowth(); $("detail").querySelector(`[data-seed="${sd.dataset.seed}"]`)?.focus({ preventScroll: true }); return; }
  // おてつだいボーナスの数（increment chip）。自分の開放分と同じ数になったら中立（hb を持たない）に戻す
  const hbb = e.target.closest("button[data-hb]");
  if (hbb) {
    if (hbb.disabled) return;
    const c = cond(current); let ind; try { [ind] = loadInd(current); } catch (err) { return; }
    const own = ownHelpBonus(ind), v = Math.min(U.HELP_BONUS_MAX, Math.max(own, ind.help_bonus + +hbb.dataset.d));
    if (v === own) delete c.hb; else c.hb = v;
    const refocus = document.activeElement === hbb;
    renderDetail(); renderGrowth();
    if (refocus) { const nb = $("detail").querySelector(`button[data-hb][data-d="${hbb.dataset.d}"]`); if (nb && !nb.disabled) nb.focus({ preventScroll: true }); }
    return;
  }
  // 真っ白ミント
  const mt = e.target.closest("[data-mint]");
  if (mt) { const c = cond(current); c.mint = !c.mint; renderDetail(); renderGrowth(); $("detail").querySelector("[data-mint]")?.focus({ preventScroll: true }); return; }
  const b = e.target.closest("[data-act]"); if (!b) return;
  if (b.dataset.act === "skill" || b.dataset.act === "uc5" || b.dataset.act === "info" || b.dataset.act === "rank") {
    if (b.dataset.act === "rank") setAnK(DET);
    setThird(b.dataset.act); setCrumb();
    // 同じ個体・同じ計算レベルの食材活用を取ってあれば、読み込み直さずに見せて面を移すだけ
    if (third === "uc5" && uc5Frame()) { uc5Show(true); setGrowth(""); uc5Sync(); showPane("growth"); return; }
    prep3();
    afterSlide(showPane("growth"), () => { renderGrowth(); }, ["growth"]); return;
  }
  if (["camp", "sneaky", "sim-reset"].includes(b.dataset.act)) envOthers("detail"); // アプリ全体で 1 つの条件は、並んで見えるレギュラー選抜にもそろえる
  if (b.dataset.act === "camp") setCampAll(!CAMP); // 隠している食材活用にも渡す
  if (b.dataset.act === "sneaky") setSneaky(!SNEAKY);
  if (b.dataset.act === "fav") setFav(!FAV);
  if (b.dataset.act === "sim-reset") { if (LVSEC === "lv") lvReset(current); else { Object.assign(cond(current), simNeutral()); envReset(); } uc5Sync(); } // 見えている方（シミュレーションかレベリング）の仮定をすべて外す
  renderDetail();
  if (!(b.dataset.act === "camp" && third === "uc5")) renderGrowth(); // 食材活用はキャンチケを setCamp で受け取るので、作り直さない
});
// アプリ全体で 1 つの条件（いいキャンプチケット、常時いつのまに育成、おてつだいスピードダウン）を片方の面で替えたら、もう片方の面も描き直す
//  from は替えた側。描き直すのは、その面が今の道筋にあるときだけ
function envOthers(from) {
  const flow = document.documentElement.dataset.flow ?? "";
  if (from !== "cand" && flow.startsWith("cand") && candFam) queueMicrotask(() => renderCand()); // 押した側が値を替え終えてから
  if (from !== "detail" && flow === "candd" && current != null) { renderDetail(); renderGrowth(); }
}
// 道の点（ラジオ）を押すと、その Lv を見せ、計算できればおてつだいの計算レベルにする。週の段と計算の設定（睡眠EXPボーナス、チケット、ものひろい）は 30-growth.js が受ける
$("growth").addEventListener("click", (e) => {
  if (e.target.closest('[data-act="cumul"]')) { setCumul(!cumul); renderGrowth(); $("growth").querySelector('[data-act="cumul"]')?.focus({ preventScroll: true }); return; } // 描き直した後も焦点を戻す（いいキャンプチケットと同じ）
  // 確率分布の面のいいキャンプチケット（値はアプリ全体で 1 つ）。おてつだいの面と、隠している食材活用にもそろえる
  if (e.target.closest('[data-act="camp3"]')) { setCampAll(!CAMP); renderGrowth(); renderDetail(); $("growth").querySelector('[data-act="camp3"]')?.focus({ preventScroll: true }); return; }
});
// 計算レベル：選んだ Lv の育成後で計算する。札（たね、進化ブースト）は自動で入れない
$("detail").addEventListener("click", (e) => {
  const b = e.target.closest("[data-clv]"); if (!b || b.disabled) return;
  const c = cond(current), t = b.dataset.clv ? +b.dataset.clv : null;
  try { if (t != null) loadInd(current, t); c.lv = t; } catch (err) { c.lv = null; }
  renderDetail(); if (third === "rank") renderGrowth();
  $("detail").querySelector(`[data-clv="${b.dataset.clv}"]`)?.focus({ preventScroll: true });
});
// 育成計画の目標は、おてつだいの計算レベル。道は見せるだけで押せない
// 稼働時間のスライダー：動かしている間も、値の部分だけを計算し直して差し替える（スライダーは描き直さない）
let raf = 0;
$("detail").addEventListener("input", (e) => {
  const i = e.target.closest("input[type=range]"); if (!i) return;
  const k = i.dataset.k, c = cond(current);
  c[k === "aw" ? "awake" : "sleep"] = +i.value; wkOut(i.nextElementSibling, +i.value, k === "aw" ? U.DEFAULTS.awake_min : U.DEFAULTS.sleep_min); // 印は計算の既定の時間と比べる（条件の組の仮定の印）
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    patchResult(current);
    if ((k === "sl") === (skMode() === "sleep")) syncSkill3(); // 3 枚目の確率分布（見ている時間帯の方）も一緒に動かす
    if (k === "aw") uc5Api()?.setAwake(c.awake); // 食材活用は起床中
  });
});
// 指を離したら、育成計画の札の「1日のおてつだい」も今の稼働時間で計算し直す
$("detail").addEventListener("change", (e) => {
  if (e.target.closest("input[type=range]")) renderGrowth();
  // 眠った時間（育成計画の条件と同じ値。今の Lv でも効く）
  const ge = e.target.closest("select[data-gevo]"); // 進化（行き先。今の種族なら進化させない）
  if (ge) { const c = cond(current), p = rows.find((r) => r.p.id === current).p, on = ge.value !== p.species_ja; Object.assign(c, { fevo: on, evo: on ? ge.value : null }); renderDetail(); renderGrowth(); return; }
  const sd = e.target.closest("select[data-spd]"); // おてつだいスピードダウン（アプリ全体で 1 つ）
  if (sd) { setSpd(+sd.value); renderDetail(); renderGrowth(); envOthers("detail"); return; }
  const sl = e.target.closest("select[data-slept]");
  if (sl) { const v = sl.value; cond(current).slept = v === "now" ? "now" : +v; renderDetail(); renderGrowth(); } // 選ぶ札には焦点を戻さない
});

// 画面の大きさが変わったら、確率分布のグラフの高さを合わせ直す
let rz3 = 0;
window.addEventListener("resize", () => { clearTimeout(rz3); rz3 = setTimeout(() => { if (third === "skill") syncSkill3(); }, 150); });
// パンくずで手前の面へ戻る
document.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) showPane(b.dataset.go); });

// 反映待ちの変更。DB の changes/<id> の束を、正本（同梱した data/my-pokemon.json）の上に重ねて出す。
//  重ねた束が触る個体は PENDING に入れ、一覧の札に「反映待ち」の印を付ける。error のある束（当てられなかった）は WB.failed に置く。
//  DB が使えない（能力が渡らない、読めない、5 秒で答えない）ときは、正本のまま出す。
//  お試しモード（TRIAL）では正本は空の雛形なので、正本のまま出すと手持ちが 0 体に見え、登録し直すと重複する。読めなければ投げて、start が読めない面を出す
//  （束が多いと読むのに時間がかかるので、お試しでは 20 秒まで待つ）
const WB_FILE = "user/my-pokemon.json";
const PENDING = new Set();
let WB = null;
renderGear(); // 読み込む前から帯に歯車を出す（点は WB が決まってから renderList が付け直す）
// 反映待ちの一括登録（47-bulk.js が書いた kind: "bulk" の束）：batch → { ids（分けた束の id）, counts, dev }。毎朝の反映までは、一覧の頭から束ごと取り消せる
const BULKS = new Map();
let BASE_DB = null; // 正本の写し（取り消した後に、残りの束を重ね直す）
function bulkNote(bundles) {
  for (const b of bundles || []) { if (b.kind !== "bulk") continue; const k = b.batch || b.id, x = BULKS.get(k) || { ids: [], counts: b.counts || null, dev: b.dev || null, at: b.created_at || null }; if (!x.ids.includes(b.id)) x.ids.push(b.id); BULKS.set(k, x); }
}
// 束を DB から消し、正本に残りの束を重ね直す（新しい画面は作らない）。
//  更新し終えた時点で読み取り結果は消しているので、取り消すと戻れない。押したときに確認を出す（47-bulk.js の buConfirm）
async function bulkUndo(k) {
  const x = BULKS.get(k); if (!x || !WB?.db) return;
  for (const id of x.ids) await WB.db.collection(WB.wb.COLLECTION).doc(id).delete();
  await buForget(); // 読み取りの答えも捨てる（47-bulk.js）。選び直した同じ動画を、前の答えで済ませない
  bu.resume = undefined; bu.saved = null; bu.view = "before"; bu.items = [];
  PENDING.clear(); REMOVED.clear(); BULKS.clear();
  data.db = await overlayPending(structuredClone(BASE_DB));
  clearMemos(); sortRows(); renderList();
  await uc5Pending(true);
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-bulkundo]"); if (!b) return;
  if (!(await buConfirm({ title: "一括登録を取り消しますか", body: "読み取った結果は残っていないので、もう一度登録するときは動画・画像を選び直します。", ok: "取り消す" }))) return;
  b.disabled = true;
  try { await bulkUndo(b.dataset.bulkundo); } catch (e2) { b.disabled = false; console.warn("一括登録を取り消せなかった", e2); }
});
// 起動の時刻の記録。段ごとの時刻（ページを開いてからの ms）と、主なファイルの読み込み、
//  端末と通信の種類を、描き終えた後に DB の diag/boot-<端末>（47-bulk.js の buDev）へ書く。前の 10 回は合計の時間だけ残す。書けなくても何もしない
const BOOT = { at: new Date().toISOString(), marks: [] };
const bootMark = (k) => BOOT.marks.push([k, Math.round(performance.now())]);
async function bootSave() {
  try {
    const nav = performance.getEntriesByType("navigation")[0];
    const res = performance.getEntriesByType("resource"), short = (u) => u.replace(location.origin + location.pathname.replace(/[^/]*$/, ""), "");
    const files = res.filter((e) => !/\/img\//.test(e.name)).map((e) => [short(e.name), Math.round(e.startTime), Math.round(e.duration), e.transferSize || 0, e.decodedBodySize || 0]);
    const imgs = res.filter((e) => /\/img\//.test(e.name));
    const doc = { ...BOOT, ua: navigator.userAgent, net: navigator.connection?.effectiveType ?? null,
      nav: nav ? { responseStart: Math.round(nav.responseStart), responseEnd: Math.round(nav.responseEnd), domInteractive: Math.round(nav.domInteractive), domContentLoaded: Math.round(nav.domContentLoadedEventEnd) } : null,
      files, imgs: imgs.length ? [imgs.length, Math.round(Math.min(...imgs.map((e) => e.startTime))), Math.round(Math.max(...imgs.map((e) => e.startTime + e.duration)))] : null };
    const cdb = WB?.db ?? await within(window.claude.use("db"), 5000);
    if (!cdb) return;
    const ref = cdb.doc(`diag/boot-${buDev()}`), old = await within(ref.get(), 5000).catch(() => null);
    const prev = old?.exists ? old.data() : null, last = prev?.marks?.at(-1);
    doc.history = [...(prev?.history ?? []), ...(last ? [[prev.at, last[1]]] : [])].slice(-10);
    await within(ref.set(doc), 5000);
  } catch (e) { /* 記録だけなので、失敗しても起動には響かせない */ }
}
const within = (pr, ms) => Promise.race([pr, new Promise((_, ng) => setTimeout(() => ng(new Error("timeout")), ms))]);
// DB の反映待ちの束と、正本に当てた束の id の控え（同梱。予定のタスクが当てて、まだ DB から消していない束は重ねない）を読む。
//  起動では、正本のデータの読み込みと同時に始める
async function pendingRead() {
  const cdb = await within(window.claude.use("db"), 5000);
  bootMark("db");
  if (!cdb) return null;
  const [wb, applied] = await Promise.all([import("./lib/writeback.js"),
    fetch("data/applied-changes.json").then((x) => (x.ok ? x.json() : { ids: [] })).catch(() => ({ ids: [] }))]);
  bootMark("writeback.js");
  const all = await within(wb.pending(cdb), TRIAL ? 20000 : 5000), bundles = all.filter((b) => b.file === WB_FILE);
  bootMark("束を読んだ");
  return { cdb, wb, bundles, applied, all };
}
async function overlayPending(json, pre = pendingRead()) {
  try {
    const x = await pre;
    if (!x) { if (TRIAL) throw new Error("お試しモードで DB を使えない"); return json; }
    const { cdb, wb, bundles, applied } = x;
    // 重ね方は calc/js/box.js の overlayDb（チャットの scripts/pokesleep.mjs の --pending も同じものを使う）
    const r = BX.overlayDb(wb, json, bundles, applied.ids || []);
    for (const id of r.changed) PENDING.add(id);
    // 削除の束（48-remove.js）：消した個体を、一覧の後ろの「削除待ち」に残す（取り消せるように）
    for (const [id, x] of r.removed) { REMOVED.set(id, { ...x, was: PENDING.has(id) }); PENDING.add(id); }
    bulkNote(r.pending);
    WB = { db: cdb, wb, pending: r.pending, failed: r.failed, raw: bundles };
    return r.db;
  } catch (e) { if (TRIAL) throw e; return json; }
}
// 手持ちの指紋（calc/js/box.js の stateSum）を DB の meta/state に書く。一覧を描き直すたびに呼ぶ（10-list.js の renderList）。
//  変えたことは束になって一覧の描き直しに届くので、1 秒待ってまとめ、前に書いた指紋と同じなら書かない。
//  バックアップと自分専用モードへの移行は、束を当てた後の user/ の指紋がこれと合うときだけ束を消す（docs/writeback-runbook.md、docs/user-runbook.md）
let stateT = 0, stateLast = null;
function stateMark() {
  if (!WB?.db || !data?.db || !BX?.stateSum) return;
  clearTimeout(stateT);
  stateT = setTimeout(async () => {
    try {
      const s = await BX.stateSum(data.db);
      if (s.hash === stateLast) return;
      await within(WB.db.doc("meta/state").set({ at: new Date().toISOString(), ...s }), 5000);
      stateLast = s.hash;
    } catch (e) { /* 書けない画面（閲覧だけ）では書かない。次の描き直しで書き直す */ }
  }, 1000);
}
// お試しモードでは束が DB にたまり続ける（バックアップが無い）。開いたときに、7 日より前の束を少ない束に畳む（src/lib/writeback.js の fold。中身の結果は同じ）。
//  一括登録の束は一覧の頭から取り消せるよう畳まない。畳んだ束を書き終えてから元の束を消す（途中で止まっても、元の束は畳んだ束の folded で重ねない）。
//  消すのは 1 回に 300 件まで（DB の呼び出しの回数の上限に当たらないよう）。残りは次に開いたときに消す
const FOLD_MIN = 300, FOLD_DAYS = 7, FOLD_DEL = 300;
async function foldOld() {
  if (!TRIAL || !WB?.db || (WB.raw?.length ?? 0) < FOLD_MIN) return;
  try {
    const cutoff = new Date(Date.now() - FOLD_DAYS * 864e5).toISOString();
    const left = new Set(WB.raw.flatMap((b) => b.folded || []).filter((id) => WB.raw.some((b) => b.id === id)));
    const { folds, gone } = WB.wb.fold(WB.raw, cutoff, { file: WB_FILE, keep: (b) => b.kind === "bulk" });
    const coll = WB.db.collection(WB.wb.COLLECTION);
    for (const f of folds) await within(coll.doc(f.id).set(f), 5000);
    for (const id of [...left, ...gone].slice(0, FOLD_DEL)) await within(coll.doc(id).delete(), 5000);
  } catch (e) { console.warn("束を畳めなかった", e); }
}
// 反映待ちの束があるときは、食材活用の個体の写しも、重ねた個体から作り直す。
//  写しは build のときの正本から作る（uc5/kit/data.js）。作り直しには図鑑（calc/uc5-dex.json、約 290KB）が要るので、反映待ちがあるときだけ読む
// 食材活用の個体の写し（uc5/kit/data.js、約 370KB）。一覧には要らないので、起動では待たずに描き終えた後で読む。使うのは、おてつだいの面の「食材活用」の
//  入口（押せるかと理由）と 3 枚目の食材活用。届く前に描いた面は、届いたら描き直す。続きから開く面がそれを使うなら、起動で待つ（start）。1 回だけ読む
let uc5P = null;
function uc5DataLoad() {
  return (uc5P ??= (async () => {
    busyOn("uc5"); // 撮影は、写しが届いて描き直すまで待つ（ほかの計算が印を付けて外しても、この印は残る。01-busy.js）
    try {
      const t = await (await fetch("uc5/kit/data.js")).text(), ds = JSON.parse(t.slice(t.indexOf("=") + 1).trim().replace(/;$/, ""));
      setUc5({ UC5: { ok: new Set(ds.members.map((m) => m.id)), why: new Map(ds.meta.excluded.map((x) => [x.id, x.reason])) },
        DS5: ds }); // DS5 は食材活用を開くときに写して渡す（50-uc5.js の uc5Open）
      await uc5Pending();
    } catch (e) { setUc5({ UC5: null, DS5: null }); }
    try { if (current != null && rows.some((r) => r.p.id === current)) { renderDetail(); renderGrowth(); } } catch (e) { console.warn("食材活用の写しの後の描き直し", e); }
    busyOff("uc5");
  })());
}
async function uc5Pending(force = false) {
  if ((!PENDING.size && !force) || !D5 || !DS5) return;
  try {
    const dex = await (await fetch("calc/uc5-dex.json")).json();
    const ds = D5.buildDS({ db: data.db, species: data.species, evolution: data.evolution, dex, builtAt: DS5.meta?.built_at ?? null });
    setUc5({ DS5: ds, UC5: { ok: new Set(ds.members.map((m) => m.id)), why: new Map(ds.meta.excluded.map((x) => [x.id, x.reason])) } });
    uc5Box.querySelector(".uc5")?.uc5?.destroy(); uc5Box.innerHTML = ""; // 開いていた食材活用は前の写しなので捨てる（次に開くときに作り直す）
  } catch (e) { /* 作り直せなければ、前の写しのまま */ }
}
async function start() {
  bootMark("start");
  const claude = window.claude;
  const user = claude && claude.use ? await claude.use("user") : null;
  bootMark("user");
  if (!user) {
    $("list").innerHTML = empty("サインインしていない", "手持ちの個体は、Claude にサインインしたオーナーだけが見られます。");
    setState("signed-out"); return;
  }
  try {
    const get = async (f) => { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); };
    const pre = pendingRead().catch(() => null); // DB の束は、データと同時に読み始める
    // 計算の部品はまとめて読む。
    //  skill-ja：比較の面の軸の絵（比べる種族のメインスキルの日本語名。35-cand.js の candAxes）。uc5data：食材活用に育成後のエースを渡すときと、育成計画の食材セレクトの候補
    const [db, species, evolution, ings, img, u, g, py, skj, d5, rz, bx] = await Promise.all([get("data/my-pokemon.json"), get("data/species.json"), get("data/evolution.json"), get("data/ingredients.json").catch(() => null), get("img/index.json").then(async (j) => { bootMark("絵の一覧"); await loadPack(j); bootMark("絵の束"); return j; }),
      import("./calc/uc1.js"), import("./calc/growth.js"), import("./calc/py.js"), import("./calc/skill-ja.js").catch(() => null), import("./calc/uc5data.js").catch(() => null), import("./calc/resolver.js"), import("./calc/box.js")]); // box：画面と同じ数を出す計算（チャットも使う）。resolver：進化のたどり方（evoReachKeys。uc1.js が読むものと同じ module）
    bootMark("データと計算");
    setSKJ(skj?.skillJa ?? null); setUc5({ D5: d5 }); setIngE(ings); // ings：食材 1 個のエナジー（産量の枠のエナジー。22-rating.js）
    BASE_DB = structuredClone(db);
    // ラティオスとラティアスを一緒に編成する前提。チームの条件 TEAM_BOX（calc/js/uc1.js）を既定にした関数に差し替える（build とチャットも同じ条件を渡す）
    setBase({ U: { ...u, ...u.withTeam(u.TEAM_BOX), evoReachKeys: rz.evoReachKeys } }); if (D5) setUc5({ D5: { ...D5, ...D5.withTeam(u.TEAM_BOX) } }); setBase({ G: g, P: py, BX: bx }); setBase({ data: { db: await overlayPending(structuredClone(db), pre), species, evolution } }); setBase({ IMG: img }); clearMemos();
    bootMark("重ねた");
    setBase({ SP_BY: Object.fromEntries(species.species.map((s) => [s.name_ja, s])) });
    // 並び順の既定は SP 順。SP（ゲーム画面の値）の無い個体は後ろに Lv 順
    sortRows(); // 00-base.js
  } catch (e) {
    // お試しモードでは手持ちが DB の中にだけあるので、読めないことをはっきり出し、空のボックスとして使わせない
    $("list").innerHTML = TRIAL ? `<div class="empty err"><b>ボックスの中のデータを読めませんでした</b><p>お試しモードの手持ちは、このボックスの中にだけあります。読めないまま開くと手持ちが空に見えるので、ここで止めています。少し待ってから読み直してください。</p><button type="button" class="btn2" data-act="reload">読み直す</button></div>`
      : empty("読み込み失敗", "個体のデータを読み込めませんでした。開き直しても直らなければ、チャットで知らせてください。", true);
    setState("error"); return;
  }
  // 読み込み中の札（.tile.skel）とタイルは同じ位置なので、薄くせずにそのまま差し替える。「読み込み中…」の行も同じ位置で「93 体・SP 順」に替わる
  renderList();
  bootMark("一覧");
  document.documentElement.dataset.pane = "list";
  // 読み込み直しや開き直しの前の面と個体に戻す
  // 続きから開く面が食材活用の写しを使う（おてつだいの面、3 枚目）なら、写しを待ってから戻す（戻した後に入口が変わらないように）
  const sv = navRead();
  if (sv?.ind != null && ["detail", "growth"].includes(sv.pane)) { await uc5DataLoad(); bootMark("食材活用の写し"); }
  navRestore();
  bootMark("前の面");
  await Promise.all([...document.images].map((i) => i.complete || new Promise((ok) => { i.onload = i.onerror = ok; })));
  bootMark("絵");
  setState("ready");
  consultInit(); // 送れるかを確かめる（歯車のメニューの「チャットで相談」。38-consult.js）
  cardInit(); // 画像を保存できるか（歯車のメニューの「画像で保存」。56-card.js）
  uc5DataLoad(); // 一覧を描き終えた後で読む
  bootSave();
  foldOld();
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-act='reload']")) location.reload(); });
setState("loading");
document.documentElement.dataset.pane = "list"; // 最初は一覧（撮るときに、ほかの面の案内の文が混ざらないように）
start();

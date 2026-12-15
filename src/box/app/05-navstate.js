// ボックス 05-navstate.js：面と状態の保存と復元。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  保存するもの：何から開いたか（html[data-flow]）、いまの面の名前（html[data-pane]。番号ではなく名前。幅で 1〜3 枚並ぶので）、
//   開いていた個体（current）とその個体の条件（cond。キャンチケ、稼働時間、計算レベル、銀種・金種）、3 枚目の種類（third）、
//   育成計画と確率分布の切り替え（tickets、napCandy、cumul）、面ごとの縦スクロールの位置。
//   一括登録の作業の途中の状態は戻さない
//  保存先：sessionStorage（同じタブでの読み込み直し。09）と localStorage（閉じた後に開き直したとき。08）に同じものを書く。
//   読むときは sessionStorage を先に見る（同じタブのほうが新しい）。直前まで使っていたとき（保存した時刻から 10 分以内。04-navfresh.js の navFresh）だけ戻し、
//   しばらく空いたら一覧から
//  戻すとき（start の終わり、70-actions.js）：個体を読み終えてから、面の中身を描き、滑らせずにその面へ置き、縦の位置を戻す。
//   戻した個体がボックスから無くなっていたら一覧に戻す
// 空の面（09 の 4）：読み込み直しの後、ブラウザか枠が内側の .panes の横の位置だけを持ち越すと、中身を描いていない面が見えたまま、
//  指で滑らせたときの受け手（50-uc5.js）が html[data-pane] をその面にしていた。読み込んだらまず .panes を一覧の位置（0）に置き、
//  戻すときは中身を描いてから位置を置く
const NAV_KEY = "box-nav";
const NAV_V = 1;
let navReady = false, navT = 0;
// 読み込んだらまず一覧の位置に置く（持ち越した横の位置で、描いていない面を見せない）
panes.scrollLeft = 0;
// 1 枚ずつの幅では文書で縦に送る（00-base.js の docSet）。幅が変わったら形を替える
// 縦の位置は面ごとにページが控えて戻す。ブラウザが履歴の項目ごとに文書の位置を戻すと、面を移した後で控えの位置を上書きする
try { history.scrollRestoration = "manual"; } catch (e) { /* 戻せなければブラウザ任せ */ }
docSet(docWanted());
for (const mq of [DOC_NARROW, DOC_SEG2]) mq.addEventListener("change", () => docSet(docWanted()));
const navStore = (k) => { try { return k === "s" ? sessionStorage : localStorage; } catch (e) { return null; } };
function navRead() {
  for (const k of ["s", "l"]) {
    try {
      const t = navStore(k)?.getItem(NAV_KEY);
      const s = t && JSON.parse(t);
      if (s && s.v === NAV_V) return navFresh(s.at) ? s : null; // 新しい方がしばらく前なら、古い方も戻さない
    } catch (e) { /* 読めなければ次へ */ }
  }
  return null;
}
function navSnap() {
  // 作業の画面を開いている間は、開く前の控え（横並びの面の状態）に作業の名前を足したもの
  if (workOpen && workSaved) return { ...workSaved, at: new Date().toISOString(), work: workOpen };
  const h = document.documentElement.dataset;
  const scroll = {};
  for (const el of panes.children) { const y = paneTop(el); if (el.id && y) scroll[el.id] = Math.round(y); }
  return { v: NAV_V, at: new Date().toISOString(), flow: h.flow || "ind", pane: h.pane || "list", ind: current, cond: current != null && st[current] ? { ...st[current] } : null,
    third, tickets, napCandy, cumul, camp: CAMP, sneaky: SNEAKY, spd: SPD, scroll, fam: candFam, fto: candTo, cc: { ...candCond }, ck: candLens, cls: Math.round($("cand").querySelector(".clst")?.scrollTop ?? 0) };
}
// すぐ書く（隠れるとき、閉じるとき）。戻し終えるまでは書かない（読み込んだ直後の一覧で、保存してあったものを上書きしないように）
function navSaveNow() {
  clearTimeout(navT);
  if (!navReady) return;
  const t = JSON.stringify(navSnap());
  for (const k of ["s", "l"]) { try { navStore(k)?.setItem(NAV_KEY, t); } catch (e) { /* 書けなければ戻せないだけ */ } }
}
// 操作のたびに、間を置いてまとめて書く
const navSave = () => { clearTimeout(navT); if (navReady) navT = setTimeout(navSaveNow, 300); };
new MutationObserver(navSave).observe(document.documentElement, { attributes: true, attributeFilter: ["data-pane", "data-flow", "data-work"] });
document.addEventListener("scroll", navSave, { capture: true, passive: true }); // 面の縦のスクロール（scroll は伝わらないので capture で受ける）
document.addEventListener("click", navSave); // 個体を開く、条件を替える（押した後の受け手が状態を書き換えてから）
document.addEventListener("input", navSave);
document.addEventListener("change", navSave);
document.addEventListener("visibilitychange", () => { if (document.hidden) navSaveNow(); });
addEventListener("pagehide", navSaveNow);
// 保存した状態に戻す。個体を読み終えた後（rows が揃った後）に 1 回だけ呼ぶ。戻した結果を書き直して返す
function navRestore() {
  const s = navRead();
  try { if (s) navApply(s); }
  catch (e) { console.warn("面を戻せなかった", e); document.documentElement.dataset.flow = "ind"; document.documentElement.dataset.pane = "list"; panes.scrollLeft = 0; }
  navReady = true;
  navSaveNow();
  // 履歴：読み込み直しで前の項目が残っていれば（同じタブ）、その項目が指す面の番号から始める。無ければ一覧（0）から積み直す
  const hs = history.state && history.state[NAV_HIST];
  navDepth = Number.isInteger(hs) ? hs : 0;
  navHist();
  // 作業の画面を開いていたら、控えた面の上に開き直す（動かさずに。履歴の項目は、同じタブで残っていれば積み直さない）。
  //  の保存（一括更新とバックアップが横並びの面の流れだったころ）も、作業の画面として開く
  const w = s && (WORKS[s.work] ? s.work : { bulk: "bulk", bulkb: "bulk", backup: "backup" }[s.flow]);
  if (w) { try { openWork(w, { instant: true }); } catch (e) { console.warn("作業の画面を戻せなかった", e); } }
}
function navApply(s) {
  const h = document.documentElement.dataset;
  if (["skill", "uc5", "info"].includes(s.third)) setThird(s.third);
  else if (s.third === "growth") { setThird("info"); if (s.pane === "growth") s.pane = "detail"; } // 前の版の保存：育成計画は おてつだいの面のレベリング
  if (Number.isFinite(s.tickets)) setTickets(s.tickets);
  // いいキャンプチケット。前の版の保存は、開いていた個体の条件（s.cond.camp）に持っていた
  if (typeof s.sneaky === "boolean") setSneaky(s.sneaky);
  if (typeof s.spd === "number") setSpd(s.spd);
  if (typeof s.camp === "boolean") setCampAll(s.camp, { uc5: false }); else if (typeof s.cond?.camp === "boolean") setCampAll(s.cond.camp, { uc5: false }); // 開く前なので食材活用には渡さない
  if (s.cond) delete s.cond.camp;
  if (typeof s.napCandy === "boolean") setNapCandy(s.napCandy);
  if (typeof s.cumul === "boolean") setCumul(s.cumul);
  // 育成候補（35-cand.js）：一覧の区切りと比較の面の前提
  if (s.cc && CAND_LVS.includes(s.cc.lv)) Object.assign(candCond, { lv: s.cc.lv, silver: !!s.cc.silver, gold: !!s.cc.gold, evo: typeof s.cc.evo === "string" ? s.cc.evo : CAND_DEF.evo, sleep: PM_SLEEPS.includes(s.cc.sleep) ? s.cc.sleep : "now" , band: ["day", "aw", "sl"].includes(s.cc.band) ? s.cc.band : (s.cb ?? CAND_DEF.band), hb: Number.isInteger(s.cc.hb) && s.cc.hb >= 0 && s.cc.hb <= 5 ? s.cc.hb : CAND_DEF.hb });
  if (["day", "aw", "sl"].includes(s.cb)) candCond.band = s.cb; // 前の版の控え（時間帯は比較の条件の band に移した）
  if (!["day", "aw", "sl"].includes(candCond.band)) candCond.band = CAND_DEF.band;
  // 比較の面の視点。系統に無い列なら renderCand が既定に戻す
  setCandLens(typeof s.ck === "string" ? s.ck : null);
  const flow = s.flow === "candi" ? "cand" : FLOWS[s.flow] ? s.flow : "ind"; // candiを保存した状態は、選抜に戻す
  let pane = s.flow === "candi" ? "cand" : FLOWS[flow].includes(s.pane) ? s.pane : "list";
  if (flow === "ind") {
    const row = s.ind != null && rows.find((r) => r.p.id === s.ind);
    if (row) {
      setCurrent(s.ind);
      if (s.cond) Object.assign(cond(current), condMigrate(s.cond));
      for (const el of $("list").querySelectorAll(".tile")) el.setAttribute("aria-current", String(el.dataset.id === current));
      h.flow = "ind";
      renderDetail(); renderGrowth();
    } else pane = "list"; // 開いていた個体がボックスから無くなった
  } else if (flow === "cand" || flow === "candd") {
    // 開いていた系統に育成候補がもういなくても、面は開く（「育成候補はいません」）。系統の鍵が読めなければ一覧に戻す
    if (typeof s.fam === "string" && rows.some(({ p }) => famOf(p) === s.fam)) {
      setCandOpen(s.fam, s.fto ?? null); h.flow = "cand";
      // 選抜の行の絵から開いたおてつだい：同じく、個体が無くなっていたら選抜に戻す
      if (flow === "candd") {
        if (s.ind != null && rows.some((r) => r.p.id === s.ind)) { setCurrent(s.ind); if (s.cond) Object.assign(cond(current), condMigrate(s.cond)); h.flow = "candd"; renderDetail(); renderGrowth(); }
        else pane = "cand";
      }
      renderCand(); renderList();
    }
    else pane = "list";
  }
  // 滑らせずに置く（開く関数が滑らせ始めていたら止める）
  stopSlide();
  h.pane = pane;
  docSwap($(`${pane}-pane`));
  setStripX(paneX(pane));
  setCrumb();
  // 控えに無い面は 0（控えは 0 を書かない）。1 枚ずつの幅の今の面は文書を送る（setPaneTop）
  for (const el of panes.children) if (el.id) setPaneTop(el, Number(s.scroll?.[el.id]) || 0);
  if (s.cls > 0) { const l = $("cand").querySelector(".clst"); if (l) l.scrollTop = s.cls; } // 比較の面の個体の一覧の縦の位置
}

// 「戻る」で 1 つ前の面へ。
//  面の並び（flowSeq()）の前へ進むたびに、進んだ数だけ pushState する（項目には面の番号だけを持つ）。後ろへ戻るとき（パンくず、指で滑らせる）は、
//  積んだ分を history.go で減らす（このとき来る popstate は自分のものなので読み捨てる）。一覧（0）では項目を積まないので、一覧での「戻る」は今までどおり閉じる。
//  面の変化はすべて html[data-pane] と data-flow に出るので、それを見て合わせる（押す、滑らせる、戻す、の受け手ごとには書かない）。
//  流れ（data-flow）が替わっても番号で数える（おてつだいから歯車でバックアップを開くと、同じ 1 枚目の項目のまま。戻ると一覧）
//  URL は変えない
const NAV_HIST = "boxPane";
let navDepth = 0, navOwnPop = 0;
const navIdx = () => Math.max(0, flowSeq().indexOf(document.documentElement.dataset.pane || "list"));
// iOS で前へ進む項目を 2 コマ遅らせて積む形（スワイプで引き出す写しに選んだ枠を写すため）は、写しが滑り始めた前の個体の面になり、
//  戻った後に面が半分重なって止まったので戻した
function navHist() {
  if (!navReady) return;
  const to = navIdx();
  if (to === navDepth) return;
  if (to > navDepth) {
    for (let i = navDepth + 1; i <= to; i++) { try { history.pushState({ [NAV_HIST]: i }, ""); } catch (e) { /* 積めなければ「戻る」で閉じるだけ */ } }
  } else {
    navOwnPop++;
    try { history.go(to - navDepth); } catch (e) { navOwnPop--; }
  }
  navDepth = to;
}
new MutationObserver(navHist).observe(document.documentElement, { attributes: true, attributeFilter: ["data-pane", "data-flow"] });
addEventListener("popstate", (ev) => {
  if (navOwnPop > 0) { navOwnPop--; return; }
  if (workOpen) { workBack(); return; } // 作業の画面を開いているときの「戻る」は、作業を閉じる（下の workBack）
  const seq = flowSeq(), hs = ev.state && ev.state[NAV_HIST];
  navDepth = Math.min(Number.isInteger(hs) ? hs : 0, seq.length - 1);
  showPane(seq[navDepth]); // パンくずを押したときと同じ（00-base.js）。html[data-pane] が替わっても navHist は番号が同じなので何もしない
  // ブラウザが「戻る」の動きを描いたとき（hasUAVisualTransition）に滑りを止めて一度に切り替える形は、Android の Chrome で「戻る」が
  //  おてつだいに残る不具合を出したので戻した
});

// ── 作業の画面──
//  一括更新（個別登録を含む）、バックアップ、ライセンスは、横並びの面を丸ごと置き換える 1 枚（#work）で開く。開いている間は html[data-work] に作業の名前。
//  入口は帯の歯車のメニューだけ。開いている間は帯（パンくず）と歯車を出さず、頭に作業の名前と右に「終了」だけ（作業から作業へは行かない）。
//  閉じ方は「終了」と端末の「戻る」。開くと履歴の項目を 1 つだけ積み（中の段は積まない）、「戻る」はその項目を外して閉じる。
//  一括更新の読み取り中と確かめる段では、閉じる前に確認（続ける／中断する。デザインシステムの「確認」）。中断しても読み取りと結果は消さず、
//   歯車のメニューに「読み取り中」「確かめ待ち」を出し、開き直すと続きから。動画を選ぶ前、書き終えた後、バックアップは確かめない。
//  閉じると、開く前の面、個体、面ごとの縦の位置に戻す（開くときに navSnap で控え、閉じるときに navApply。書き終えた値で描き直すため）。
//  横並びの面は開いている間も隠すだけ（box.html の .work。切り替わりはフェードスルー）
const WORKS = { bulk: "ボックス更新", backup: "バックアップ設定", license: "ライセンス" };
const NAV_WORK = "boxWork";
let workOpen = null, workSaved = null;
const workEl = $("work");
function openWork(name, { instant = false } = {}) {
  if (!WORKS[name]) return;
  if (workOpen === name) return;
  if (workOpen) closeWork({ silent: true }); // 作業から作業へは行かない（入口の歯車を出さない）が、念のため
  closeCMenu?.(false);
  workSaved = navSnap();
  workOpen = name;
  const h = document.documentElement;
  if (instant || reduceMotion()) { h.classList.add("wk-now"); requestAnimationFrame(() => requestAnimationFrame(() => h.classList.remove("wk-now"))); }
  workEl.dataset.w = name;
  $("wtitle").textContent = WORKS[name];
  $(`${name}-pane`).scrollTop = 0;
  h.dataset.work = name;
  if (docMode()) scrollTo(0, 0); // 1 枚ずつの幅：作業の面は文書で送る
  panes.inert = true; workEl.inert = false; $("whead").inert = false; $("crumbs").inert = true; $("gear").inert = true;
  // 履歴：作業の画面の項目を 1 つだけ積む（同じタブの読み込み直しで、もう積んであればそのまま）
  if (navReady && !(history.state && history.state[NAV_WORK])) { try { history.pushState({ [NAV_HIST]: navDepth, [NAV_WORK]: name }, ""); } catch (e) { /* 積めなければ「戻る」で閉じるだけ */ } }
  if (name === "bulk") openBulk(); else if (name === "license") openLicense(); else openBackup();
  navSave();
}
// 閉じる。popped は「戻る」で項目がもう外れているとき（外さない）。silent は履歴を触らない
function closeWork({ popped = false, silent = false } = {}) {
  if (!workOpen) return;
  workAskClose();
  const name = workOpen, s = workSaved;
  workOpen = null; workSaved = null;
  const h = document.documentElement;
  if (reduceMotion()) { h.classList.add("wk-now"); requestAnimationFrame(() => requestAnimationFrame(() => h.classList.remove("wk-now"))); }
  delete h.dataset.work;
  panes.inert = false; workEl.inert = true; $("whead").inert = true; $("crumbs").inert = false; $("gear").inert = false;
  // 開く前の面、個体、縦の位置に戻す（作業の間に書いた値で描き直す）
  try { if (s) navApply(s); } catch (e) { console.warn("面を戻せなかった", e); }
  if (!popped && !silent && history.state && history.state[NAV_WORK]) { navOwnPop++; try { history.go(-1); } catch (e) { navOwnPop--; } }
  renderGear();
  navSaveNow();
  $("gear").focus({ preventScroll: true });
  return name;
}
// 一括更新の途中か（読み取り中か、確かめる段で書く前）
const workMidway = () => workOpen === "bulk" && (bu.view === "busy" || (bu.view === "done" && !bu.saved && bu.items.length > 0));
// 「終了」と「戻る」の受け口。途中なら確かめ、そうでなければすぐ閉じる。書き終えた後は一括更新を初めの段に戻してから閉じる
function workRequestClose({ popped = false } = {}) {
  if (!workOpen) return;
  if (workMidway()) { workAsk(); return; }
  if (workOpen === "bulk" && bu.saved) { bu.saved = null; bu.view = "before"; bu.items = []; renderBulk(); }
  closeWork({ popped });
}
// 端末の「戻る」：項目はもう外れている。確かめる間は、作業の画面に留まれるよう項目を積み直す（「中断する」で閉じるときに外す）
function workBack() {
  if (workMidway() || $("wkdlg")) {
    try { history.pushState({ [NAV_HIST]: navDepth, [NAV_WORK]: workOpen }, ""); } catch (e) { /* 積めなければ、次の「戻る」で閉じる */ }
    if (!$("wkdlg")) workAsk(); // 確認は中のボタンでだけ閉じる（「戻る」では閉じない）
    return;
  }
  workRequestClose({ popped: true });
}
// 中断の確認（デザインシステムの「確認」。操作の前に出すので「確かめのダイアログ」ではない。形は同じ .cdlg で、削除の確認と同じ）
let workAskBack = null;
function workAsk() {
  workAskBack = document.activeElement;
  const el = document.createElement("div"); el.id = "wkdlg";
  el.innerHTML = `<div class="cdlg" role="dialog" aria-modal="true" aria-labelledby="wk-h"><div>
    <h2 id="wk-h">一括更新を中断しますか</h2>
    <p>${bu.view === "busy" ? "読み取りはこのまま続きます。" : ""}読み取った結果は残り、設定のメニューの「ボックス更新」から続けられます。</p>
    <div class="row"><button type="button" class="btn2" data-wk="stay">続ける</button><button type="button" class="btn1" data-wk="abort">中断する</button></div></div></div>`;
  appRoot().append(el);
  requestAnimationFrame(() => el.querySelector('[data-wk="stay"]')?.focus());
}
function workAskClose() { $("wkdlg")?.remove(); }
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-wk]"); if (!b) return;
  if (b.dataset.wk === "stay") { workAskClose(); if (workAskBack?.isConnected) workAskBack.focus({ preventScroll: true }); return; }
  closeWork();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("wkdlg")) { workAskClose(); if (workAskBack?.isConnected) workAskBack.focus({ preventScroll: true }); } });
$("endb").addEventListener("click", () => workRequestClose());

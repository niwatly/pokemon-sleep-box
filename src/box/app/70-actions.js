// ボックス 70-actions.js：操作（計算中の出し方、滑り終えてからの計算、パンくず、押す、スライダー）と起動。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える（2026-11-05 面ごとに分けた。docs/design.md「ボックスの面の区画」）
// 押したらまず面を移し、計算は面に「計算中」を出してから次の描画で行う（2026-11-04 利用者「タップ→計算→画面遷移の流れで操作ラグがある」）。
// 計算が終わるまで html[data-busy] を付ける（撮影はこれが外れるのを待つ）
const loading = (t = "計算中…") => `<p class="loading" role="status">${t}</p>`;
// f の中で長い計算を始めた所（比較の面の candCalc。data-busy="cand" に書き替え、1 体ずつ計算して終えたら外す）は、その印を消さない
//  （2026-11-21 backlog 07 の 7。前はここで消し、比較の面がまだ計算している間に撮影の試験が測り、区画の決まりで揺れていた）
//  印は呼ぶたびに別のもの（01-busy.js の busyTake。"1:<連番>"）を付け、終えたら自分の印だけを外す。ほかの計算（"uc5"、"cand" など）の印も、
//  続けて押した後の呼び出しの印も消さない（2026-11-29 backlog 33 段 10 の指摘 2。前は "1" で上書きし、"1" を外していた）
const later = (f, tag = busyTake("1")) => { requestAnimationFrame(() => setTimeout(() => { try { f(); } finally { busyOff(tag); } }, 0)); };
// 面を滑らせ始めたら、次の描画で計算する（2026-11-06。前は滑り終えてから。滑りは transform の動きなので計算で止まらない）。
// 滑りは 00-base.js の slideTo（--duration）。滑り終わりは待たない（下の afterSlide。前は滑り終わりを待ってから計算していた）。
// 滑った後は中身を薄く出さない（滑りが場所の移りを見せているので二重。2026-11-06）。滑らないとき（面が並ぶ幅）だけ .fin で薄く出す
let slideWait = null;
const fadeIn = (id) => { const el = $(id).firstElementChild; if (el) el.classList.add("fin"); }; // 食材活用は #growth の外（#uc5box）にあり、入れ物の側で薄く出す（box.html の .uc5w > .uc5）
const afterSlide = (moved, f, ids = []) => {
  const tag = busyTake("1"); // 取り消した前の呼び出しは、自分の印だけを外す（この呼び出しの印は残る）
  if (slideWait) slideWait.cancel();
  if (!moved) { slideWait = null; for (const id of ids) { $(id).innerHTML = loading(); delete $(id).dataset.key; } later(() => { f(); ids.forEach(fadeIn); }, tag); return; }
  // 2026-11-06 利用者「滑る間のラグ気になる」: 滑り始めた次の描画で計算して描く。滑りは面の transform の動き（element.animate）で、
  //  描画の別の流れ（コンポジター）が動かすので、計算で止まらない。前は着くまで行き先の面が空のままで、着いてから中身が出た
  let done = false;
  slideWait = { cancel: () => { done = true; } };
  later(() => { if (done) return; slideWait = null; f(); }, tag);
};
// 3 枚目の面へ滑らせ始める前に、中身を行き先のものにする（2026-11-06 利用者「前に開いていた 3 ページがちらつく」。前は中身を替える前に滑り始め、
//  確率分布から戻って食材活用を開くと、滑りの最初の描画に前の確率分布のグラフが映った）。行き先と同じもの（同じ面の種類と個体）を描いてあればそのまま、
//  違えば前の中身を消して「計算中…」（食材活用は「読み込み中…」。中のページの入れ物と同じ文と位置）にし、取ってある食材活用は隠す。計算は滑り始めた次の描画（afterSlide）
function prep3() {
  const g = $("growth");
  if (!g.hidden && g.dataset.key === `${third}:${current}`) return;
  uc5Show(false); setGrowth(loading(third === "uc5" ? "読み込み中…" : "計算中…"));
}
// パンくずの 3 枚目の名前。面を滑らせる前に書き換える（滑っている間、前の面の名前が出ないように。2026-11-04 点検）
const thirdName = () => ({ skill: "スキル", uc5: "食材活用" })[third] ?? "個体情報";
// パンくずの帯（画面の上端に 1 本。2026-11-06）: 見えている一番右の面までの道筋。手前の面は押すとその面へ、最後（いまの面）は太字
//  見えている面: 720px 未満は html[data-pane] の 1 枚、720〜1079px は 2 枚（一覧＋おてつだい か おてつだい＋3 枚目）、1080px 以上は 3 枚。個体を選んでいなければ一覧まで
function renderTopbar() {
  const row = rows.find((r) => r.p.id === current) || (REMOVED.has(current) ? { p: REMOVED.get(current).p } : null), pane = document.documentElement.dataset.pane || "list";
  const two = matchMedia("(min-width: 720px) and (max-width: 1079px), (horizontal-viewport-segments: 2)").matches, wide = !two && matchMedia("(min-width: 1080px)").matches;
  const seq = flowSeq(), i = Math.max(0, seq.indexOf(pane)), k = wide ? 3 : two ? 2 : 1;
  const depth = crumbDepth(seq, i, k, (seq === FLOWS.ind || seq === FLOWS.candd) && !row);
  // 名前は設計書「具体の名前」（2026-11-22）。一覧はどの道筋でも「ボックス」
  const NAME = { list: "ボックス", detail: row ? row.p.nickname || row.p.species_ja : "おてつだい", growth: thirdName(), cand: candName() };
  const items = crumbItems(seq.slice(0, depth + 1), k === 1);
  $("crumbs").innerHTML = items.map((x, j) => {
    if (x.more) return `<button type="button" class="more" data-go="${x.more.at(-1)}" aria-label="${esc(x.more.map((m) => NAME[m]).join(" › "))}">…</button><span aria-hidden="true">›</span>`;
    return j === items.length - 1 ? `<b aria-current="page">${esc(NAME[x])}</b>` : `<button type="button" data-go="${x}">${esc(NAME[x])}</button><span aria-hidden="true">›</span>`;
  }).join("");
}
// 一覧の頭の段：件数と並び、右に動画で一括更新（文字のボタン）と歯車（バックアップ。保存できなかった変更があれば注意の点）
const GEAR = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`;
// パンくずの帯の右端の歯車（2026-11-14 利用者「歯車アイコンはパンくずリストと同じ行に。それとバックアップ直遷移じゃなくてメニューを挟んで」）。
//  どの面でも同じ位置に出し、押すと部品「メニュー」（36-menu.js の openCMenu）に「動画・画像で更新」（2026-11-16 まで「動画で一括更新」）と「バックアップ」を出す。項目を押すと作業の画面（05-navstate.js の openWork）で開く。
//  一括更新を途中で閉じていれば、項目に「読み取り中」「確かめ待ち」を添える（開き直すと続きから。2026-11-16 backlog 11）。作業の画面を開いている間は、歯車を出さない
//  保存できなかった変更（WB.failed）があるときは、歯車とメニューの項目に --err の点を付ける（前は一覧の頭の段の歯車に付けていた）
function renderGear() {
  const bad = !!WB?.failed?.length, g = $("gear");
  g.innerHTML = `${GEAR}${bad ? `<i class="dot"></i>` : ""}`;
  g.setAttribute("aria-label", `設定${bad ? "（保存できなかった変更があります）" : ""}`);
}
$("gear").addEventListener("click", (e) => {
  const bad = !!WB?.failed?.length;
  const st = bu.view === "busy" ? "読み取り中" : bu.view === "done" && !bu.saved && bu.items.length ? "確かめ待ち" : "";
  openCMenu(e.currentTarget, `<button type="button" role="menuitem" data-act="bulk">ボックス更新${st ? `<small>${st}</small>` : ""}</button><button type="button" role="menuitem" data-act="backup">バックアップ設定${bad ? `<i class="dot" aria-hidden="true"></i>` : ""}</button>`);
});
new MutationObserver(renderTopbar).observe(document.documentElement, { attributes: true, attributeFilter: ["data-pane", "data-flow"] });
addEventListener("resize", renderTopbar);
function setCrumb() {
  renderTopbar();
  $("growth-pane").setAttribute("aria-label", third === "skill" ? "スキルの確率分布" : third === "uc5" ? "食材活用" : "個体情報");
}
$("list").addEventListener("click", (e) => {
  // 受けるのは個体のタイル（data-id を持つボタン）だけ。系統のタイル（.ftile）は 35-cand.js が受ける。図鑑の押せないタイル（div.tile.off）と
  //  読み込み中の札（div.tile.skel）は受けない（2026-11-29 backlog 33 段 10 の指摘 3。前は拾って current を undefined にし、空のおてつだいの面へ滑った）
  const b = e.target.closest("button.tile[data-id]:not(.ftile)"); if (!b) return;
  setCurrent(b.dataset.id);
  delete st[current]; envReset(); lvReset(current); setDet(null); setLvsec("sim"); setBand("aw"); // 開き直すと初めの値（計算レベル、稼働時間、週数も。2026-12-04 周 9。利用者「このキャッシュはペインを閉じたらリセットするようにしたい」。前は計算レベルと稼働時間を個体ごとに残した）。産量の詳細は閉じる
  document.documentElement.dataset.flow = "ind";
  // 一覧は描き直さず、選択の印だけを付け替える（描き直すと、滑り始める前に止まる。2026-11-04 点検）
  for (const el of $("list").querySelectorAll(".tile")) el.setAttribute("aria-current", String(el.dataset.id === current));
  // 同じ個体を押し直したときは、開いている食材活用のページを残す（2026-11-04 点検）。ほかの個体なら 3 枚目を空にし、取ってある食材活用は隠す
  if (!(third === "uc5" && uc5Frame())) { setGrowth(""); uc5Show(false); } setCrumb();
  afterSlide(showPane("detail"), () => { renderDetail(); renderGrowth(); }, ["detail"]);
});
$("detail").addEventListener("click", (e) => {
  // おてつだい結果の時間帯（2026-11-23 backlog 25）。押した後のフォーカスは同じボタンへ
  // 産量の指標の詳細（食材、スキル）：押すと値の行の下に開く。同じ指標をもう一度押すと閉じる
  const ls = e.target.closest("[data-lvsec]"); if (ls) { // シミュレーション設定とレベリングの切り替え
    const h0 = $("detail").querySelector(".lvsw")?.offsetHeight ?? 0; // 前に見えていた中身の高さ（隠れた方は高さを持たない）
    setLvsec(ls.dataset.lvsec); renderDetail(); $("detail").querySelector("[data-lvsec]")?.focus({ preventScroll: true });
    // 動き：道は動かさず、道の下の中身を横に滑らせて入れ替える。レベリングへは右から、シミュレーション設定へは左から入る。高さは変わらない
    //  （2026-11-28 利用者「シミュレーションとレベリングの切り替えにアニメーションなきのも気になるな」「内容が横方向にスライドしてくるやつにできないかな」
    //  「高さが変わることでカクついて見える」）。高さは滑りと一緒に動かす。動きを減らす設定では動かさない（element.animate は CSS の設定で止まらない）
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const d = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--duration")) || 200, dir = LVSEC === "lv" ? 1 : -1, o = { duration: d, easing: "ease-out" };
      const cnd = $("detail").querySelector(".cnd"), inP = cnd?.querySelector(`[data-lvp="${LVSEC}"]`), outP = cnd?.querySelector(`[data-lvp]:not([data-lvp="${LVSEC}"])`);
      inP?.animate({ transform: [`translateX(${dir * 100}%)`, "translateX(0)"] }, o);
      outP?.animate({ transform: ["translateX(0)", `translateX(${-dir * 100}%)`], visibility: ["visible", "visible"], height: [`${h0}px`, `${h0}px`] }, o);
      // card の高さは見えている方の中身で決まる。切り替えの間に前の高さから今の高さへ動かす（2026-12-04 周 9。前は高い方（レベリング）に固定し、シミュレーションの下が空いた）
      const sw = cnd?.querySelector(".lvsw"), h1 = sw?.offsetHeight ?? 0;
      if (sw && h0 && h0 !== h1) sw.animate({ height: [`${h0}px`, `${h1}px`] }, o);
      cnd?.querySelector(".lvt > :not([aria-hidden])")?.animate({ opacity: [0, 1] }, o);
    }
    return;
  }
  const dt = e.target.closest("[data-det]");
  if (dt) { setDet(DET === dt.dataset.det ? null : dt.dataset.det); renderDetail(); $("detail").querySelector(`[data-det="${dt.dataset.det}"]`)?.focus({ preventScroll: true }); return; }
  const bd = e.target.closest("[data-band]");
  //  2026-11-28 backlog 28：「起床中」「睡眠中」の 2 つのボタン。押すとその時間帯、もう一度押すと 1 日に戻る
  if (bd) { const b2 = bd.dataset.band; setBand(BAND === b2 ? "day" : b2); renderDetail(); $("detail").querySelector(`[data-band="${b2}"]`)?.focus({ preventScroll: true }); return; }
  // 銀種・金種（計算レベルによらず 1 つの値。育成計画の条件と同じ値）
  const sd = e.target.closest("[data-seed]");
  if (sd) { const c = cond(current), k = sd.dataset.seed; c[k] = !c[k]; renderDetail(); renderGrowth(); $("detail").querySelector(`[data-seed="${sd.dataset.seed}"]`)?.focus({ preventScroll: true }); return; }
  // 真っ白ミント（せいかくの補正なし。どの Lv でも効く。2026-11-23 利用者）
  const mt = e.target.closest("[data-mint]");
  if (mt) { const c = cond(current); c.mint = !c.mint; renderDetail(); renderGrowth(); $("detail").querySelector("[data-mint]")?.focus({ preventScroll: true }); return; }
  const b = e.target.closest("[data-act]"); if (!b) return;
  if (b.dataset.act === "skill" || b.dataset.act === "uc5" || b.dataset.act === "info") {
    setThird(b.dataset.act); setCrumb();
    // 同じ個体・同じ計算レベルの食材活用を取ってあれば、読み込み直さずに見せて面を移すだけ（チームが消えないように。2026-11-04 点検。
    //  2026-11-06 から、間に育成計画や確率分布を開いても取ってある。50-uc5.js の uc5Box）
    if (third === "uc5" && uc5Frame()) { uc5Show(true); setGrowth(""); uc5Sync(); showPane("growth"); return; }
    prep3();
    afterSlide(showPane("growth"), () => { renderGrowth(); }, ["growth"]); return;
  }
  if (["camp", "sneaky", "sim-reset"].includes(b.dataset.act)) envOthers("detail"); // アプリ全体で 1 つの条件は、並んで見えるレギュラー選抜にもそろえる
  if (b.dataset.act === "camp") setCampAll(!CAMP); // 隠している食材活用にも渡す
  if (b.dataset.act === "sneaky") setSneaky(!SNEAKY);
  if (b.dataset.act === "sim-reset") { if (LVSEC === "lv") lvReset(current); else { Object.assign(cond(current), simNeutral()); envReset(); } uc5Sync(); } // 見えている方（シミュレーションかレベリング）の仮定をすべて外す（中立へ。計算レベルも戻し、時間帯は残す。2026-12-04 周 9。利用者「戻すアイコンで計算レベルも戻したい」「レベリング側も戻したい」）
  renderDetail();
  if (!(b.dataset.act === "camp" && third === "uc5")) renderGrowth(); // 食材活用はキャンチケを setCamp で受け取るので、作り直さない
});
// アプリ全体で 1 つの条件（いいキャンプチケット、常時いつのまに育成、おてつだいスピードダウン）を片方の面で替えたら、もう片方の面も描き直す
//  （おてつだいとレギュラー選抜は広い画面で並んで見える。2026-12-04 周 9 の見直し）。from は替えた側。描き直すのは、その面が今の道筋にあるときだけ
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
// 計算レベル（おてつだいの面の条件の区切りのボタン。2026-11-28 backlog 28）：選んだ Lv の育成後で計算する。札（たね、進化ブースト）は自動で入れない
$("detail").addEventListener("click", (e) => {
  const b = e.target.closest("[data-clv]"); if (!b || b.disabled) return;
  const c = cond(current), t = b.dataset.clv ? +b.dataset.clv : null;
  try { if (t != null) loadInd(current, t); c.lv = t; } catch (err) { c.lv = null; }
  renderDetail();
  $("detail").querySelector(`[data-clv="${b.dataset.clv}"]`)?.focus({ preventScroll: true });
});
// 育成計画の目標は、おてつだいの計算レベル（2026-11-28 利用者「育成計画側のレベル変更機構はお手伝い側に置きたい」）。道は見せるだけで押せない
// 稼働時間のスライダー：動かしている間も、値の部分だけを計算し直して差し替える（スライダーは描き直さない）
let raf = 0;
$("detail").addEventListener("input", (e) => {
  const i = e.target.closest("input[type=range]"); if (!i) return;
  const k = i.dataset.k, c = cond(current);
  c[k === "aw" ? "awake" : "sleep"] = +i.value; wkOut(i.nextElementSibling, +i.value, k === "aw" ? U.DEFAULTS.awake_min : U.DEFAULTS.sleep_min); // 印は計算の既定の時間と比べる（条件の組の仮定の印）
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    patchResult(current);
    if (k === "aw") { syncSkill3(); uc5Api()?.setAwake(c.awake); } // 3 枚目の確率分布・食材活用も一緒に動かす（食材活用は 2026-11-05 から）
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
  if (sl) { const v = sl.value; cond(current).slept = v === "now" ? "now" : +v; renderDetail(); renderGrowth(); } // 選ぶ札には焦点を戻さない（スマホでは焦点を当てると選ぶ画面が開き直す。2026-11-24 利用者「値を変えると即座にポップアップが開きなおされる」）
});

// 画面の大きさが変わったら、確率分布のグラフの高さを合わせ直す
let rz3 = 0;
window.addEventListener("resize", () => { clearTimeout(rz3); rz3 = setTimeout(() => { if (third === "skill") syncSkill3(); }, 150); });
// パンくずで手前の面へ戻る
document.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) showPane(b.dataset.go); });

// 反映待ちの変更（docs/notes/sync-design.md 版 2）。DB の changes/<id> の束を、正本（同梱した data/my-pokemon.json）の上に重ねて出す。
//  重ねた束が触る個体は PENDING に入れ、一覧の札に「反映待ち」の印を付ける。error のある束（当てられなかった）は WB.failed に置く。
//  DB が使えない（能力が渡らない、読めない、5 秒で答えない）ときは、正本のまま出す
const WB_FILE = "user/my-pokemon.json";
const PENDING = new Set();
let WB = null;
renderGear(); // 読み込む前から帯に歯車を出す（点は WB が決まってから renderList が付け直す）
// 反映待ちの一括登録（47-bulk.js が書いた kind: "bulk" の束）：batch → { ids（分けた束の id）, counts, dev }。毎朝の反映までは、一覧の頭から束ごと取り消せる
//  （10-list.js の bulkUndoRow。2026-11-11 利用者：確認の前に聞くより、後で取り消せる形に。反映した後は 1 体ずつの削除のまま）
const BULKS = new Map();
let BASE_DB = null; // 正本の写し（取り消した後に、残りの束を重ね直す）
function bulkNote(bundles) {
  for (const b of bundles || []) { if (b.kind !== "bulk") continue; const k = b.batch || b.id, x = BULKS.get(k) || { ids: [], counts: b.counts || null, dev: b.dev || null }; if (!x.ids.includes(b.id)) x.ids.push(b.id); BULKS.set(k, x); }
}
// 束を DB から消し、正本に残りの束を重ね直す（新しい画面は作らない。確認も出さない：取り消した後も「前回の読み取り結果から続ける」で戻れる）
async function bulkUndo(k) {
  const x = BULKS.get(k); if (!x || !WB?.db) return;
  for (const id of x.ids) await WB.db.collection(WB.wb.COLLECTION).doc(id).delete();
  if (x.dev) Promise.resolve().then(() => WB.db.doc(`intake/last-${x.dev}`).update({ saved_at: null })).catch(() => {}); // 読み取り結果を、また続きの候補にする
  bu.resume = undefined; bu.saved = null; bu.view = "before"; bu.items = [];
  PENDING.clear(); REMOVED.clear(); BULKS.clear();
  data.db = await overlayPending(structuredClone(BASE_DB));
  clearMemos(); sortRows(); renderList();
  await uc5Pending(true);
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-bulkundo]"); if (!b) return;
  b.disabled = true;
  try { await bulkUndo(b.dataset.bulkundo); } catch (e2) { b.disabled = false; console.warn("一括登録を取り消せなかった", e2); }
});
// 起動の時刻の記録（2026-11-22 利用者「ボックスの読み込み中が出てから表示されるまで3秒くらいかなぁ ここの改善余地を探したい」、
//  端末で各段の時刻を記録してから直す案に「推奨で、記録の仕組みを入れて」）。段ごとの時刻（ページを開いてからの ms）と、主なファイルの読み込み、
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
//  起動では、正本のデータの読み込みと同時に始める（2026-11-22。前はデータを読み終えてから 1 つずつ待っていた。端末で束の読み出しに 235ms）
async function pendingRead() {
  const cdb = await within(window.claude.use("db"), 5000);
  bootMark("db");
  if (!cdb) return null;
  const [wb, applied] = await Promise.all([import("./lib/writeback.js"),
    fetch("data/applied-changes.json").then((x) => (x.ok ? x.json() : { ids: [] })).catch(() => ({ ids: [] }))]);
  bootMark("writeback.js");
  const bundles = (await within(wb.pending(cdb), 5000)).filter((b) => b.file === WB_FILE);
  bootMark("束を読んだ");
  return { cdb, wb, bundles, applied };
}
async function overlayPending(json, pre = pendingRead()) {
  try {
    const x = await pre;
    if (!x) return json;
    const { cdb, wb, bundles, applied } = x;
    const r = wb.overlay({ [WB_FILE]: json }, bundles, applied.ids || []);
    for (const b of r.pending) for (const o of b.ops) { const id = o.op === "add" ? o.value?.id : o.at?.[1]?.id; if (id && o.op !== "remove") PENDING.add(id); }
    // 削除の束（48-remove.js）：消した個体を、一覧の後ろの「削除待ち」に残す（取り消せるように）
    for (const b of r.pending) for (const o of b.ops) { const id = o.op === "remove" ? o.at?.[1]?.id : null; if (id && o.from) { REMOVED.set(id, { p: o.from, bundle: b, was: PENDING.has(id) }); PENDING.add(id); } }
    bulkNote(r.pending);
    WB = { db: cdb, wb, pending: r.pending, failed: r.failed };
    return r.data[WB_FILE];
  } catch (e) { return json; }
}
// 反映待ちの束があるときは、食材活用の個体の写しも、重ねた個体から作り直す（2026-11-08 利用者。前は正本に入る翌朝まで前の値だった）。
//  写しは build のときの正本から作る（uc5/kit/data.js）。作り直しには図鑑（calc/uc5-dex.json、約 290KB）が要るので、反映待ちがあるときだけ読む
// 食材活用の個体の写し（uc5/kit/data.js、約 370KB）。一覧には要らないので、起動では待たずに描き終えた後で読む（2026-11-22 利用者「データ・ui の遅延読み込み
//  （必要なときに必要な分だけ）」。端末で、読み込みと反映待ちの作り直しに 0.2 秒、初めて開くときは図鑑と合わせて 650KB）。使うのは、おてつだいの面の「食材活用」の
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
    const pre = pendingRead().catch(() => null); // DB の束は、データと同時に読み始める（2026-11-22）
    // 計算の部品はまとめて読む（2026-11-22。前は skill-ja と uc5data を 1 つずつ待っていた）。
    //  skill-ja：比較の面の軸の絵（比べる種族のメインスキルの日本語名。35-cand.js の candAxes）。uc5data：食材活用に育成後のエースを渡すときと、育成計画の食材セレクトの候補
    const [db, species, evolution, img, u, g, py, skj, d5, rz] = await Promise.all([get("data/my-pokemon.json"), get("data/species.json"), get("data/evolution.json"), get("img/index.json").then(async (j) => { await loadSheets(j); return j; }),
      import("./calc/uc1.js"), import("./calc/growth.js"), import("./calc/py.js"), import("./calc/skill-ja.js").catch(() => null), import("./calc/uc5data.js").catch(() => null), import("./calc/resolver.js")]); // resolver：進化のたどり方（evoReachKeys。uc1.js が読むものと同じ module）
    bootMark("データと計算");
    setSKJ(skj?.skillJa ?? null); setUc5({ D5: d5 });
    BASE_DB = structuredClone(db);
    // ラティオスとラティアスを一緒に編成する前提（2026-11-29 利用者「ラティアスとの編成を前提として」）。チームの条件 TEAM_BOX（calc/js/uc1.js）を既定にした関数に差し替える（build とチャットも同じ条件を渡す）
    setBase({ U: { ...u, ...u.withTeam(u.TEAM_BOX), evoReachKeys: rz.evoReachKeys } }); if (D5) setUc5({ D5: { ...D5, ...D5.withTeam(u.TEAM_BOX) } }); setBase({ G: g, P: py }); setBase({ data: { db: await overlayPending(structuredClone(db), pre), species, evolution } }); setBase({ IMG: img }); clearMemos();
    bootMark("重ねた");
    setBase({ SP_BY: Object.fromEntries(species.species.map((s) => [s.name_ja, s])) });
    // 並び順の既定は SP 順。SP（ゲーム画面の値）の無い個体は後ろに Lv 順（docs/design.md「デザインの段に送ること」）
    sortRows(); // 00-base.js
  } catch (e) {
    $("list").innerHTML = empty("読み込み失敗", "個体のデータを読み込めませんでした。開き直しても直らなければ、チャットで知らせてください。", true);
    setState("error"); return;
  }
  // 読み込み中の札（.tile.skel）とタイルは同じ位置なので、薄くせずにそのまま差し替える（2026-11-06 利用者「全部直そうか」。前は #list に .fin を付け、
  //  札が消えてからタイルが薄い状態から現れ、一瞬ほぼ空になった。M15）。「読み込み中…」の行も同じ位置で「93 体・SP 順」に替わる
  renderList();
  bootMark("一覧");
  document.documentElement.dataset.pane = "list";
  // 読み込み直しや開き直しの前の面と個体に戻す（05-navstate.js。backlog 08、09）
  // 続きから開く面が食材活用の写しを使う（おてつだいの面、3 枚目）なら、写しを待ってから戻す（戻した後に入口が変わらないように）
  const sv = navRead();
  if (sv?.ind != null && ["detail", "growth"].includes(sv.pane)) { await uc5DataLoad(); bootMark("食材活用の写し"); }
  navRestore();
  bootMark("前の面");
  await Promise.all([...document.images].map((i) => i.complete || new Promise((ok) => { i.onload = i.onerror = ok; })));
  bootMark("絵");
  setState("ready");
  uc5DataLoad(); // 一覧を描き終えた後で読む
  bootSave();
}
setState("loading");
document.documentElement.dataset.pane = "list"; // 最初は一覧（撮るときに、ほかの面の案内の文が混ざらないように）
start();

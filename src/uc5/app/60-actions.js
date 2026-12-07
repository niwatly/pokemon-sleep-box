// 食材活用 60-actions.js：操作（押す、キャンチケ、時間の同期）と起動。
// build（scripts/build.mjs）が src/uc5/app/*.js を名前の順につなぎ、1 つの関数 window.UC5MOUNT（'use strict'）に包んで dist/box/uc5/app.js にする。
// ファイルをまたいで同じ関数の中の名前として見える（2026-11-05 区画ごとに分けた。docs/design.md「食材活用の区画」）。
// ボックスが食材活用を開くたびに UC5MOUNT(B) を呼び、1 回分の画面を作る（2026-11-06 iframe から取り込んだ。B はボックスから渡すもの。00-base.js）
// ---------- 操作 ----------
const firstEmpty = () => { for (let i = 1; i < 5; i++) if (!S.team[i]) return i; return null; };
const nextEmpty = (i) => { for (let j = i + 1; j < 5; j++) if (!S.team[j]) return j; for (let j = 1; j < i; j++) if (!S.team[j]) return j; return null; };
const toMembers = () => { S.focus = firstEmpty() ?? 1; };
// メンバーの一覧の行を押す（選んでいる枠に入れる。埋まった枠なら入れ替え）。チームにいる個体なら外す（keep のときは外さない）。押せない枠なら false
const pickKey = (k, keep) => {
  const i = S.focus;
  if (typeof i !== 'number' || i < 1) return false;
  // チームにいる個体のカードをもう一度押すと外す（トグル。外した枠を選んだままにする。エースは外さない）。
  // 並びは選んでも変わらないので、押した所にカードが残り、続けて戻せる（2026-11-04 利用者「メンバー外す動線も下の一覧にトグル式で」）
  if (S.team.includes(k)) { if (keep) return true; const j = S.team.indexOf(k); if (j < 1) return false; S.team[j] = null; S.focus = j; return true; }
  if (S.team[i]) S.team[i] = k; // 埋まった枠を選んでいる間は入れ替える（選んだまま）
  else { S.team[i] = k; const n = nextEmpty(i); if (n != null) S.focus = n; } // 空の枠に足し、次の空き枠へ
  return true;
};
// 図鑑の同じ食材の型の組（stacked list item。40-list.js）：閉じた形の代表を押す＝行を押すのと同じ。開くと開いたことを覚える（描き直しても開いたまま）。
//  開いた中で選ぶ＝その型を選んでいる枠に入れて閉じる（チームにいる代表を選んでも外さない）。部品が自分の形を替えた後に呼ぶので、ここは状態を替えて描き直す
//  代表がチームにいる組（data-rep）でほかの型を選んだときは、代表のいる枠をその型に入れ替える（選んだ型が組の代表として閉じた形に出る。2026-11-30 利用者「後者で」）
const pickInGroup = (el, k) => {
  const r = el.dataset.rep, j = r ? S.team.indexOf(r) : -1;
  if (j >= 1 && k !== r && !S.team.includes(k)) { S.team[j] = k; return true; }
  return pickKey(k, true);
};
// おまかせの案を当てる。当てている案をもう一度（keep でなく）当てると外す（トグル）
const applyPlan = (key, keep) => {
  const prev = S.applied ? S.applied.prev : S.team.slice();
  if (S.applied && S.applied.key === key) {
    if (keep) return true;
    // 外したら、当てる前に選んでいた枠に戻す（2026-11-04 利用者「おまかせを外したとき、メンバー選択位置が 4 つ目のまま残ってる」）
    S.team = prev.slice(); const f0 = S.applied.focus; S.applied = null; S.focus = typeof f0 === 'number' && !S.team[f0] ? f0 : (firstEmpty() ?? f0);
  } else {
    const T = window.__plans, p = T && T.box.concat(T.dex).find((x) => x.key === key); if (!p) return false;
    const t = prev.slice(); let i = 0;
    for (const a of p.add) { while (i < 5 && t[i]) i++; if (i < 5) t[i] = keyOfId(a.id); }
    S.team = t; S.applied = { key, prev, focus: S.applied ? S.applied.focus : S.focus };
  }
  // 2026-11-04: おまかせを当てた後に、選んでいる枠が埋まっていたら次の空き枠へ移す（点検で、当てた後も埋まった枠が選ばれたまま × が出て、次のカードで入れ替わっていた）
  if (typeof S.focus === 'number' && S.team[S.focus]) { const n = firstEmpty(); if (n != null) S.focus = n; }
  return true;
};
// おまかせの組（data-omk）：代表を押す＝その案を当てる・外す。開いた中で選ぶ＝その案を当てて閉じる（当てている案を選んでも外さない）
const SLIS = SLI && SLI.attach(byId('app'), {
  onToggle: ({ el, value }) => { if (el.hasAttribute('data-omk')) { applyPlan(value, false); render(); return; } S.applied = null; pickKey(value, false); render(); },
  onOpen: ({ el }) => { S.open[fkey() + ':' + el.dataset.grp] = true; },
  onPick: ({ el, value }) => { S.open[fkey() + ':' + el.dataset.grp] = false; if (el.hasAttribute('data-omk')) { applyPlan(value, true); render(); return; } S.applied = null; pickInGroup(el, value); render(); },
});
byId('app').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  // stacked list item の中の押す操作は、部品（上の SLIS）が受ける。部品がもう描き直した後（押したボタンが外れている）も受けない
  //  （外れたボタンは [data-sli] の中と分からず、下の S.applied = null が当てたおまかせを捨てていた。2026-11-30 利用者「おまかせを選んだ後別のおまかせを選ぶとバグる？」）
  if (!b.isConnected || b.closest('[data-sli]')) return;
  const d = b.dataset;
  // チーム案を当てた状態は、チームを変えるほかの操作で確定（一覧の見方を変える操作では確定しない）
  if (d.spec == null && d.filter == null && d.src == null) S.applied = null;
  if (d.mealbar != null) {
    // 料理の枠: 押すと料理の一覧。選んでいるときにもう一度押すと、メンバーを選ぶに戻る（料理は外さない）
    if (S.focus === 'meal') { if (mealOf()) toMembers(); } else S.focus = 'meal';
  } else if (d.filter) {
    if (S.filter === d.filter) return; S.filter = d.filter;
  } else if (d.src) {
    if (S.src === d.src) return; S.src = d.src;
  } else if (b.id === 'camp') {
    S.camp = !S.camp;
    if (B.campChanged) B.campChanged(S.camp); // ボックスの全体の値にそろえる（いいキャンプチケットはアプリ全体で 1 つ）
    S.team = S.team.map((k) => (k && D().byKey.has(k) ? k : null));
  // 2026-11-05: 料理の一覧の「このチームにする」（data-mealfill）はカードから除いたので、その操作もなくした
  } else if (d.meal) {
    // 料理を選ぶと、そのままメンバーの空いた枠へ（料理 → メンバー の順）
    S.meal = d.meal;
    if (hasAce()) toMembers();
  } else if (d.slot != null) {
    const i = +d.slot; if (!(i > 0)) return; // エースの枠は押せない（E1）
    if (S.focus === i && S.team[i]) S.team[i] = null; // 選んでいる埋まった枠をもう一度押す（右上の × を含む）と外す。選んだまま空の枠に（E2）
    else S.focus = i;
  } else if (d.pick) {
    if (!pickKey(d.pick, false)) return;
  } else if (d.spec) {
    // とくいの札は 1 つだけ選ぶ（2026-11-06 利用者「とくいのトグルは排他にして」）。選んでいる札をもう一度押すと外す（＝すべて）
    { for (const k of Object.keys(S.spec)) S.spec[k] = false; S.spec[d.spec] = true; } // segmented chip：必ず 1 つ。選んでいる所を押しても外れない（2026-11-30）
  } else return;
  render();
});

// 図の幅が変わったときだけ描き直す（2026-11-06。高さだけの resize（iPhone の帯の出入り、撮影の全体の撮り方）でも描き直し、動きの途中で図の動きが最初からやり直しになっていた）
let rz; window.addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { const f = byId('fig'); if (String(f.clientWidth) === f.dataset.w) return; renderFig(); }); }, { signal: OFF.signal }); // dataset.w は描いたときの幅（20-fig.js）
// ボックスから渡すもの（B）を最初の render の前に S に入れ、描画を 1 回にする（2026-11-04。前は描いた後に boot.js がキャンチケ・エースの行・サポート 1 の枠を順に押し、そのたびに描き直していた）
//  エースは とくいの絞り込みに関係なく置く（前は絞り込みで一覧に出ていない個体だとエースに入らなかった）
if (B.camp != null) S.camp = !!B.camp;
if (B.awake != null && isFinite(+B.awake) && +B.awake > 0) S.T = snapT(+B.awake); // 2026-11-05: 幅はボックスの起床中の稼働時間。無ければ 16h（旧版どおり）
// ボックスで起床中の稼働時間を変えたら呼ばれる。なぞっている途中なら無視しない（ボックスの値に合わせる）。続けて呼ばれるので 150ms まとめる
const setAwake = (v) => { v = snapT(v); if (v === S.T) return; S.T = v; figDrag = null; renderFig({ instant: true }); clearTimeout(tDeb); tDeb = setTimeout(() => commitT(true), 150); };
// ボックスでキャンチケを切り替えたら呼ばれる。隠したキャンチケのボタン（#camp）を押したのと同じにする（チームに居られない個体を外す）
const setCamp = (on) => { const b = byId('camp'); if (b && (b.getAttribute('aria-pressed') === 'true') !== !!on) b.click(); };
{
  const k0 = B.ace ? keyOfId(B.ace) : null;
  if (k0) S.team[0] = k0; // エースは B.ace の個体に決まっている（E1）
  S.focus = 'meal'; // 開いた直後は料理の枠を選び、一覧は料理（2026-11-04 C 案: 料理 → メンバー の順に選ぶ）
  render();
  // 書体が後から届いたら、図の文字の幅を測り直して描き直す（動かさずに。design-system の「作り方の注意」）
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => renderFig({ instant: true }), { signal: OFF.signal });
  // 描き終えたら ready（撮影はこれを待つ）。配置を 1 回済ませ、読み込み中の書体を待ってから
  const looked = valJob ? new Promise((ok) => { lookWait = ok; }) : Promise.resolve();
  requestAnimationFrame(() => Promise.all([document.fonts ? document.fonts.ready : null, looked]).then(() => { if (!OFF.signal.aborted && B.ready) B.ready(); }));
}
// 試験用（画面には出さない）
window.__S = S; window.__partsSplit = partsSplit; window.__render = render; window.__uc5Busy = () => !!valJob; // 料理の一覧の裏の計算の途中（撮影の操作は、これが済むのを待つ。2026-11-06 前は中のページを押した後に 800ms 待っていた）
window.__look = () => valAll(); window.__val = VAL; window.__calc = { day, servings, st, aceE, meal: (l) => M().meals.find((m) => m.label === l), meals: () => M().meals };
// ボックスへ返す（build が包む関数 UC5MOUNT の戻り値）。destroy() の後は、裏で続いている料理の一覧の計算も描かない（10-meals.js の valJob を捨てる）
return { setCamp, setAwake, destroy: () => { OFF.abort(); if (SLIS) SLIS.destroy(); valJob = null; lookWait = null; } };

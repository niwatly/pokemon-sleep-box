// 食材活用 10-meals.js：料理の一覧（一覧の区画のうち料理を選ぶ間）。
// build（scripts/build.mjs）が src/uc5/app/*.js を名前の順につなぎ、1 つの関数 window.UC5MOUNT（'use strict'）に包んで dist/box/uc5/app.js にする。
// ファイルをまたいで同じ関数の中の名前として見える。
// ボックスが食材活用を開くたびに UC5MOUNT(B) を呼び、1 回分の画面を作る
// ---------- 2 料理の先読み ----------
// 形: [選んだ料理（左端の固定枠）][横送りの列（組めば1回分がそろう料理）][一覧]
// 指標＝料理エナジー/日（組めば）＝ 料理のエナジー × min(16h ÷ 先読みのそろう時刻, 3)
//  先読みのそろう時刻: 今のチームの空いた枠をボックスで最善に埋めたとき、料理1回分がそろう時刻（kit/rank.js、lookPool 'box'。サポート一覧の「最後まで」と同じ）
//  16h でそろわない料理は列に出さない。頭打ち（3回分）どうしは、そろう時刻の早い順
//  値の濃さ: 今のチームだけで16h以内にそろう＝濃い／組めばそろう段階＝灰
//  エースを選ぶ前: 全料理を料理のエナジー（レシピLv1）の順。値はそのエナジーを灰で（列の頭に「料理のエナジー」）
//  計算: チーム（の個体の組）ごとにキャッシュ。初回は図のアニメーションのあとで、数品ずつ分けて計算する
// 料理の一覧の値は「食材の値段で測る値」（uc5/value.js）に替えた。前の先読み（料理エナジー/日・そろう時刻。chips.js の lookOne）は使わない。
//  理由: 前の並び（回分｜エナジー）とメンバーの並び（ボックスの順・そろう時刻）はそれぞれ別の物差しで、弱いエースの「無駄にしない」料理も、
//  強いエースの「主役になれる」料理も探しにくかった（利用者）。値段でそろえると、料理・チーム・メンバーを同じエナジー/日で比べられる
// 1 品ごとに「おすすめで埋めたチーム」を総当たりで探すので、数品ずつ分けて計算する（エース 1 体からで 40 品 約 0.1〜0.3 秒）。結果はチームごとに覚える
const VAL = UC5.value;
for (const c of [true, false]) VAL.prep(W[c], DS, c);
const VIEW = new Map(); // 鍵（キャンチケ｜おすすめの元のチーム）→ Map（料理 id → mealView）
let valJob = null;
// 最初の描画では料理の一覧の計算が済むのを待ってから ready にする（開いた直後が料理の一覧なので）
let lookWait = null, firstLook = true;
const teamKey = (ids) => S.camp + '|' + S.T + '|' + ids.slice().sort().join(','); // 幅（S.T）も鍵に
// おすすめの元のチーム: おまかせを当てている間は当てる前のチーム（当てたチームを元にすると、ほかの料理のおすすめが埋まったまま測られる）
const baseTeam = () => (S.applied ? S.applied.prev : S.team);
const baseIds = () => teamIds(baseTeam());
function valAll() {
  if (!hasAce()) return null;
  const ids = baseIds(), key = teamKey(ids), ace = idOf(S.team[0]);
  const c = VIEW.get(key); if (c) return c;
  if (!valJob || valJob.key !== key) {
    const job = { key, ids, ace, i: 0, meals: M().meals.filter((m) => !HIDE.has(m.name)), map: new Map(), camp: S.camp, w: D(), h: Th() };
    valJob = job;
    const step = () => {
      if (valJob !== job) return;
      const t0 = performance.now();
      while (job.i < job.meals.length && performance.now() - t0 < 12) { const m = job.meals[job.i++]; job.map.set(m.id, VAL.mealView(job.w, m, job.ace, job.ids, null, job.h)); }
      if (job.i < job.meals.length) { setTimeout(step, 0); return; }
      VIEW.set(key, job.map); if (VIEW.size > 40) VIEW.delete(VIEW.keys().next().value);
      valJob = null;
      if (lookWait) { const f = lookWait; lookWait = null; f(); }
      if (teamKey(baseIds()) === key && S.camp === job.camp && S.focus === 'meal') { renderPick(); if (window.__mealT0) { window.__mealMs = performance.now() - window.__mealT0; window.__mealT0 = 0; } }
    };
    // 料理の一覧を開いているときはすぐ（図は隠れていて動かない）。ほかの間は図のアニメーション（360ms）が終わってから裏で
    setTimeout(step, window.__fast || firstLook || S.focus === 'meal' ? 0 : 380);
    firstLook = false;
  }
  return null;
}
// 1 品のおすすめ（メンバーの一覧の ①②③ とおまかせ）。料理の一覧の計算が済んでいればそれを、なければその場で（1 品 数 ms）
function fillOf(meal) {
  const ids = baseIds(), c = VIEW.get(teamKey(ids)), v = c && c.get(meal.id);
  return v ? v.f : VAL.fill(D(), meal, ids, { H: Th() });
}
const planKey = (add) => 'v:' + add.slice().sort().join(',');
const CAT1 = { 'カレー・シチュー': 'カレー', 'サラダ': 'サラダ', 'デザート・ドリンク': 'デザート' };
// ---------- 2' 料理の一覧（C 案: 下の一覧の場所に出す。料理の枠を押したとき＝ S.focus 'meal'） ----------
// 頭の 1 段は 区分の札＋「回分｜エナジー」の並び（料理を選ぶ間）。件数と単位は貼り付く見出しの行（.cap）に
// 1 回分に届かない料理は、数（届いた割合）を出したまま「1回分に届かない」の区切りの下に並べる。
//  前は「0.40 回分/日」と「作れない」が並び、作れないのに数があるように読めた。文言は図・料理の一覧で同じ「1回分に届かない」にそろえる
const SHORT_L = '1回分に届かない';
// エースがいないとき（?ace なしで開いたとき）だけの、料理のエナジーの順の一覧（前の形のまま）
function mealListPlain() {
  const rows = UC5.chips.sheetRows(D(), { ace: false, filter: S.filter, A: null, L: null, sortBy: 'e' }).rows.filter((r) => !HIDE.has(r.m.name));
  const cur = mealOf();
  const rowOf = (r) => {
    const m = r.m, ks = Object.keys(m.need).sort((a, b) => M().ORDER[a] - M().ORDER[b]), on = cur && cur.id === m.id;
    const ig = `<span class="ics need">${ks.map((k) => `<span class="nd">${icI(k)}<small class="num">${m.need[k]}</small></span>`).join('')}</span>`;
    return `<button class="uc5-row mrow ${on ? 'cur' : ''} wide" data-meal="${esc(m.name)}" aria-pressed="${!!on}" aria-label="${esc(m.label)}（${CAT1[m.category]}）"><span class="uc5-tx">${mealIc(m.name, 'mi2')}<div class="uc5-nm">${esc(m.label)}</div><div class="ig">${ig}</div></span><span class="mid"></span><span class="ve num key">${fmtE(m.energy)}</span></button>`;
  };
  const cap = `<div class="uc5-cap scap bye"><span class="c0">料理 ${rows.length}品</span><span class="c1"></span><span class="c2">料理のエナジー</span></div>`;
  return { tb: toolbar(catChips(S.filter), ''), html: `<div class="mlist">${cap}${rows.map(rowOf).join('')}</div>`, sig: 'meal|' + S.filter + S.camp };
}
// 料理の一覧: 1 品 1 枚のカード。並びはエースの貢献の順（とくいがきのみ・スキルのエースでも同じ）
// カードは 3 段だけ。①料理の絵と名前 ②エースの絵と名前、大きい数＝エースの貢献
//  ③食材の札。おすすめのチームの段・「このチームにする」・チームの値と回分の文・細い棒と「料理の◯%」「食材の◯%を使う」はなくした（同じことを言う文、別の物差しの数字）
//  料理の絵: (A) エースだけのときは札も薄くもしない（エースひとりではほぼ 1 回分に届かず、全部の絵が薄くなるため）。
//   (B) メンバーがいれば、今のチームで幅の中に 1 回分に届けば絵に「×1.6」（回分。3 まで）、届かなければ絵を薄く
//  食材の札: 割合をやめ「持ってくる数/1 回分の数」（例 12/20）。持ってくる数＝今のチームが幅の中に集める数（(A) ではエースひとり）。分子が分母を超えてもよい。
//   届く＝塗り、一部＝枠、0＝灰の 3 つの見た目は前のまま。数の単位は見出しの幅で 1 回言う（「起床中 15時間30分で」）ので、カードには「/日」を付けない
// 料理のカードの段の内訳:
//  サポートとブーストで増えたおてつだいの食材は、受け取ったメンバーの段に入れる（図の色の内訳 team.js の partsOf は、スキルを使った個体の分のまま）。
//  食材セレクトのように自分が食材を得るスキルは、使った個体の段。合計は partsOf と同じ（チームの rateOf）
// 個体ごとの食材の内訳を、自分の分（own：おてつだい、食材セレクト）と、自分のスキル（おてつだいサポート・ブースト・いやしのはどう）で
//  ほかのメンバー（自分も含む）が余分に持ってきた分（ext）に分ける。
//  ext は受けた個体の 1 回あたりの食材 × 余分のおてつだい。料理のカードの段とメンバーの一覧の行で、スキルを使った個体の段に点線の札で並べる
function partsSplit(ids) {
  const camp = S.camp, HELP = D().M.HELP, OWN = {};
  for (const r of DS.rates.concat(DS.vrates || [])) if (r.camp === camp && ids.includes(r.id)) (OWN[r.id] = OWN[r.id] || {})[r.ingredient] = (OWN[r.id][r.ingredient] || 0) + Number(r.per_hour);
  const out = {};
  for (const j of ids) {
    const o = { ...(OWN[j] || {}) }, h = HELP[j], sk = h && h.skill;
    if (sk && sk.kind === 'draw') { const v = sk.acts * sk.amount * sk.food * sk.mult / sk.cands.length; for (const c of sk.cands) o[c] = (o[c] || 0) + v; }
    out[j] = { own: o, ext: {} };
  }
  for (const k of ids) {
    const sk = HELP[k] && HELP[k].skill; if (!sk || (sk.kind !== 'support' && sk.kind !== 'boost')) continue;
    let each;
    if (sk.kind === 'support') each = sk.acts * sk.n / 5;
    else { const ty = HELP[k].type, n = new Set(ids.filter((j) => HELP[j] && HELP[j].type === ty).map((j) => HELP[j].species)).size; each = sk.acts * sk.table[Math.min(5, Math.max(1, n)) - 1]; }
    for (const j of ids) { const h = HELP[j]; if (h && OWN[j]) for (const [g, v] of Object.entries(OWN[j])) out[k].ext[g] = (out[k].ext[g] || 0) + each * v / h.hph; }
  }
  return out;
}
function mealList() {
  if (!hasAce()) return mealListPlain();
  const cur = mealOf(), V = valAll(), aceM = mem(S.team[0]), curIds = teamIds(S.team), h = Th();
  const sig = 'meal|' + S.filter + S.camp + '|' + teamKey(baseIds());
  // 見出しは 幅（左）とエースの貢献の順（右）だけ。品の数はなくした（375px で 2 行に折れていた。数えなくても一覧を見れば分かる）
  // 利用者: 「○○の貢献の順」の見出しは外し、数のすぐ下に小さく「エナジー」（単位）。幅と、育成後で測っているときはその Lv だけを言う
  const cap = () => `<div class="uc5-cap scap vcap"><span>${winL()}${B.aceLv ? ` / ${esc(nameOf(aceM))}は Lv${B.aceLv}（育成後）` : ''}</span></div>`;
  if (!V) return { tb: toolbar(catChips(S.filter), ''), html: `<div class="mlist">${cap()}<p class="loading" role="status">計算中…</p></div>`, sig: sig + '|wait' };
  const ms = M().meals.filter((m) => !HIDE.has(m.name) && (S.filter === 'all' || m.category === S.filter) && V.has(m.id));
  // カードは 料理の絵と名前の下に、チームの 1 体ずつの段（エースが先、枠の順）。
  //  段 = 個体の絵、持ってくる食材（料理に使う食材は「持ってくる数/1 回分の数」、使わない食材は灰の絵だけ）、右に その個体の食材が生むエナジー。
  //  エナジーは食材の値段 × 使われる数。使われる数は 今のチームの回分（1〜3 回分）の必要数まで、エースから順に割り当てる（段の合計＝チームの値）。
  //  誰も持ってこない必要な食材が残れば、最後の段の下に 点線の丸の段で「0/必要数」。並びはエースの段のエナジーの順。エースの絵とエナジーは少し強く
  const team = S.team.map((k, i) => ({ k, i, id: idOf(k) })).filter((x) => x.id);
  // 段の割り当ては メンバーの一覧と同じ allocRows（40-list.js）。段の順はエースが先、枠の順
  const breakdown = (v) => { const B = allocRows(v.f.mp, curIds, h); return { rows: team.map((t) => ({ t, ...(B.rows.get(t.id) || { items: [], E: 0 }) })), missing: B.missing, need: B.need, s1: B.s1 }; };
  const rows = ms.map((m) => { const v = V.get(m.id); return { v, b: breakdown(v) }; }).sort((a, b) => b.b.rows[0].E - a.b.rows[0].E || b.v.C - a.v.C || a.v.m.id - b.v.m.id);
  const withTeam = curIds.length > 1;
  // 持ってきても、前の段で必要数が埋まって 1 個も数えなかった食材は、使わない食材と同じ灰の絵
  const itemH = (k, a, need) => (k in need && a >= 1 - 1e-6
    ? `<span class="vit"><img src="${ingImg(k) || ''}" alt="${esc(sh(k))}"><b class="num">${Math.floor(a + 1e-6)}/${need[k]}</b></span>`
    : `<span class="vit uc5-off" aria-label="${esc(sh(k))}（この料理に使わない）"><img src="${ingImg(k) || ''}" alt=""></span>`);
  // inner：stacked list item の行の中身（部品のボタンの中に置くので、外の枠とボタンを持たない span の形）
  const cardOf = ({ v, b }, inner) => {
    const m = v.m, on = cur && cur.id === m.id, sc = b.s1, ok1 = sc >= 1 - 1e-9;
    const shown = ok1 ? sc : b.rows.reduce((a, r) => a + r.E, 0) / m.energy; // 1 回分に届かないときは、1 回分の何割集まったか
    const rowH = (r, i) => { const mm = mem(r.t.k), img = mm && pkImg(mm); return `<span class="uc5-vrow${i === 0 ? ' ace' : ''}"><span class="vav">${img ? `<img src="${img}" alt="${esc(nameOf(mm))}">` : `<span class="vnm">${esc(nameOf(mm))}</span>`}</span><span class="vits">${r.items.map(([k, a, x]) => (x ? extH(k, a, mm) : itemH(k, a, b.need))).join('')}</span><b class="ve num">${fmtE(r.E)}</b></span>`; };
    const missH = b.missing.length ? `<span class="uc5-vrow vmissr"><span class="vav uc5-empty" aria-label="だれも持ってこない"></span><span class="vits">${b.missing.map((k) => `<span class="vit uc5-none"><img src="${ingImg(k) || ''}" alt="${esc(sh(k))}"><b class="num">0/${b.need[k]}</b></span>`).join('')}</span><span></span></span>` : '';
    const body = ''
      + `<span class="vmiw${!withTeam || ok1 ? '' : ' dim'}">${mealImg(m.name) ? `<img class="vmi" src="${mealImg(m.name)}" alt="">` : '<span class="vmi"></span>'}${withTeam && shown >= 0.05 ? `<b class="vsv num">×${shown.toFixed(1)}</b>` : ''}</span>`
      + `<span class="uc5-nm">${esc(m.label)}</span>`
      // 利用者のワイヤー: 2 段だけ。1 段目＝料理の絵・名前・料理のエナジー（チームの段の合計。単位「エナジー」はここ）、
      //  2 段目＝個体の段（エースが先、メンバー、持ってこない食材）。どの段も同じ形で、少しだけ字下げ
      + `<b class="vtot num">${fmtE(b.rows.reduce((a, r) => a + r.E, 0))}<small>エナジー</small></b>`
      + `<span class="vrows">${b.rows.map(rowH).join('')}${missH}</span>`;
    const lab = `${m.label}（${CAT1[m.category]}） ${nameOf(aceM)}の貢献 ${fmtE(b.rows[0].E)}${withTeam ? `・今のチームで${ok1 ? sc.toFixed(1) + '回分' : SHORT_L}` : ''}`;
    if (inner) return { label: lab, html: `<span class="vmain">${body}</span>` };
    return `<div class="vcard${on ? ' cur' : ''}"><button class="vmain" data-meal="${esc(m.name)}" aria-pressed="${!!on}" aria-label="${esc(lab)}">${body}</button></div>`;
  };
  // 見出しの行はなくし、区分の札の段の右に「起床中 15:30」
  // 料理のエナジー（カードの右上の数＝チームの段の合計）が 0 の料理は、一覧の終わりで stacked list item の 1 行にまとめる（2 品以上のとき。持ち主「エナジー0は stackedlist でまとめようか」）。
  //  代表は選んでいる料理（組の中にあれば）、なければ組の先頭。代表を押す＝その料理を選ぶ（選び直しでも外さない）。開いた中で選ぶ＝その料理を選んで閉じる
  const tot = (r) => r.b.rows.reduce((a, x) => a + x.E, 0);
  const live = rows.filter((r) => tot(r) >= 0.5), zero = rows.filter((r) => tot(r) < 0.5);
  let zh = zero.map((r) => cardOf(r)).join('');
  if (zero.length > 1 && SLI) {
    const ri = Math.max(0, zero.findIndex((r) => cur && cur.id === r.v.m.id)), on = !!cur && zero[ri].v.m.id === cur.id;
    zh = SLI.html({ options: zero.map((r) => ({ ...cardOf(r, true), value: r.v.m.name })), rep: ri, on, open: !!S.open['meal:meal0'], name: 'エナジーが 0 の料理', cls: `vcard mzero${on ? ' uc5-on' : ''}`, attrs: 'data-grp="meal0" data-mealgrp' });
  }
  return { tb: toolbar(catChips(S.filter), `<span class="tbt" aria-label="${winL()}">起床中 ${hmS(S.T)}</span>`), html: `<div class="mlist vlist"><div class="vcards">${live.map((r) => cardOf(r)).join('')}${zh}</div></div>`, sig };
}

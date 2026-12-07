// 食材活用 40-list.js：一覧の区画のうちメンバー選び（候補の行、おまかせ）。
// build（scripts/build.mjs）が src/uc5/app/*.js を名前の順につなぎ、1 つの関数 window.UC5MOUNT（'use strict'）に包んで dist/box/uc5/app.js にする。
// ファイルをまたいで同じ関数の中の名前として見える（2026-11-05 区画ごとに分けた。docs/design.md「食材活用の区画」）。
// ボックスが食材活用を開くたびに UC5MOUNT(B) を呼び、1 回分の画面を作る（2026-11-06 iframe から取り込んだ。B はボックスから渡すもの。00-base.js）
// ---------- 5 一覧（C 案: 1 つの一覧。頭に貼り付く 1 段の絞り込み） ----------
const inTeamStyle = (m) => { const k = keyOfId(m.id); return S.team.includes(k) ? ` style="--sc:${colorVar(k)}"` : ''; };
const inTeamCls = (m) => (S.team.includes(keyOfId(m.id)) ? ' inteam' : '');
// 一覧のスクロールの覚え方: メンバーの一覧はどの枠でも 1 つ（足すと次の空き枠に移るが、一覧の位置はそのまま。2026-11-04 E3）
const fkey = () => (typeof S.focus === 'number' ? 'mem' : String(S.focus));
const icI = (k, cls = '') => (ingImg(k) ? `<i class="ii ${cls}"><img src="${ingImg(k)}" alt="${esc(sh(k))}"></i>` : `<i class="ii ${cls}">${esc(sh(k))}</i>`);
const icons = (ks, choke) => `<span class="ics">${ks.map((k) => icI(k, choke && choke.has(k) ? 'ch' : '')).join('')}</span>`;
const pkI = (m) => (pkImg(m) ? `<img class="uc5-pk" src="${pkImg(m)}" alt="">` : '<span class="uc5-pk"></span>');
const numT = (t) => htmT(t).replace(/h(<|$)/, '$1');
const card = (m, attr, cls, val, choke) => { const [lv, , nm] = idParts(m); return `<button class="card cb ${cls}${inTeamCls(m)}"${inTeamStyle(m)} ${attr}>${pkI(m)}<span class="uc5-nm">${esc(nm)}</span><span class="vl num">${val}</span>${icons(slotsOf(m), choke)}<span class="lt">${lv}</span></button>`; };
const cards = (h) => `<div class="cards">${h}</div>`;
const SPECS = ['食材', 'きのみ', 'スキル', 'オール'];
const canMeal = () => !!(mealOf() && hasAce());
// 絞り込みの段（料理の一覧・メンバーで同じ形）: 札（押せる。オンは --act の枠と淡い面）と、つながった区切り（同じ形の丸の中で 2 つに分けたもの）。
//  一覧の頭に貼り付き、スクロールしても見える。件数と単位はその下の見出しの行（.cap）に（2026-11-04 G1。札が 1 段に収まる幅を残すため）
// 区切りのボタン（デザインシステムの部品。どれか 1 つを選ぶ。2026-11-06 利用者「排他トグルのデザインはボックス図鑑の形に」）。items＝[[属性, 選んでいるか, 文言]]
const seg = (label, items) => `<span class="seg2" role="group" aria-label="${label}">${items.map(([attr, on, l]) => `<button class="${on ? 'on' : ''}" ${attr} aria-pressed="${on}">${l}</button>`).join('')}</span>`;
const toolbar = (left, right) => `<div class="tb"><span class="chips">${left}</span>${right ? `<span class="tbr">${right}</span>` : ''}</div>`;
const catChips = (cur) => seg('料理の区分', FILTERS.map(([c, l]) => [`data-filter="${c}"`, cur === c, l === 'すべて' ? '全部' : l]));
// とくいの区切り（どれも選ばない＝すべて。選んでいる所をもう一度押すと外れる）
const specSeg = () => seg('とくい', SPECS.map((k) => [`data-spec="${k}"`, !!S.spec[k], k]));
const specOk = (r, keep) => !SPECS.some((k) => S.spec[k]) || !!S.spec[(r.m && r.m.specialty) || '食材'] || r.k === keep;
// おまかせの案（2026-11-04 食材の値段で測る）: 今のチーム（おまかせを当てている間は当てる前のチーム）を、エースを含めて 4 体まで、ボックスから V が最大になるように埋める。
//  5 体目は空けておく（ふつうは回復役を入れるため。利用者）。案は V の大きい順で、同じなら早くそろう順。上位 3 案（足す個体の組が違うもの）
//  案 = { key, add: [{ id, src: 'box' }], V, s, ok }
function teamPlans() {
  const meal = mealOf(); if (!meal || !hasAce()) return null;
  const fixedK = baseTeam().filter(Boolean), fixed = fixedK.map(idOf), fx = new Set(fixed);
  const f = fillOf(meal);
  const seen = new Set(), box = [];
  for (const st of f.top) {
    const add = st.ids.filter((id) => !fx.has(id)); if (!add.length) continue;
    const key = planKey(add); if (seen.has(key)) continue; seen.add(key);
    box.push({ key, add: add.map((id) => ({ id, src: 'box' })), V: st.V, s: st.s, ok: st.ok, n: st.ids.length });
    if (box.length >= 3) break;
  }
  return { box, dex: [], empty: Math.max(0, VAL.N - fixed.length), fixedK, f };
}
// 入れたときのチームの結果（選んでいる枠に入れる＝その枠の個体と入れ替える）。料理があれば そろう時刻と持ってこない食材、なければ 食材エナジー/日
function insertRes(ids, meal) {
  if (!meal) return { e: teamE(ids) };
  const rate = M().rateOf(ids), ks = Object.keys(meal.need);
  const miss = ks.filter((k) => !(rate[k] > 0));
  const tc = miss.length ? Infinity : Math.max(...ks.map((k) => meal.need[k] / rate[k]));
  return { tc, miss };
}
// 候補の並び（2026-11-04 食材の値段で測る）: 料理を選んだら、その個体ひとりの値（食材の値段 × 料理に使える分。1 日 3 回分まで。チームによらない）の順。
//  前はボックスの順（SP の多い順）で、料理に効く個体を探すのに一覧を下まで見ていた。チームによらない値なので、1 体足しても並びは動かない
//  （並べ直すのは 料理・ボックス｜図鑑・とくい・キャンチケ を替えたときだけ）。同じ値ならボックスの順
//  料理を選ぶ前はボックスの順（前のまま）。図鑑は、料理を選ぶ前は種ごとに 1 つ（その種でひとりの値が一番大きい型）
function candRows(meal, src) {
  const w = D(), ord = (m) => w.ord.get(m.id);
  const own = meal ? (m) => VAL.standalone(w, meal, m.id, Th()) : (m) => aceE(m.id, null);
  let list = src === 'box' ? w.box : w.dex;
  // 2026-11-05: 料理を選んだ後の図鑑は (種族, 型) ごとに全部並べる（同じ食材の型は memberList が stacked list item の 1 行にまとめる）。料理を選ぶ前は種ごとに 1 つ（前のまま）
  if (src === 'dex' && !meal) {
    const by = new Map(); for (const m of list) { const b = by.get(m.species); if (!b || own(m) > own(b) + 1e-9) by.set(m.species, m); }
    const keep = list.filter((m) => S.team.includes(keyOfId(m.id))); // おまかせで入った型など
    list = [...new Set([...by.values(), ...keep])];
  }
  const bo = new Map(BOXORD.map((id, i) => [id, i])), bix = (m) => bo.get(m.id) ?? 1e9;
  // スキルでチームの食材を増やす個体（おてつだいサポート・ブースト）は、ひとりの値が 0 でもチームに効くので、畳まずに一覧に残す
  const helper = (m) => { const h = w.M.HELP[m.id], k = h && h.skill && h.skill.kind; return k === 'support' || k === 'boost'; };
  const rows = list.map((m) => ({ m, k: keyOfId(m.id), o: own(m), hp: helper(m) }));
  if (!meal) return src === 'box' ? rows.sort((a, b) => bix(a.m) - bix(b.m) || ord(a.m) - ord(b.m)) : rows.sort((a, b) => (Math.abs(b.o - a.o) > 1e-9 ? b.o - a.o : ord(a.m) - ord(b.m)));
  return rows.sort((a, b) => (Math.abs(b.o - a.o) > 0.5 ? b.o - a.o : bix(a.m) - bix(b.m) || ord(a.m) - ord(b.m)));
}
const fmtD = (d) => (d > 0.5 ? '+' + fmtE(d) : d < -0.5 ? '−' + fmtE(-d) : '+0');
// 料理を選ぶ前（またはエースがいないとき）のメンバーの一覧（2 列のカード。前のまま）
function memberListOld() {
  const f = S.focus, meal = mealOf(), choke = teamChoke(), reach = canMeal(), src = S.src;
  const cur = S.team[f], op = (s) => !!S.open['mem:' + s];
  const others = S.team.filter((k, j) => k && j !== f).map(idOf).filter(Boolean);
  const rows = candRows(reach ? meal : null, src).filter((r) => specOk(r, cur));
  // 料理の食材を 1 つも持たない候補は出さない（2026-11-30 利用者「食材を持たないN組はもう削除でいいかな 開いたこと無い」。前は畳んだ組「料理の食材を持たない N 体」）
  //  ボックス（レギュラー）は料理の食材を持たなくても全員出す（2026-12-07 利用者「レギュラーは全員出すようにしたい」）。図鑑は前のまま外す
  const main = reach && src !== 'box' ? rows.filter((r) => r.o > 0.5 || r.hp || S.team.includes(r.k)) : rows;
  // 値（料理を選んだとき）: 選んでいる枠に入れたときに、チームの値（V/日）がいくら増えるか（ΔV。埋まった枠なら入れ替えたときの差）。チームにいる個体は「チーム」
  //  料理を選ぶ前は 食材エナジー/日（前のまま）
  const mp = reach ? VAL.mealPrep(D(), meal) : null, h = Th(), V0 = reach ? VAL.evalTeam(mp, teamIds(S.team), h).V : 0;
  for (const r of rows) {
    r.inT = S.team.includes(r.k);
    if (reach) { if (!r.inT) r.d = VAL.evalTeam(mp, others.concat([r.m.id]), h).V - V0; }
    else if (!r.inT) r.x = insertRes(others.concat([r.m.id]), null);
    else if (r.k === cur) r.x = insertRes(teamIds(S.team), null);
  }
  // 順位の丸: 選んでいる枠が空で、おまかせの案があるときは案の順（①＝いちばん良い案の個体、②・③＝次の案で新しく入る個体）。
  //  ほかのとき（埋まった枠の入れ替え、5 体目）は、入れたときの増え方の大きい順に上位 3 体
  const rk = new Map();
  const T = reach ? teamPlans() : null; window.__plans = T;
  const byPlan = reach && typeof f === 'number' && !S.team[f] && T && T.box.length && !S.applied;
  if (byPlan) {
    const vis = new Set(main.filter((r) => !r.inT).map((r) => r.k)); let n = 0;
    for (const p of T.box) {
      const ks = p.add.map((a) => keyOfId(a.id)).filter((k) => vis.has(k) && !rk.has(k));
      if (!ks.length) continue; if (++n > 3) break;
      ks.forEach((k) => rk.set(k, n));
    }
  } else main.filter((r) => !r.inT && (reach ? r.d > 0.5 : true)).slice().sort((a, b) => (reach ? b.d - a.d : b.x.e - a.x.e)).slice(0, 3).forEach((r, i) => rk.set(r.k, i + 1));
  const rkLab = byPlan ? 'おまかせの順' : reach ? '増える順' : '多い順';
  const valOf = (r) => {
    if (r.inT && (reach || r.k !== cur)) return '<small class="it">チーム</small>';
    const n = rk.get(r.k), b = n ? `<b class="uc5-rk" aria-label="${rkLab}${n}">${n}</b>` : '';
    return b + (reach ? fmtD(r.d) : fmtE(r.x.e));
  };
  const rowH = (cls) => (r) => card(r.m, `data-pick="${esc(r.k)}"`, `${cur === r.k ? 'cur' : ''} ${cls} ${src === 'dex' ? 'dex' : ''}`, valOf(r), choke);
  let html = '';
  html += cards(main.map(rowH('')).join(''));
  const u = src === 'box' ? '体' : '種';
  const srcSeg = `<span class="seg2" role="group" aria-label="選ぶ先">${[['box', 'ボックス'], ['dex', '図鑑']].map(([k, l]) => `<button class="${src === k ? 'on' : ''}" data-src="${k}" aria-pressed="${src === k}">${l}</button>`).join('')}</span>`;
  const tb = toolbar(srcSeg + specSeg(), '');
  const badge = '<b class="uc5-rk" aria-hidden="true">1</b>';
  // 見出しの行: 左＝並びの元（料理を選んだら「この料理での値の順」＝ひとりの値。チームによらない）、右＝順位の丸の意味と、カードの値の意味・単位
  // 2026-11-05: 幅は左の頭で 1 回だけ言い（「起床中 15時間30分で」）、右の「入れると +/日」「入れると食材エナジー/日」はなくした（数の単位は図の見出しと同じ。利用者「/日 が伝わりづらい」）
  const capL = `${winL()} / ${reach ? '値の順' : src === 'box' ? 'ボックスの順' : '多い順'}`;
  const capR = `${badge}${rkLab}`;
  const cap = `<div class="uc5-cap mcap" aria-label="${main.length}${u}"><span>${capL}</span><span>${capR}</span></div>`;
  const sig = 'mem|' + src + '|' + SPECS.filter((k) => S.spec[k]).join('') + '|' + (reach ? meal.id : '-') + '|' + S.camp + '|' + S.T; // 2026-11-05: 幅を替えたら並べ直す（一覧の位置も頭へ）
  return { tb, html: cap + html, sig };
}
// ---------- メンバーの一覧（料理を選んだ後）。2026-11-05 利用者が試作 A・B の向きを承認 ----------
// 候補は 1 体 1 行で、料理のカードのチームの段と同じ形（絵・名前・スキルの絵・食材の札・右にエナジー）。
//  前は 2 列の小さいカードで、食材は 3 つの絵（AAA なら同じ絵が 3 つ）と「入れると増える分（ΔV）」だった。
//  料理のカードと同じ形にすると、入れたらその個体の段がどうなるかがそのまま読める（料理のカードの段と数が対応する）。
//  図（棒・必要数の線・点線・時間の軸）と料理の一覧は変えない。今のチームのカード（試作 A）は出さない（図と同じことを言うので。引き算）
// 段の割り当て（料理のカードの breakdown と同じ）: ids の順（エースが先、枠の順）に、R 回分の必要数まで数える。行ごとに 食材の札（数えた数）と エナジー
function allocRows(mp, ids, h) {
  // 2026-11-05 利用者「3食制限取っ払って」「純粋なエナジー計算に」: 数える上限は 3 回分でなく、そろった回分（1 回分に届かなければ 1 回分）
  const parts = partsSplit(ids), A = VAL.amounts(mp, ids, h);
  let s1 = Infinity; for (let i = 0; i < A.length; i++) s1 = Math.min(s1, A[i] / mp.need[i]);
  const R = Math.max(1, s1), rem = {}, need = {};
  mp.ks.forEach((k, i) => { rem[k] = R * mp.need[i]; need[k] = mp.need[i]; });
  const ord = (k) => (k in need ? 0 : 1000) + (M().ORDER[k] ?? 999);
  const rows = new Map();
  for (const id of ids) {
    // 札は食材の種類ごとに 1 つ（AAA でも札は 1 つ）。自分の分の札が先、スキルで増やした分（ext）の点線の札が後。ext は料理に使う食材だけ
    const p = parts[id] || { own: {}, ext: {} };
    const own = Object.entries(p.own).map(([k, r]) => [k, r * h, 0]).filter(([, a]) => a > 0.05).sort((x, y) => ord(x[0]) - ord(y[0]));
    const ext = Object.entries(p.ext).filter(([k]) => k in need).map(([k, r]) => [k, r * h, 1]).filter(([, a]) => a > 0.05).sort((x, y) => ord(x[0]) - ord(y[0]));
    let used = 0; const take = ([k, a, x]) => { if (!(k in rem)) return [k, a, x]; const u = Math.min(a, rem[k]); rem[k] -= u; used += u; return [k, u, x]; };
    // 札は数えた数が 1 個以上のときだけ（1 個に満たないと「0/25」と出て、持ってこないように読めた。2026-11-05）
    // スキルで増やした分は、食材ごとに数えてから 1 枚の札にまとめる（2026-11-05 利用者「行が二段になって見づらくないかね」で 案 A）
    const so = own.map(take), xn = ext.map(take).reduce((t, [, a]) => t + a, 0), se = xn >= 1 - 1e-6 ? [['ext', xn, 1]] : [];
    const cnt = (x) => (x[0] in rem && x[1] >= 1 - 1e-6 ? 0 : 1);
    rows.set(id, { items: so.sort((x, y) => cnt(x) - cnt(y) || ord(x[0]) - ord(y[0])).concat(se), E: mp.p * used });
  }
  const has = (id, k) => (((parts[id] || {}).own || {})[k] || 0) + (((parts[id] || {}).ext || {})[k] || 0) > 1e-9;
  const missing = mp.ks.filter((k) => !ids.some((id) => has(id, k)));
  let V = 0; for (const r of rows.values()) V += r.E;
  return { rows, missing, need, V, s1 };
}
// スキルで増やした分の札（1 枚。点線の枠、左にスキルの絵、数は料理に数えた増えた食材の合計「+9」。どの食材かは図の横棒の色で見る）
const extH = (k, a, m) => `<span class="vit ext" aria-label="スキルで増やした食材 ${Math.floor(a + 1e-6)}個">${m ? skIc(m, 16) : '✦'}<b class="num">+${Math.floor(a + 1e-6)}</b></span>`;
const skOf = (m) => (m.virtual ? SK.dex[m.species] : SK.box[m.id]) || null;
// スキルの Lv: ボックスは個体の Lv。図鑑の型は持たないので、チームに効くスキル（サポート・ブースト・食材セレクト）の計算で仮に置いた Lv だけ
const skLv = (m) => { const s = skOf(m); if (s && s.lv) return s.lv; const q = M().HELP[m.id], k = q && q.skill; return m.virtual && k && k.lv ? k.lv : null; };
const skIc = (m, px = 18) => { const s = skOf(m); return s && s.img ? `<img class="skic" src="${s.img}" alt="${esc(s.n)}" width="${px}" height="${px}">` : ''; };
// 食材の札（料理のカードと同じ形）: 料理に使う食材は「数えた数/1 回分の数」、使わない（または前の段で埋まって 1 個も数えない）食材は薄い絵だけ。
//  miss＝今のチームのだれも持ってこない食材。それを持ってくる候補の札は --act で強める（足りない所を埋める候補が目に入るように）
const pillH = (k, a, need, miss) => (k in need && a >= 1 - 1e-6
  ? `<span class="vit${miss && miss.has(k) ? ' fills' : ''}"><img src="${ingImg(k) || ''}" alt="${esc(sh(k))}"><b class="num">${Math.floor(a + 1e-6)}/${need[k]}</b></span>`
  : `<span class="vit uc5-off" aria-label="${esc(sh(k))}（数えない）"><img src="${ingImg(k) || ''}" alt=""></span>`);
const avH = (m) => { const img = m && pkImg(m); return `<span class="vav">${img ? `<img src="${img}" alt="">` : ''}</span>`; };
// 名前の段: ボックス＝ニックネーム＋Lv、図鑑＝種族の名前＋食材の型（AAA など。2026-11-05 利用者「図鑑の方は AAA のような食材配列も出したい」）＋Lv
// 型は、型の並びどおりの食材の絵を小さく（14px）並べる（2026-11-06 利用者のコメント「かわりに abc などを食材アイコンにしてみて（下にある持ってくる一覧と混同しないような工夫がほしい）」）。
//  下の段の食材の札（枠と地のある「15/15」）と見分けるよう、枠も地も付けず絵だけを名前の行に置く。型の文字（AAB）は読み上げに渡す。絵が引けなければ型の文字
const patH = (m) => {
  if (!m.virtual || !m.pattern) return '';
  const ks = slotsOf(m);
  if (ks.length !== m.pattern.length || !ks.every((k) => ingImg(k))) return `<span class="cpat">${esc(m.pattern)}</span>`;
  return `<span class="cpat uc5-ci" role="img" aria-label="食材の型 ${esc(m.pattern)}（${ks.map((k) => esc(sh(k))).join('・')}）">${ks.map((k) => `<img src="${ingImg(k)}" alt="">`).join('')}</span>`;
};
const nmH = (m) => `<span class="cn">${esc(nameOf(m))}</span>${patH(m)}<span class="clv">Lv${m.level}</span>`;
const teamKind = (m) => { const q = M().HELP[m.id], k = q && q.skill && q.skill.kind; return k === 'support' || k === 'boost' || k === 'draw' ? k : null; };
function memberList() {
  const f = S.focus, meal = mealOf();
  if (!canMeal()) return memberListOld();
  const src = S.src, cur = S.team[f], h = Th(), op = (s) => !!S.open['mem:' + s], w = D();
  const curIds = teamIds(S.team), mp = VAL.mealPrep(w, meal), B = allocRows(mp, curIds, h), miss = new Set(B.missing), V0 = B.V;
  // 並び（2026-11-05 利用者「並び動かしたい」）: 今のチームに入れたら料理の値がいくら増えるか（なめらかな値の差 ΔV。3 回分まで）の大きい順。
  //  右の数も同じ ΔV（前は自分の段のエナジーで、1 回分までの数え方と並びが食い違った）。同じ値ならひとりの値の順。チームにいる個体は先頭に枠の順で
  //  エースは一覧に出さない（枠に決まっていて外せないので。2026-11-05 引き算）
  const rows = candRows(meal, src).filter((r) => r.k !== S.team[0] && specOk(r, cur));
  for (const r of rows) {
    r.inT = S.team.includes(r.k);
    if (r.inT) { r.row = B.rows.get(r.m.id) || { items: [], E: 0 }; r.E = r.row.E; r.d = 0; continue; }
    // 選んでいる枠に入れたチーム（枠の順で割り当てる。埋まった枠なら入れ替え）
    const t = S.team.slice(); t[f] = r.k; const A2 = allocRows(mp, teamIds(t), h);
    r.row = A2.rows.get(r.m.id); r.d = A2.V - V0; r.E = Math.max(0, r.d);
  }
  const slotOf = (r) => S.team.indexOf(r.k);
  rows.sort((a, b) => (a.inT !== b.inT ? (a.inT ? -1 : 1) : a.inT ? slotOf(a) - slotOf(b) : Math.abs(b.E - a.E) > 0.5 ? b.E - a.E : 0)); // 安定な並べ替えなので、同じ値はひとりの値の順のまま
  // 料理の食材を持たない候補は出さない（2026-11-30。上の memberListOld と同じ）。ボックス（レギュラー）は全員出し、入れても増えない個体は薄く（2026-12-07）
  const live = (r) => src === 'box' || r.o > 0.5 || r.hp || r.inT;
  const main = rows.filter(live);
  // 順位の丸（①②③）はやめた。並びがそのまま「今入れると増える順」なので、同じことを言う（2026-11-05 引き算）
  const T = teamPlans(); window.__plans = T;
  const valH = (r) => (r.inT ? '<small class="it">チーム</small>' : `<b class="num">${fmtE(r.E)}</b>`);
  // 持ってくる食材がこの料理に 1 つも数えられない候補（入れても増えない）は薄く
  const dim = (r) => !r.inT && r.E < 0.5;
  const pick = (r) => `<button class="cpick" data-pick="${esc(r.k)}" aria-label="${esc(nameOf(r.m))}${r.m.virtual ? ' ' + esc(r.m.pattern || '') : ''}${r.inT ? '（チーム。押すと外す）' : ` 入れると ${fmtE(r.E)}エナジー`}">${IDENT ? IDENT(r.m, '', '') : `${avH(r.m)}<span class="cid">${nmH(r.m)}</span>`}<span class="vits">${r.row.items.map(([k, a, x]) => (x ? extH(k, a, r.m) : pillH(k, a, B.need, miss))).join('')}</span><span class="cv">${valH(r)}</span></button>`;
  const skTx = (m) => { const s = skOf(m), lv = skLv(m); return s ? `<span class="csk">${esc(s.n)}${lv ? ` Lv${lv}` : ''}</span>` : ''; };
  // 図鑑の同じ食材の型の組（2026-11-30 前の「ほか N体」を stacked list item（デザインシステムの部品。B.sli）に置き換えた。docs/notes/ds-stacked-item.md）。
  //  候補の行の中身は閉じた形の代表と開いた中で同じ（頭・食材の札・値。組の中で見分けるためメインスキルと Lv を名前の下に）。入れても増えない型は行ごとに薄く（uc5-dim）
  const optH = (r) => `<span class="cpick${dim(r) ? ' uc5-dim' : ''}">${IDENT ? IDENT(r.m, skTx(r.m), '') : `${avH(r.m)}<span class="cid">${nmH(r.m)}${skTx(r.m)}</span>`}<span class="vits">${r.row.items.map(([k, a, x]) => (x ? extH(k, a, r.m) : pillH(k, a, B.need, miss))).join('')}</span><span class="cv">${valH(r)}</span></span>`;
  const optL = (r) => `${nameOf(r.m)} ${r.m.pattern || ''}${r.inT ? '（チーム。押すと外す）' : ` 入れると ${fmtE(r.E)}エナジー`}`;
  // まとめ方（2026-11-05 利用者「ほか 4 体の仕組みは図鑑だけでいい」）: ボックスは 1 体ずつ（まとめない）。
  //  図鑑は (種族, 型) ごとの行を、食材の個数まで同じもの（種族によらない）で 1 つにまとめる。代表＝並びの先頭（ひとりの値が一番大きい型）。
  //  チームに効くスキル（サポート・ブースト・食材セレクト）はスキルの種類ごとに別の組（同じ食材でも値の出方が違うので）。
  //  チームにいる型は、組の代表にして組のまま見せる（2026-11-30。選んだものが閉じた形に出る。利用者「選択されてる一つを閉じてる状態で出す」）。
  //  チームにいる行は先頭に枠の順なので、組の先頭がチームにいる型になる。同じ組の 2 つ目からのチームにいる型は別の行
  const inGrp = new Set();
  const gk = (r) => {
    if (src !== 'dex') return 'u:' + r.k;
    const k = 'g:' + r.m.slots + '|' + (teamKind(r.m) || '');
    if (r.inT) { if (inGrp.has(k)) return 'u:' + r.k; inGrp.add(k); }
    return k;
  };
  const groupsOf = (list) => { const g = new Map(); for (const r of list) { const k = gk(r); if (!g.has(k)) g.set(k, []); g.get(k).push(r); } return [...g.entries()]; };
  const rowsH = (list, gray) => groupsOf(list).map(([key, g]) => {
    const r = g[0], ok = 'g:' + key;
    if (g.length > 1 && SLI) {
      const cls = `crow${r.inT ? ' inteam' : ''}${cur === r.k ? ' cur' : ''}${gray ? ' dim' : ''} dex`;
      return SLI.html({ options: g.map((x) => ({ html: optH(x), label: optL(x), value: x.k })), rep: 0, on: !!r.inT, open: op(ok), name: '同じ食材の型', cls, attrs: `data-grp="${esc(ok)}"${r.inT ? ` data-rep="${esc(r.k)}"` : ''}${r.inT ? ` style="--sc:${colorVar(r.k)}"` : ''}` });
    }
    const cls = `crow${r.inT ? ' inteam' : ''}${cur === r.k ? ' cur' : ''}${gray || dim(r) ? ' dim' : ''}${src === 'dex' ? ' dex' : ''}`; // 上のチームの枠と同じ 2 つの印：チームにいる＝左上のチームの色の三角、選んでいる枠の個体＝藍の枠線（2026-12-01 利用者「こっちの選択状態も上と合わせたら？」「メンバー登録状態か」「さっきはこれと選択を統合すると言ったがやっぱ見直してもいいかも」。前は ✓ だけ）
    return `<div class="${cls}"${r.inT ? ` style="--sc:${colorVar(r.k)}"` : ''}>${pick(r)}</div>`;
  }).join('');
  let html = '';
  // おまかせ：stacked list item の 1 行（代表＝当てている案、無ければ 1 番の案。+N でほかの案を開く）。一覧の上の帯の下に貼り付く（閉じている間だけ）
  //  （2026-11-30 利用者「食材のおまかせも stack list item で上部に固定できたりする？」。前は 1 番の案の行と、畳んだ「ほかのおまかせ案 N」）
  if (T && T.box.length) {
    const tile = (k) => { const m = mem(k); if (!m) return ''; const nm = nameOf(m); return `<span class="tm new">${pkImg(m) ? `<img src="${pkImg(m)}" alt="${esc(nm)}">` : `<span class="tn">${esc(nm)}</span>`}</span>`; };
    const vtx = (p) => (p.ok ? `<span class="vl num">${fmtE(p.V)}</span>` : `<span class="vl num vshort"><span>${fmtE(p.V)}</span><small>${p.n}体ではそろわない</small></span>`);
    const ps = T.box, ai = S.applied ? ps.findIndex((p) => p.key === S.applied.key) : -1;
    // 当てているおまかせは、ほかの「1 つだけ選ばれている」と同じ枠と面で示す（✓ は独立したオンの印。案は 1 つしか当てられない。2026-12-01 利用者「違和感過ぎてバグっぽく見えるな 選択中は他と揃えて枠線のやつでいいんじゃない？」）
    const inner = (p) => `<span class="card plan omk"><span class="ol"><b>おまかせ</b><small>${p.add.length}体を足す</small></span><span class="tms">${p.add.map((a) => tile(keyOfId(a.id))).join('')}</span>${vtx(p)}</span>`;
    const lab = (p) => `おまかせ ${p.add.map((a) => nameOf(mem(keyOfId(a.id)))).join(' / ')}${p.ok ? '' : ' ' + p.n + '体ではそろわない'}`;
    html += `<div class="plans omkbar">${SLI.html({ options: ps.map((p) => ({ html: inner(p), label: lab(p), value: p.key })), rep: Math.max(0, ai), on: ai >= 0, open: op('omk'), name: 'おまかせ', cls: ai >= 0 ? 'omks uc5-on' : 'omks', attrs: 'data-grp="omk" data-omk' })}</div>`;
  }
  html += `<div class="crows">${rowsH(main, false)}</div>`;
  const srcSeg = `<span class="seg2" role="group" aria-label="選ぶ先">${[['box', 'ボックス'], ['dex', '図鑑']].map(([k, l]) => `<button class="${src === k ? 'on' : ''}" data-src="${k}" aria-pressed="${src === k}">${l}</button>`).join('')}</span>`;
  const tb = toolbar(srcSeg + specSeg(), ' ');
  // 見出しの行（「起床中 15.5h・入れると増える順」）はやめた（2026-11-05 利用者「もうなくて良さそう」）。幅は「?」の前提に、「?」は頭の段の右端に
  const cap = '';
  const sig = 'mem|' + src + '|' + SPECS.filter((k) => S.spec[k]).join('') + '|' + meal.id + '|' + S.camp + '|' + S.T;
  return { tb, html: cap + html, sig };
}

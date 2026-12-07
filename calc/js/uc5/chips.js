// UC5 チーム計算: 料理チップ（と料理の一覧）の値と並び。正本（2026-10-26 ユーザー判断: JS を正本として code/ に置く）
// 出どころ: uc5 R9 の app.js（lookOne, railRows の値の部分, renderSheet の並び）。式は変えていない
// 指標＝料理エナジー/日（組めば）＝ 料理のエナジー × min(16h ÷ 先読みのそろう時刻, 3)
//  先読みのそろう時刻: 今のチームの空いた枠をボックスで最善に埋めたとき、料理1回分がそろう時刻（rank.js の bestVec、lookPool 'box'。サポート一覧の「最後まで」と同じ）
//  16h でそろわない料理は列に出さない。頭打ち（3回分）どうしは、そろう時刻の早い順
//  値の濃さ: 今のチームだけで16h以内にそろう＝濃い（cls ''）／組めばそろう段階＝灰（cls 'z'）
//  エースを選ぶ前: 全料理を料理のエナジー（レシピLv1）の順。値はそのエナジーを灰で
// ブラウザでは window.UC5.chips（meal.js・rank.js を先に読む）、node では require('./chips.js')
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./meal.js'), require('./rank.js'));
  else { root.UC5 = root.UC5 || {}; root.UC5.chips = factory(root.UC5.meal, root.UC5.rank); }
})(typeof window !== 'undefined' ? window : globalThis, function (meal_, rank_) {
  'use strict';
  const H = meal_.H;

  // 料理1品の先読み: { tc（先読みのそろう時刻）, now（今のチームのそろう時刻）, ok, nowOk, pot（料理エナジー/日。そろわなければ0） }
  function lookOne(w, m, ids) {
    const now = meal_.tcOf(w, ids, m);
    let tc = now;
    // 残りの枠をボックスで最善に埋めた組（rank.js の bestVec。候補ごとの一覧は作らず組だけを回す。2026-10-26 速くした）
    if (ids.length < 5) { const v = rank_.bestVec({ M: w.M, own: w.own, box: w.box, dex: w.dex, meal: m, team: ids, k: 5 - ids.length, lookPool: 'box' }); if (v[0] < tc) tc = v[0]; }
    const ok = tc <= H + 1e-9;
    return { tc, now, ok, nowOk: now <= H + 1e-9, pot: ok ? m.energy * Math.min(H / tc, 3) : 0 };
  }
  // 全料理の先読み（料理 id → lookOne の結果）。画面は数品ずつ分けて計算するので、これは node と試験用
  function lookMap(w, ids) {
    const map = new Map(); for (const m of w.M.meals) map.set(m.id, lookOne(w, m, ids));
    return map;
  }

  // 列に出す料理（選んだ料理 cur は除く）。o = { ace（エースがいる）, cur（選んだ料理。なければ null）, filter（区分。'all'＝すべて）, ids（チーム）, L（lookMap の結果） }
  //  ace で L がなければ null（計算中）
  //  行 = { m, e（値）, tc?, cls（'' 濃い／'z' 灰） }
  function railRows(w, o) {
    const cur = o.cur || null, filter = o.filter || 'all', inF = (m) => filter === 'all' || m.category === filter;
    if (!o.ace) return w.M.meals.filter((m) => inF(m) && (!cur || m.id !== cur.id)).map((m) => ({ m, e: m.energy, cls: 'z' })).sort((a, b) => b.e - a.e);
    const L = o.L; if (!L) return null;
    const ids = o.ids;
    // 今のチームが持ってくる食材（スキルの分も含む）を1つ以上使う料理だけ（2026-10-26 ユーザー。先読みだけだとエースに関係なく同じ料理が並ぶため）。ほかの料理は「一覧」から選ぶ
    const r0 = w.M.rateOf(ids), uses = (m) => Object.keys(m.need).some((k) => (r0[k] || 0) > 0);
    const pool = w.M.meals.filter((m) => inF(m) && (!cur || m.id !== cur.id) && uses(m));
    const rows = pool.filter((m) => L.get(m.id).ok).map((m) => { const x = L.get(m.id); return { m, e: x.pot, tc: x.tc, cls: x.nowOk ? '' : 'z' }; })
      .sort((a, b) => (Math.abs(b.e - a.e) > 0.5 ? b.e - a.e : a.tc - b.tc));
    if (rows.length) return rows;
    // 16hでそろう料理が1つもないとき（5体そろえた後など）: チームの食材を使う料理を、今のチームの回分の順に灰で（値＝料理のエナジー×回分。2026-10-26 ユーザー）
    const A = meal_.day(w, ids);
    return pool.map((m) => ({ m, e: m.energy * Math.min(meal_.servings(w, m, A), 3), cls: 'z' })).filter((r) => r.e > 0.5).sort((a, b) => b.e - a.e);
  }

  // 料理の一覧（下から出るシート）の行と並び。o = { ace, filter, A（チームの1日の数。ace のとき）, L（なければ null＝計算中）, sortBy（'v' 回分／'e' エナジー） }
  //  行 = { m, v（回分。ace でなければ null）, x（lookOne の結果か null）, e（値。ace でなければ料理のエナジー、計算中は −1） }
  //  ace でなければ並びは常にエナジー
  function sheetRows(w, o) {
    const ace = !!o.ace, A = o.A, L = o.L, filter = o.filter || 'all';
    const sortBy = ace ? o.sortBy : 'e';
    const rows = w.M.meals.filter((m) => filter === 'all' || m.category === filter).map((m) => {
      const v = ace ? meal_.servings(w, m, A) : null, x = L ? L.get(m.id) : null;
      return { m, v, x, e: !ace ? m.energy : x ? x.pot : -1 };
    });
    rows.sort(sortBy === 'v' ? (a, b) => b.v - a.v || b.e - a.e : (a, b) => b.e - a.e || (b.v || 0) - (a.v || 0));
    return { rows, sortBy };
  }

  return { lookOne, lookMap, railRows, sheetRows };
});

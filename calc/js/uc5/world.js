// UC5 チーム計算の入口: データ（DS・DSM）とキャンチケから「キャンチケごとの世界」w を組み立てる。正本（2026-10-26）
// 出どころ: uc5 R9 の app.js の「データ（camp ごと）」の部分。式は変えていない
// 入力: DS（kit/data.js）、DSM（kit/meals_all.js）、camp（true/false）
// 出力: w = { M（team.js の build。meals は全料理に差し替え）, box（ボックス）, dex（図鑑）, byKey, keyOf, ord（並び順。図鑑は 1000＋）, cache（day のキャッシュ）, own（rank.js の ownOf） }
//  byKey/keyOf はページの札（ボックス 'b:個体 id'、図鑑 'v:種:型'）と id の対応。
//  2026-11-29（backlog 33 段 10 の指摘 11）: ボックスの札は前は 'b:表示名' で、写しに無い育成候補をエースにしたとき、表示名が同じボックスの個体と札がぶつかった。
//  個体 id はキャンチケの両方の世界で同じなので、キャンチケを替えても札はそのまま通る
// ブラウザでは window.UC5.world（team.js・meal.js・rank.js を先に読む）、node では require('./world.js')
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./team.js'), require('./meal.js'), require('./rank.js'));
  else { root.UC5 = root.UC5 || {}; root.UC5.world = factory(root.UC5.team, root.UC5.meal, root.UC5.rank); }
})(typeof window !== 'undefined' ? window : globalThis, function (team_, meal_, rank_) {
  'use strict';
  // 個数/h はボックスと図鑑の両方（rates＋vrates）
  const dataOf = (DS) => ({ ...DS, rates: DS.rates.concat(DS.vrates) });
  const k2jOf = (DS) => { const K2J = {}; for (const e of DS.ing_energy) K2J[e.key] = e.ingredient; return K2J; };
  function build(DS, DSM, camp, DSV, K2J) {
    DSV = DSV || dataOf(DS); K2J = K2J || k2jOf(DS);
    const M = team_.build(DSV, camp);
    M.meals.splice(0, M.meals.length, ...meal_.allMeals(DSM, M, K2J, camp));
    const box = DS.members.filter((m) => m.camp === camp);
    const dex = DS.vmembers.filter((m) => m.camp === camp);
    const byKey = new Map(), keyOf = new Map(), ord = new Map();
    box.forEach((m, i) => { const k = 'b:' + m.id; byKey.set(k, m); keyOf.set(m.id, k); ord.set(m.id, i); });
    dex.forEach((m, i) => { const k = 'v:' + m.species + ':' + m.pattern; byKey.set(k, m); keyOf.set(m.id, k); ord.set(m.id, 1000 + i); });
    return { M, box, dex, byKey, keyOf, ord, cache: new Map(), own: rank_.ownOf(DSV.rates, camp) };
  }
  // 両方のキャンチケ（{ true: w, false: w }）
  function buildAll(DS, DSM) {
    const DSV = dataOf(DS), K2J = k2jOf(DS), W = {};
    for (const camp of [true, false]) W[camp] = build(DS, DSM, camp, DSV, K2J);
    return W;
  }
  return { build, buildAll, dataOf };
});

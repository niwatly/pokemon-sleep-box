// UC5 チーム計算: 料理に対する到達時刻・そろう時刻・回分・余り。正本（2026-10-26 ユーザー判断: JS を正本として code/ に置く）
// 出どころ: uc5 R9 の app.js（allMeals, tcOf, day, servings, aceE, teamE, st, chokeOf, teamChoke, 図の到達時刻・余りの料理の時刻・色の内訳, 余りで作るの一覧）。式は変えていない
// w は world.js の build(DS, DSM, camp) が返す「キャンチケごとの世界」（M＝team.js の build の結果。meals は全料理に差し替え済み）
// ids は個体 id の配列（チーム）。m は料理（{ id, name, label, category, energy, need: {食材: 必要数}, eTot }）
// 2026-11-05: 時間の幅 h を引数にした（既定 16h＝前のまま。食材活用のページはボックスの 起床中の稼働時間 を渡す。利用者「画面をまたいで時間を 1 つに」）
// ブラウザでは window.UC5.meal、node では require('./meal.js')
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else { root.UC5 = root.UC5 || {}; root.UC5.meal = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const H = 16;

  // ---------- 料理の一覧 ----------
  // R9: 料理は全料理のレシピ（kit/meals_all.js）から。対象＝なべの容量以内（キャンチケなし81・あり121）で食材3種類以上（spec/meals.md、2026-10-19 ユーザー判断）
  const CAT_JA = { curry: 'カレー・シチュー', salad: 'サラダ', dessert: 'デザート・ドリンク' };
  const SHORT2 = { 'からくちネギもりカレー': 'ネギもりカレー', 'ピヨピヨパンチ辛口カレー': '辛口カレー', 'じゅうなんコーンシチュー': 'コーンシチュー', 'ビルドアップマメカレー': 'マメカレー', 'ほっこりホワイトシチュー': 'ホワイトシチュー', 'めいそうスイートサラダ': 'スイートサラダ', 'くだけるアボカドサラダ': 'アボカドサラダ', 'キノコのほうしサラダ': 'ほうしサラダ', 'オーバーヒートサラダ': 'ヒートサラダ', 'くいしんぼうポテトサラダ': 'ポテトサラダ', 'ばかぢからワイルドサラダ': 'ワイルドサラダ', 'モーモーカプレーゼ': 'カプレーゼ', 'メロメロりんごのチーズサラダ': 'チーズサラダ', 'はやおきコーヒーゼリー': 'コーヒーゼリー', 'だいばくはつポップコーン': 'ポップコーン', 'ちからもちソイドーナッツ': 'ソイドーナッツ', 'ネロリのデトックスティー': 'デトックスティー', 'ふくつのジンジャークッキー': 'ジンジャークッキー', 'あくまのキッスフルーツオレ': 'フルーツオレ', 'あまいかおりチョコケーキ': 'チョコケーキ', 'おおきいマラサダ': 'マラサダ' };
  // K2J: 食材の英名キー → 日本語名（DS.ing_energy の key → ingredient）
  function allMeals(DSM, M, K2J, camp) {
    const cap = camp ? 121 : 81;
    return DSM.filter((m) => m.total <= cap && Object.keys(m.need).length >= 3).map((m) => {
      const need = {}; for (const [k, n] of Object.entries(m.need)) need[K2J[k]] = Number(n);
      const o = { id: m.id, name: m.name, label: m.short || SHORT2[m.name] || m.name, category: CAT_JA[m.category], energy: Number(m.energy), need };
      o.eTot = Object.entries(need).reduce((a, [k, n]) => a + M.E[k] * n, 0);
      return o;
    });
  }

  // ---------- そろう時刻・1日の数・回分・余り ----------
  // そろう時刻: チームの個数/hで、一番遅い食材が必要数に届く時刻。誰も持ってこない食材があれば Infinity
  const tcOf = (w, ids, m) => { const rate = w.M.rateOf(ids); return Math.max(...Object.keys(m.need).map((k) => (rate[k] > 0 ? m.need[k] / rate[k] : Infinity))); };
  // h 時間（既定 16h）に集まる数（チームと h ごとにキャッシュ。w.cache）
  function day(w, ids, h = H) {
    const c = w.cache, key = ids.slice().sort().join(',') + (h === H ? '' : '@' + h);
    let v = c.get(key);
    if (!v) { const r = w.M.rateOf(ids); v = {}; for (const [k, x] of Object.entries(r)) v[k] = x * h; c.set(key, v); }
    return v;
  }
  // 回分: すべての食材が1回分に届けば、一番少ない食材の倍数。届かなければ、届いたエナジーの割合
  function servings(w, m, A) {
    const ks = Object.keys(m.need);
    if (ks.every((k) => (A[k] || 0) >= m.need[k] - 1e-9)) return Math.min(...ks.map((k) => (A[k] || 0) / m.need[k]));
    return ks.reduce((a, k) => a + w.M.E[k] * Math.min(Math.max(A[k] || 0, 0), m.need[k]), 0) / m.eTot;
  }
  // 1体の食材エナジー/日（m があればその料理の食材だけ）、チームの食材エナジー/日
  const aceE = (w, id, m, h = H) => Object.entries(day(w, [id], h)).filter(([k]) => !m || k in m.need).reduce((a, [k, x]) => a + w.M.E[k] * x, 0);
  const teamE = (w, ids, h = H) => Object.entries(day(w, ids, h)).reduce((a, [k, x]) => a + w.M.E[k] * x, 0);
  // チームと料理の基本の数: rate（個数/h）、TC（そろう時刻）、ts（そろう時刻と16hの早い方）、sur（余り）、A（1日の数）、v（回分）、reached（16h以内にそろう）
  function st(w, ids, m, h = H) {
    const rate = w.M.rateOf(ids); const ks = Object.keys(m.need);
    const TC = Math.max(...ks.map((k) => (rate[k] > 0 ? m.need[k] / rate[k] : Infinity)));
    const ts = Math.min(TC, h); const sur = {};
    // 余り（2026-10-25 ユーザー: 実運用では、すべての食材がそろう時刻での余りを使う）: そろう時刻（そろわなければ16h）までに集まる数 − 1回分の必要数
    for (const [k, v] of Object.entries(rate)) { const d = v * ts, x = d - Math.min(d, m.need[k] || 0); if (x > 1e-9) sur[k] = x; }
    const A = day(w, ids, h);
    return { rate, TC, ts, sur, A, v: servings(w, m, A), reached: TC <= h + 1e-9 };
  }
  // 足りない食材（届いていれば一番少ない食材、届いていなければ1回分に届かない食材）
  function chokeOf(ratios, reached) {
    const ks = Object.keys(ratios);
    if (reached) { const mn = Math.min(...ks.map((k) => ratios[k])); return new Set(ks.filter((k) => Math.abs(ratios[k] - mn) < 1e-9)); }
    return new Set(ks.filter((k) => ratios[k] < 1 - 1e-9));
  }
  // 食材ごとの届いた割合（数 A ÷ 必要数）。ks を渡せばその順で
  function progress(m, A, ks) {
    const ratios = {}; for (const k of ks || Object.keys(m.need)) ratios[k] = (A[k] || 0) / m.need[k];
    const reached = Object.values(ratios).every((x) => x >= 1 - 1e-9);
    return { ratios, reached, choke: chokeOf(ratios, reached) };
  }
  // チームの足りない食材（1日の数で）
  function teamChoke(w, ids, meal, h = H) {
    const A = day(w, ids, h); const r = {}; for (const k of Object.keys(meal.need)) r[k] = (A[k] || 0) / meal.need[k];
    return chokeOf(r, Object.values(r).every((x) => x >= 1 - 1e-9));
  }
  // 食材ごとの1回分たまる時刻（rate＝個数/h）。誰も持ってこなければ Infinity
  function arrivalTimes(rate, m) {
    const t = {}; for (const k of Object.keys(m.need)) { const n = m.need[k], rk = rate[k] || 0; t[k] = rk > 0 ? n / rk : Infinity; }
    return t;
  }
  // 余りで作るとき: 基準の料理がそろった時刻を0として、手元の余り amt にそのあと集まる分を足して、料理 tgt の必要数に届くまでの時間
  function restTimes(rate, amt, tgt) {
    const restT = {}; for (const k of Object.keys(tgt.need)) { const n = tgt.need[k], a0 = amt[k] || 0, rk = rate[k] || 0; restT[k] = a0 >= n - 1e-9 ? 0 : rk > 0 ? (n - a0) / rk : Infinity; }
    return restT;
  }
  // 食材 k の個数/hのうち、各個体が持ってきた割合（parts＝team.js の partsOf の結果）。members は [札, id] の並び。割合が 1e-9 以下の個体は除く
  function sharesOf(parts, rate, k, members) {
    const v = rate[k] || 0; if (v <= 0) return [];
    return members.map(([tag, id]) => [tag, ((parts[id] || {})[k] || 0) / v]).filter(([, p]) => p > 1e-9);
  }

  // ---------- 余りで作る料理の一覧 ----------
  // 基準の料理 meal がそろった時刻の余りで、ほかの料理が何回分作れるか。同じ区分（今週）とほかに分け、回分の多い順（同じなら料理の並び順）
  function restMeals(w, ids, meal, h = H) {
    const s = st(w, ids, meal, h);
    const all = w.M.meals.filter((o) => o.id !== meal.id).map((o, i) => ({ o, i, g: o.category === meal.category ? 0 : 1, v: servings(w, o, s.sur), use: Object.keys(o.need).filter((k) => (s.sur[k] || 0) >= 0.5).sort((a, b) => w.M.ORDER[a] - w.M.ORDER[b]) }));
    const cmp = (a, b) => (Math.abs(b.v - a.v) > 1e-9 ? b.v - a.v : a.i - b.i);
    const groups = [0, 1].map((g) => {
      const rs = all.filter((r) => r.g === g).sort(cmp);
      const pos = rs.filter((r) => r.v >= 0.005);
      return { g, rows: rs, pos, zero: rs.length - pos.length };
    });
    return { s, all, groups };
  }

  return { H, CAT_JA, SHORT2, allMeals, tcOf, day, servings, aceE, teamE, st, chokeOf, progress, teamChoke, arrivalTimes, restTimes, sharesOf, restMeals };
});

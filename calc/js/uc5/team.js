// UC5 チーム計算: チームの個数/h（スキルの上乗せ込み）。正本（2026-10-26 ユーザー判断: JS を正本として code/ に置く）
// 出どころ: uc5 R9 の kit/model.js（UC5M.build）をそのまま移した。式は変えていない
// 入力: data（kit/data.js の DS に rates＝DS.rates＋DS.vrates を入れたもの）、camp（キャンチケ true/false）
// 出力: build(data, camp) → { E, ORDER, meals, team, RANGE, rateOf, partsOf, HELP }
//  - rateOf(ids): チーム（個体 id の配列）の食材ごとの個数/h
//  - partsOf(ids): 個体ごとの内訳（スキルで増えた分はスキルを使った個体の分）
// ブラウザでは window.UC5.team、node では require('./team.js')
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else { root.UC5 = root.UC5 || {}; root.UC5.team = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const RANGE = 16;
  function build(data, camp) {
    const E = {}; for (const e of data.ing_energy) E[e.ingredient] = Number(e.energy);
    const ORDER = {}; for (const e of data.ing_energy) ORDER[e.ingredient] = Number(e.id);
    // 料理の一覧は world.js の build が全料理（kit/meals_all.js）で入れる。前は関連料理の表（DS.meals15。区分ごとの上位 15 品）から作っていたが、
    //  world.js がすぐ全料理で置き換えるので使われておらず、2026-11-22 に表ごと消した（利用者「meals15は消そう」。docs/migration.md「kit/data.js の meals15」）
    const meals = [];
    // 個体ごとの個数/h（おてつだい分）・おてつだい回数/h・スキル（試作。2026-10-24 ユーザー依頼）
    const OWN = {}; for (const r of data.rates) if (r.camp === camp) (OWN[r.id] = OWN[r.id] || {})[r.ingredient] = (OWN[r.id][r.ingredient] || 0) + Number(r.per_hour);
    const HELP = {}; for (const h of (data.helps || [])) if (h.camp === camp) HELP[h.id] = h;
    // チームの中で、各個体が持ってきた食材の個数/h。スキルで増えた分はスキルを使った個体の分として数える（色の内訳でサポートの後押しが見えるように）
    // - 食材セレクト: 発動回数/h × 個数 × 食材が出る確率（きょううん）×（1＋追加の確率。かいりきバサミ）を、候補の食材に均等に割る（N1 と同じ）
    // - おてつだいサポート: 発動回数/h × 回数 ÷ 5 を、選んだ各個体のおてつだいとして足す（チームは常に5体いる前提。空いた枠に当たった分は数えない。2026-10-24 ユーザー判断）
    // - おてつだいブースト: 発動回数/h × 回数（チーム内の同じタイプの種族数で決まる）を、チーム全員のおてつだいとして足す（N1 と同じ）
    // - 足したおてつだいは、受けた個体の1回あたりの食材の期待値（＝個数/h ÷ おてつだい回数/h）を持ってくる。スキル判定はしない（N1 と同じ）
    const partsOf = (ids) => {
      const per = {}; for (const id of ids) per[id] = { ...(OWN[id] || {}) };
      const perHelp = (j) => { const h = HELP[j]; return h && OWN[j] ? Object.entries(OWN[j]).map(([k, v]) => [k, v / h.hph]) : []; };
      for (const k of ids) {
        const sk = HELP[k] && HELP[k].skill; if (!sk) continue;
        const add = (ing, v) => { per[k][ing] = (per[k][ing] || 0) + v; };
        if (sk.kind === 'draw') { const v = sk.acts * sk.amount * sk.food * sk.mult / sk.cands.length; for (const c of sk.cands) add(c, v); continue; }
        let each;
        if (sk.kind === 'support') each = sk.acts * sk.n / 5; // チームは常に5体いる前提で、だれか1体に当たる確率を1/5とする（2026-10-24 ユーザー判断）
        else { const ty = HELP[k].type; const n = new Set(ids.filter((j) => HELP[j] && HELP[j].type === ty).map((j) => HELP[j].species)).size; each = sk.acts * sk.table[Math.min(5, Math.max(1, n)) - 1]; }
        for (const j of ids) for (const [ing, v] of perHelp(j)) add(ing, each * v);
      }
      return per;
    };
    const rateOf = (ids) => { const rate = {}; for (const r of Object.values(partsOf(ids))) for (const [k, v] of Object.entries(r)) rate[k] = (rate[k] || 0) + v; return rate; };
    // ある時刻 t に、料理 m のエナジーのうち集まった割合（rate は食材ごとの個数/h）
    const share = (m, rate, t, only) => Object.entries(m.need).reduce((a, [k, n]) => a + (only && !only(k) ? 0 : E[k] * Math.min((rate[k] || 0) * t, n)), 0) / m.eTot;
    // F は担当食材1つ、または配列（エースの食材をまとめて担当にする。2026-10-22 試行）
    function team(ace, F, supports) {
      const FA = Array.isArray(F) ? F : [F];
      const rate = rateOf([ace, ...supports]), aceRate = rateOf([ace]);
      const rows = meals.map((m) => {
        const mine = FA.filter((k) => k in m.need && rate[k]);
        const usesF = mine.length > 0;
        // 点の時刻：エースの食材のうち、先に要る数に揃う方（2026-10-22 ユーザー判断）
        const key = usesF ? mine.reduce((a, k) => (m.need[k] / rate[k] < m.need[a] / rate[a] ? k : a)) : null;
        const subs = Object.keys(m.need).filter((k) => k !== key && rate[k]);
        const tMain = usesF ? m.need[key] / rate[key] : null;
        const tMainAce = usesF && aceRate[key] ? m.need[key] / aceRate[key] : null;
        const tSub = subs.length ? Math.max(...subs.map((k) => m.need[k] / rate[k])) : null;
        return { m, usesF, key, subs, tMain, tMainAce, tSub,
          shareAt: (t) => share(m, rate, t), aceShareAt: (t) => share(m, aceRate, t),
          subShareAt: (t) => share(m, rate, t, (k) => !FA.includes(k)) };
      });
      return { rate, aceRate, rows, made: rows.filter((r) => r.usesF && r.tMain <= RANGE + 1e-9).sort((a, b) => a.tMain - b.tMain) };
    }
    return { E, ORDER, meals, team, RANGE, rateOf, partsOf, HELP };
  }
  return { build, RANGE };
});

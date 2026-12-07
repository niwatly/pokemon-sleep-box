// UC5 食材活用の「なめらかな値」（2026-11-04 利用者が承認した新しい見方）。
// なぜ: 前の基準（回分の順・料理エナジーの順・そろう時刻の順）は場所ごとにばらばらで、
//  弱いエースでは「食材を無駄にしない」、強いエースでは「主役になれる最強の料理」を探したいのに、どちらにも答えにくかった。
//  食材 1 個の値段を料理ごとに 1 つ決め、チームの値・エースの貢献・メンバーの値を同じ物差し（エナジー/日）で測る。
//  1 回分に届くかどうかで値が跳ばないよう、1 回分の手前も届いた分だけ数える（なめらか）。
// 式（docs/uc/uc5-ingredient-usage.md「食材の値段で測る」）:
//  p_m = 料理のエナジー ÷ 料理の食材の総数（食材 1 個の値段）
//  a_k = チームが 1 日（16h）に集める食材 k の数、s = min_k a_k / need_k（回分）
//  V = p_m × Σ_k min(a_k, R·need_k)、R = max(1, min(s, 3))（1 日 3 回まで作る。s ≥ 1 なら min(s,3)×エナジー と同じ）
//  エースの貢献 C = p_m × Σ_k min(エースの a_k, R·need_k)（R はおすすめで埋めたチームのもの）
//  ひとりの値 = p_m × Σ_k min(c_k, 3·need_k)（チームによらない。一覧の並びに使う）
//  おすすめの埋め方: エースを含めて 4 体まで（5 体目はふつう回復役。2026-11-04 利用者）を、ボックスから V が最大になるように。同じなら早くそろう方（s が大きい方）
// 計算の速さ: 1 品ごとに数千〜数万のチームを測るので、team.js の partsOf と同じ式を、料理の食材だけの小さい配列で組み直した（prep）。
//  結果は rateOf と同じ（test/calc/uc5value.check.mjs で突き合わせる）
// 2026-11-05: 時間の幅 H を引数にした（既定 16h。利用者「/日 が伝わりづらい」「画面をまたいで時間を 1 つに」。食材活用のページは
//  ボックスのおてつだいの面の 起床中の稼働時間 を渡す）。h を渡さなければ前と同じ 16h で、計算の基準値は変わらない。1 日 3 回まで（CAP）は h によらない（料理は 1 日 3 回）
// ブラウザでは window.UC5.value、node では require('./value.js')
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else { root.UC5 = root.UC5 || {}; root.UC5.value = factory(); }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const H = 16, CAP = Infinity, N = 4, EPS = 1e-9; // 2026-11-05 利用者「3食制限取っ払って良さそう」「純粋なエナジー計算に」: 回分の上限（前は 1 日 3 回）を置かない
  const total = (m) => Object.values(m.need).reduce((a, b) => a + b, 0);
  const price = (m) => m.energy / total(m);

  // ---------- 下ごしらえ（キャンチケごとの世界 w に 1 回） ----------
  // OWN（おてつだいの個数/h）は DS.rates＋DS.vrates から。team.js の partsOf と同じ分け方:
  //  base＝OWN＋食材セレクト（チームによらない）、ph＝1 回のおてつだいの食材（OWN ÷ おてつだい回数/h）
  //  サポート: each＝acts×n÷5、ブースト: each＝acts×table[同じタイプの種族数−1]。チームの ph の合計 × each を足す
  function prep(w, DS, camp) {
    if (w._val) return w._val;
    const OWN = {};
    for (const r of DS.rates.concat(DS.vrates || [])) if (r.camp === camp) (OWN[r.id] = OWN[r.id] || {})[r.ingredient] = (OWN[r.id][r.ingredient] || 0) + Number(r.per_hour);
    const P = new Map();
    for (const m of w.box.concat(w.dex)) {
      const id = m.id, h = w.M.HELP[id], sk = h && h.skill, own = OWN[id] || {};
      const base = { ...own };
      if (sk && sk.kind === 'draw') { const v = sk.acts * sk.amount * sk.food * sk.mult / sk.cands.length; for (const c of sk.cands) base[c] = (base[c] || 0) + v; }
      const ph = {}; if (h && OWN[id]) for (const [k, v] of Object.entries(own)) ph[k] = v / h.hph;
      P.set(id, { id, base, ph, kind: sk ? sk.kind : null, sk, type: h ? h.type : null, species: h ? h.species : null });
    }
    w._val = { P, meal: new Map() };
    return w._val;
  }
  // 料理 1 品の小さい配列（料理の食材だけ）。個体ごとに base と ph
  function mealPrep(w, m) {
    const V = w._val, c = V.meal.get(m.id); if (c) return c;
    const ks = Object.keys(m.need), need = ks.map((k) => m.need[k]);
    const vec = new Map();
    for (const [id, q] of V.P) vec.set(id, { b: ks.map((k) => q.base[k] || 0), h: ks.map((k) => q.ph[k] || 0), q });
    const o = { m, ks, need, p: price(m), vec };
    V.meal.set(m.id, o); return o;
  }
  // チームの h 時間の数（料理の食材だけ。ks の順。h の既定は 16h）
  function amounts(mp, ids, h = H) {
    const n = mp.ks.length, A = new Array(n).fill(0), Hs = new Array(n).fill(0);
    let each = 0;
    for (const id of ids) {
      const v = mp.vec.get(id); if (!v) continue;
      for (let i = 0; i < n; i++) { A[i] += v.b[i]; Hs[i] += v.h[i]; }
      const q = v.q;
      if (q.kind === 'support') each += q.sk.acts * q.sk.n / 5;
      else if (q.kind === 'boost') {
        const sp = new Set(); for (const j of ids) { const x = mp.vec.get(j); if (x && x.q.type === q.type) sp.add(x.q.species); }
        each += q.sk.acts * q.sk.table[Math.min(5, Math.max(1, sp.size)) - 1];
      }
    }
    for (let i = 0; i < n; i++) A[i] = (A[i] + each * Hs[i]) * h;
    return A;
  }
  const sOf = (mp, A) => { let s = Infinity; for (let i = 0; i < A.length; i++) s = Math.min(s, A[i] / mp.need[i]); return s; };
  const Rof = (s) => Math.max(1, Math.min(s, CAP));
  const valOf = (mp, A, R) => { let x = 0; for (let i = 0; i < A.length; i++) x += Math.min(A[i], R * mp.need[i]); return mp.p * x; };
  // 料理に使う食材の余り（数えた分を超えて集まる数の合計）
  const surOf = (mp, A, R) => { let x = 0; for (let i = 0; i < A.length; i++) x += Math.max(0, A[i] - R * mp.need[i]); return x; };
  // チームの値: { A（ks の順の 1 日の数）, s, R, V, sur（料理に使う食材の余り）, ok（1 回分に届く） }
  function evalTeam(mp, ids, h = H) { const A = amounts(mp, ids, h), s = sOf(mp, A), R = Rof(s); return { ids, A, s, R, V: valOf(mp, A, R), sur: surOf(mp, A, R), ok: s >= 1 - EPS }; }
  // 良い順（a が良ければ負）: V の大きい方。同じなら早くそろう方（s の大きい方）、それも同じなら料理に使う食材の余りが多い方
  //  （2026-11-05 利用者「とくに、料理使うが余る分の多さを優先したい」。前は最後に個体の id の順で先に見つかった方が残った）
  const better = (a, b) => (Math.abs(a.V - b.V) > 0.5 ? b.V - a.V : Math.abs(a.s - b.s) > 1e-9 ? b.s - a.s : (b.sur || 0) - (a.sur || 0));

  // ---------- おすすめの埋め方 ----------
  // 候補: ボックス（fixed を除く）のうち、料理の食材を持つか、おてつだいサポート・ブーストのスキル持ち
  function pool(w, mp, fixed) {
    const fx = new Set(fixed);
    return w.box.map((x) => x.id).filter((id) => {
      if (fx.has(id)) return false;
      const v = mp.vec.get(id); if (!v) return false;
      return v.b.some((x) => x > 0) || v.q.kind === 'support' || v.q.kind === 'boost';
    });
  }
  const choose = (n, k) => { let c = 1; for (let i = 0; i < k; i++) c = c * (n - i) / (i + 1); return c; };
  // fill(w, m, fixed, { n, top, beam }) → { best, top（良い順の上位。best を含む）, add（best で足す id）, exhaustive }
  //  fixed＝今のチーム（エースを含む）。n 体（既定 4）まで足す。beamOnly＝確かめ用にビームだけで。足す数が少なく、組み合わせが 1.5 万以下なら総当たり、多ければビーム（幅 40）
  //  V は足すほど減らない（集まる数は減らない）ので、足せるだけ足した組だけを比べる
  //  o.H＝時間の幅（既定 16h。2026-11-05）
  function fill(w, m, fixed, o = {}) {
    const mp = mealPrep(w, m), nMax = o.n || N, TOP = o.top || 6, B = o.beam || 40, hh = o.H || H;
    const k = Math.max(0, nMax - fixed.length);
    const P = pool(w, mp, fixed), kk = Math.min(k, P.length);
    const top = [];
    const keep = (st) => {
      if (top.length >= TOP && better(st, top[top.length - 1]) >= 0) return;
      let i = top.length; while (i > 0 && better(st, top[i - 1]) < 0) i--;
      st.ids = st.ids.slice(); // 総当たりは同じ配列を使い回すので、残すときだけ写す
      top.splice(i, 0, st); if (top.length > TOP) top.pop();
    };
    let exhaustive = true;
    if (kk === 0) keep(evalTeam(mp, fixed.slice(), hh));
    else if (!o.beamOnly && choose(P.length, kk) <= 15000) {
      // 総当たり: 足した分の和（base・ph・サポートの each）を持ち回り、葉で V と s だけを測る（evalTeam と同じ式。残すときだけ組を作る）
      const n = mp.ks.length, cur = fixed.slice(), need = mp.need, p = mp.p;
      const sb = [], sh = [], se = [];
      const add = (lv, id) => {
        const v = mp.vec.get(id), B0 = sb[lv], H0 = sh[lv], b = new Array(n), h = new Array(n);
        for (let i = 0; i < n; i++) { b[i] = B0[i] + (v ? v.b[i] : 0); h[i] = H0[i] + (v ? v.h[i] : 0); }
        sb[lv + 1] = b; sh[lv + 1] = h; se[lv + 1] = se[lv] + (v && v.q.kind === 'support' ? v.q.sk.acts * v.q.sk.n / 5 : 0);
      };
      sb[0] = new Array(n).fill(0); sh[0] = new Array(n).fill(0); se[0] = 0;
      let lv = 0; for (const id of fixed) add(lv++, id);
      const L0 = lv, A = new Array(n);
      const boostEach = (ids) => {
        let e = 0;
        for (const id of ids) { const v = mp.vec.get(id); if (!v || v.q.kind !== 'boost') continue; const sp = new Set(); for (const j of ids) { const x = mp.vec.get(j); if (x && x.q.type === v.q.type) sp.add(x.q.species); } e += v.q.sk.acts * v.q.sk.table[Math.min(5, Math.max(1, sp.size)) - 1]; }
        return e;
      };
      const hasBoost = (id) => { const v = mp.vec.get(id); return !!v && v.q.kind === 'boost'; };
      let nb = fixed.filter(hasBoost).length;
      // 最後の 1 体は配列を作らずに足して測る（ここが一番多く回る）
      const leaf = (c) => {
        const L = L0 + kk - 1, v = mp.vec.get(c), bo = v && v.q.kind === 'boost';
        if (bo) nb++; cur.push(c);
        const e = se[L] + (v && v.q.kind === 'support' ? v.q.sk.acts * v.q.sk.n / 5 : 0) + (nb ? boostEach(cur) : 0), b = sb[L], h = sh[L];
        let s = Infinity; for (let i = 0; i < n; i++) { A[i] = (b[i] + (v ? v.b[i] : 0) + e * (h[i] + (v ? v.h[i] : 0))) * hh; const r = A[i] / need[i]; if (r < s) s = r; }
        const R = s < 1 ? 1 : s > CAP ? CAP : s; let x = 0; for (let i = 0; i < n; i++) { const y = R * need[i]; x += A[i] < y ? A[i] : y; }
        let tot = 0; for (let i = 0; i < n; i++) tot += A[i];
        const V = p * x, sur = tot - x, w0 = top.length >= TOP ? top[top.length - 1] : null, st = { V, s, sur };
        if (!w0 || better(st, w0) < 0) keep({ ids: cur, A: A.slice(), s, R, V, sur, ok: s >= 1 - EPS });
        cur.pop(); if (bo) nb--;
      };
      const rec = (start, d) => {
        if (d === kk - 1) { for (let i = start; i < P.length; i++) leaf(P[i]); return; }
        for (let i = start; i <= P.length - (kk - d); i++) { const c = P[i], bo = hasBoost(c); cur.push(c); if (bo) nb++; add(L0 + d, c); rec(i + 1, d + 1); cur.pop(); if (bo) nb--; }
      };
      rec(0, 0);
    } else {
      exhaustive = false;
      let beam = [fixed.slice()];
      for (let d = 0; d < kk; d++) {
        const seen = new Set(), next = [];
        for (const ids of beam) for (const c of P) {
          if (ids.includes(c)) continue;
          const t = ids.concat([c]), key = t.slice().sort().join(',');
          if (seen.has(key)) continue; seen.add(key);
          const st = evalTeam(mp, t, hh); next.push(st);
          if (d === kk - 1) keep(st);
        }
        next.sort(better); beam = next.slice(0, B).map((x) => x.ids);
      }
    }
    const best = top[0], fx = new Set(fixed);
    return { best, top, add: best.ids.filter((id) => !fx.has(id)), exhaustive, mp };
  }

  // ---------- エースの貢献・ひとりの値 ----------
  const own = (mp, id, h = H) => amounts(mp, [id], h);
  // エースの貢献（R はおすすめで埋めたチームのもの）、料理の何%、エースの食材の何%を使う
  //  allAce＝エースひとりが 1 日に集める食材の総数（料理に使わない食材も含む。w.M.rateOf で）
  function contrib(w, mp, aceId, R, h = H) {
    const a = own(mp, aceId, h); let used = 0;
    for (let i = 0; i < a.length; i++) used += Math.min(a[i], R * mp.need[i]);
    const r1 = w.M.rateOf([aceId]); let all = 0; for (const v of Object.values(r1)) all += v * h;
    return { C: mp.p * used, used, all, usage: all > 0 ? used / all : 0, a };
  }
  // ひとりの値（チームによらない。一覧の並び）
  function standalone(w, m, id, h = H) { const mp = mealPrep(w, m), a = own(mp, id, h); let x = 0; for (let i = 0; i < a.length; i++) x += Math.min(a[i], CAP * mp.need[i]); return mp.p * x; }

  // ---------- 料理の一覧の 1 品分 ----------
  // base＝おすすめの元のチーム（エースを含む）、cur＝今のチーム（食材の札の届き具合に使う）
  //  返す: { m, f（fill の結果）, V, s, ok, C, share（料理の何%）, usage, chips: [{ k, r（今のチームが R·need_k の何割）}] }
  function mealView(w, m, aceId, base, cur, h = H) {
    const f = fill(w, m, base, { H: h }), b = f.best, mp = f.mp;
    const c = contrib(w, mp, aceId, b.R, h);
    const A = cur ? amounts(mp, cur, h) : own(mp, aceId, h);
    const chips = mp.ks.map((k, i) => ({ k, r: A[i] / (b.R * mp.need[i]) }));
    return { m, f, V: b.V, s: b.s, ok: b.ok, R: b.R, C: c.C, share: b.V > 0 ? c.C / b.V : 0, usage: c.usage, chips };
  }

  return { H, CAP, N, total, price, prep, mealPrep, amounts, evalTeam, better, pool, fill, contrib, standalone, mealView };
});

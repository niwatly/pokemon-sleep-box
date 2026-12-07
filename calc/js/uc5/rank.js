// UC5 チーム計算: サポートの並べ方・先読み・bestVec。正本（2026-10-26 ユーザー判断: JS を正本として code/ に置く）
// 出どころ: uc5 R9 の kit/rank.js（UC5R）をそのまま移し、app.js のエースの一覧・サポートの一覧の計算部分（byVal, aceE の並び, supportPool）を足した。式は変えていない
// ブラウザでは window.UC5.rank（meal.js を先に読む）、node では require('./rank.js')
// UC5 サポート一覧の並べ方（R8。2026-10-25）
// window.UC5R.rankSupports(...) : 候補ごとに「今の到達時刻の列」と「残りの枠を最善に埋めたときの列（先読み）」を出し、並べる
//  - 個数/h の式は kit/model.js の rateOf と同じ（team/lib.js の evaluator と同じ形）。図鑑の個体は何体でも重ねてよい（2026-10-25 ユーザー回答）
//  - 先読みのプール: ボックス全員（チームに居る個体を除く）＋図鑑全員（重複可）（2026-10-25 ユーザー回答）
//  - 時刻の上限なし。∞（誰も持ってこない）は時刻より後ろ
//  - 並べ方: order 'ce5'（先読みの列の leximax、1位から5%以内は同点→今の列）／'now'（今の列の leximax→先読みの列）。最後はボックスの並び順
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./meal.js'));
  else { root.UC5 = root.UC5 || {}; root.UC5.rank = factory(root.UC5.meal); }
})(typeof window !== 'undefined' ? window : globalThis, function (meal_) {
  'use strict';
  const EPS = 1e-9;

  // ---------- 比べ方 ----------
  const lexDesc = (t) => t.slice().sort((a, b) => b - a);
  function cmpVec(a, b) {
    for (let i = 0; i < a.length; i++) {
      const x = a[i], y = b[i]; if (x === y) continue;
      if (x === Infinity) return 1; if (y === Infinity) return -1;
      if (Math.abs(x - y) > EPS * Math.max(1, Math.abs(x))) return x - y;
    }
    return 0;
  }
  const nInf = (v) => { let n = 0; for (const x of v) if (x === Infinity) n++; return n; };
  const firstFin = (v) => { for (const x of v) if (x !== Infinity) return x; return 0; };

  // 個体ごとの own 個数/h（app.js の DSV.rates と camp から）
  function ownOf(rates, camp) {
    const OWN = {};
    for (const r of rates) if (r.camp === camp) (OWN[r.id] = OWN[r.id] || {})[r.ingredient] = (OWN[r.id][r.ingredient] || 0) + Number(r.per_hour);
    return OWN;
  }

  // ---------- 料理ごとの評価器（M・own・メンバーごとにキャッシュ） ----------
  const EVC = new WeakMap();
  function evaluator(M, own, box, dex, meal) {
    let byM = EVC.get(M); if (!byM) { byM = new Map(); EVC.set(M, byM); }
    const key = meal.id + '|' + box.length + '|' + dex.length;
    let ev = byM.get(key); if (ev && ev.own === own) return ev;
    const K = Object.keys(meal.need), nK = K.length, need = K.map((k) => meal.need[k]);
    const all = box.map((m) => [m, false]).concat(dex.map((m) => [m, true]));
    const idx = new Map();
    const mem = all.map(([m, isDex], j) => {
      const id = m.id; idx.set(id, j);
      const h = M.HELP[id], o = own[id] || {};
      const base = new Float64Array(nK), ph = new Float64Array(nK);
      for (let i = 0; i < nK; i++) { base[i] = o[K[i]] || 0; ph[i] = h && own[id] ? base[i] / h.hph : 0; }
      const ownV = Float64Array.from(base);
      let sup = 0, boost = null, skill = false;
      const sk = h && h.skill;
      if (sk && sk.kind === 'draw') { skill = true; const v = sk.acts * sk.amount * sk.food * sk.mult / sk.cands.length; for (const c of sk.cands) { const i = K.indexOf(c); if (i >= 0) base[i] += v; } }
      else if (sk && sk.kind === 'support') { skill = true; sup = sk.acts * sk.n / 5; }
      else if (sk && sk.kind === 'boost') { skill = true; boost = { acts: sk.acts, table: sk.table }; }
      return { id, m, isDex, ord: isDex ? 1000 + (j - box.length) : j, own: ownV, base, ph, sup, boost, skill,
        has: !!h, type: h ? h.type : null, sp: h ? h.species : id, spJ: m.species };
    });
    const sid = new Map(), tid = new Map();
    for (const x of mem) { if (!sid.has(x.sp)) sid.set(x.sp, sid.size); if (!tid.has(x.type)) tid.set(x.type, tid.size); x.sid = sid.get(x.sp); x.tid = tid.get(x.type); }
    ev = { own, K, nK, need, mem, idx, words: (sid.size >> 5) + 1 };
    byM.set(key, ev);
    return ev;
  }

  // チーム（index 配列。重複可）の個数/h。model.js の rateOf と同じ式
  function rateOf(ev, T) {
    const { nK, mem } = ev; const r = new Float64Array(nK), ph = new Float64Array(nK); let S = 0, nb = 0;
    for (const j of T) { const m = mem[j]; for (let i = 0; i < nK; i++) { r[i] += m.base[i]; ph[i] += m.ph[i]; } S += m.sup; if (m.boost) nb++; }
    if (nb) S += boostS(ev, T);
    if (S) for (let i = 0; i < nK; i++) r[i] += S * ph[i];
    return r;
  }
  function boostS(ev, T) {
    const mem = ev.mem; let S = 0;
    for (const j of T) { const b = mem[j].boost; if (!b) continue; const ty = mem[j].type; const sp = new Set(); for (const x of T) if (mem[x].has && mem[x].type === ty) sp.add(mem[x].sp); S += b.acts * b.table[Math.min(5, Math.max(1, sp.size)) - 1]; }
    return S;
  }
  const timesOf = (ev, r) => { const t = new Array(ev.nK); for (let i = 0; i < ev.nK; i++) t[i] = r[i] > 0 ? ev.need[i] / r[i] : Infinity; return t; };
  const vecOf = (ev, T) => lexDesc(timesOf(ev, rateOf(ev, T)));

  // ---------- 先読みのプールの刈り込み（結果を変えない範囲） ----------
  // 外す: スキルなしの個体 a のうち、次のどれかに当たるもの（b ≻ a: own と ph（おてつだい1回あたり）が全食材で a 以上。等しいときは並びが前の方）
  //  1) a のタイプにブーストがかからない: 図鑑の b ≻ a が1体でもいる（何体でも重ねられる）か、ボックスの b ≻ a が m 体以上いる
  //  2) かかる: 同じ種の図鑑の b ≻ a がいる、または a と同じタイプ・別の種の b ≻ a の種が m＋チームの体数 以上ある
  //  （m＝先読みで埋める組の体数。組の中の a を、組にもチームにも居ない b に置き換えて悪くならない）
  function prunePool(ev, T, pool, m) {
    const mem = ev.mem, nK = ev.nK;
    const boostTypes = new Set(); for (const j of T.concat(pool)) if (mem[j].boost) boostTypes.add(mem[j].type);
    const zero = (j) => { const x = mem[j]; for (let i = 0; i < nK; i++) if (x.base[i] > 0) return false; return !x.sup && !x.boost; };
    const P = pool.filter((j) => !zero(j) || boostTypes.has(mem[j].type));
    const dom = (b, a) => { // b ≻ a
      const A = mem[a], B = mem[b]; let gt = false;
      for (let i = 0; i < nK; i++) { if (B.own[i] < A.own[i] - 1e-12 || B.ph[i] < A.ph[i] - 1e-12) return false; if (B.own[i] > A.own[i] + 1e-12 || B.ph[i] > A.ph[i] + 1e-12) gt = true; }
      return gt || b < a;
    };
    return P.filter((a) => {
      const A = mem[a]; if (A.skill) return true;
      if (!boostTypes.has(A.type)) {
        let nb = 0;
        for (const b of P) { if (b === a || !dom(b, a)) continue; if (mem[b].isDex) return false; if (++nb >= m) return false; }
        return true;
      }
      const sps = new Set();
      for (const b of P) {
        if (b === a || mem[b].type !== A.type || !dom(b, a)) continue;
        if (mem[b].sp === A.sp) { if (mem[b].isDex) return false; continue; }
        sps.add(mem[b].sp);
      }
      return sps.size < m + T.length;
    });
  }

  // ---------- 先読み ----------
  // 相方の組（P から l 体。図鑑は重複可）を全部作り、組ごとに「チーム＋組」の和（個数/h・おてつだい1回あたり・スキルのおてつだい増）を持っておく。
  // 候補 c を足した値は、この和に c の分を足すだけで出る（c がスキル持ちのときは組ごとに計算し直す）
  function entriesOf(ev, T, P, l) {
    const mem = ev.mem, nK = ev.nK, n = P.length, W = ev.words;
    // 組の数（図鑑は重複可、ボックスは1回）を先に数えて、平らな配列に入れる
    let cap = 0; { const rec = (s, left) => { if (left === 0 || s >= n) { cap++; return; } for (let i = s; i < n; i++) rec(mem[P[i]].isDex ? i : i + 1, left - 1); }; rec(0, l); }
    const RB = new Float64Array(cap * nK), PH = new Float64Array(cap * nK), S0 = new Float64Array(cap), BTY = new Int32Array(cap).fill(-1), BD = new Float64Array(cap);
    const BM = new Uint32Array(cap * W), BX = new Int32Array(cap * 3).fill(-1), BT = new Array(cap).fill(null), ADD = new Array(cap);
    const cur = T.slice(); let e = 0;
    const leaf = () => {
      const o = e * nK; let s0 = 0; const holders = [];
      for (const j of cur) { const x = mem[j]; for (let i = 0; i < nK; i++) { RB[o + i] += x.base[i]; PH[o + i] += x.ph[i]; } s0 += x.sup; if (x.boost) holders.push(x); }
      if (holders.length) {
        const bt = new Map();
        for (const h of holders) { let q = bt.get(h.type); if (!q) { const sp = new Set(); for (const j of cur) if (mem[j].has && mem[j].type === h.type) sp.add(mem[j].sp); q = { sp, d: 0 }; bt.set(h.type, q); }
          const k = q.sp.size, tb = h.boost.table; s0 += h.boost.acts * tb[Math.min(5, Math.max(1, k)) - 1]; q.d += h.boost.acts * (tb[Math.min(5, k + 1) - 1] - tb[Math.min(5, Math.max(1, k)) - 1]); }
        if (bt.size === 1) { // ブーストのタイプが1つだけなら、種の集合をビットで持つ
          const [ty, q] = [...bt][0]; BTY[e] = holders[0].tid; BD[e] = q.d;
          for (const j of cur) if (mem[j].has && mem[j].type === ty) BM[e * W + (mem[j].sid >> 5)] |= 1 << (mem[j].sid & 31);
        } else BT[e] = bt;
      }
      S0[e] = s0;
      const add = cur.slice(T.length); ADD[e] = add; let b = 0; for (const j of add) if (!mem[j].isDex) BX[e * 3 + b++] = j;
      e++;
    };
    const rec = (s, left) => {
      if (left === 0 || s >= n) { leaf(); return; }
      for (let i = s; i < n; i++) { const j = P[i]; cur.push(j); rec(mem[j].isDex ? i : i + 1, left - 1); cur.pop(); }
    };
    rec(0, l);
    return { n: cap, RB, PH, S0, BTY, BD, BM, BX, BT, ADD };
  }
  // 候補 c の先読み: 組のうち最善（leximax 最小）
  function lookOf(ev, T, c, E) {
    const mem = ev.mem, nK = ev.nK, need = ev.need, x = mem[c], W = ev.words;
    const { RB, PH, S0, BTY, BD, BM, BX, BT, ADD } = E;
    const t = new Float64Array(nK), best = new Float64Array(nK); let bi = -1;
    const xb = x.boost, isBox = !x.isDex, xs = x.sid, xw = xs >> 5, xbit = 1 << (xs & 31), xt = x.tid, xsup = x.sup, xbase = x.base, xph = x.ph;
    for (let e = 0; e < E.n; e++) {
      if (isBox && (BX[e * 3] === c || BX[e * 3 + 1] === c || BX[e * 3 + 2] === c)) continue;
      let S = S0[e] + xsup;
      const ty = BTY[e];
      if (ty >= 0) { if (ty === xt && x.has && !(BM[e * W + xw] & xbit)) S += BD[e]; }
      else if (BT[e] && x.has) { const q = BT[e].get(x.type); if (q && !q.sp.has(x.sp)) S += q.d; }
      if (xb) { // c 自身のおてつだいブースト: チーム＋組＋c の中の同じタイプの種の数で決まる
        const sp = new Set([x.sp]); for (const j of T) if (mem[j].has && mem[j].type === x.type) sp.add(mem[j].sp); for (const j of ADD[e]) if (mem[j].has && mem[j].type === x.type) sp.add(mem[j].sp);
        S += xb.acts * xb.table[Math.min(5, sp.size) - 1];
      }
      const o = e * nK;
      for (let i = 0; i < nK; i++) { const r = RB[o + i] + xbase[i] + S * (PH[o + i] + xph[i]); t[i] = r > 0 ? need[i] / r : Infinity; }
      // 遅い順に並べる（4つ以下）
      for (let i = 1; i < nK; i++) { const v = t[i]; let k = i - 1; while (k >= 0 && t[k] < v) { t[k + 1] = t[k]; k--; } t[k + 1] = v; }
      if (bi < 0) { best.set(t); bi = e; continue; }
      const a0 = t[0], b0 = best[0];
      if (a0 > b0 && (a0 === Infinity || a0 - b0 > EPS * Math.max(1, a0))) continue; // 一番遅い食材で負け
      if (cmpVec(t, best) < 0) { best.set(t); bi = e; }
    }
    if (bi < 0) return { vec: vecOf(ev, T.concat([c])), add: [] };
    return { vec: Array.from(best), add: ADD[bi] };
  }
  // 同じ種の図鑑の型のうち、別の型に全食材で負ける（own・ph が以下。等しいときは並びが後ろ）ものは、種の代表になれないので計算しない
  function speciesReps(ev, cs) {
    const mem = ev.mem, nK = ev.nK, by = new Map();
    for (const c of cs) { if (!mem[c].isDex) continue; const k = mem[c].spJ; if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
    const drop = new Set();
    for (const arr of by.values()) for (const a of arr) {
      if (mem[a].skill) continue;
      for (const b of arr) { if (b === a || mem[b].skill) continue; const A = mem[a], B = mem[b]; let ge = true, gt = false;
        for (let i = 0; i < nK; i++) { if (B.own[i] < A.own[i] - 1e-12 || B.ph[i] < A.ph[i] - 1e-12) { ge = false; break; } if (B.own[i] > A.own[i] + 1e-12 || B.ph[i] > A.ph[i] + 1e-12) gt = true; }
        if (ge && (gt || B.ord < A.ord)) { drop.add(a); break; } }
    }
    return cs.filter((c) => !drop.has(c));
  }

  // ---------- 一覧 ----------
  const RC = new WeakMap(); // M → Map(キー → 計算結果)
  const RC_MAX = 200;
  function compute(M, own, box, dex, meal, team, candidates, slots, group, lookPool) {
    const ev = evaluator(M, own, box, dex, meal), mem = ev.mem;
    const T = team.map((id) => ev.idx.get(id)).filter((j) => j != null);
    const inT = new Set(T);
    const pool = []; for (let j = 0; j < mem.length; j++) { const x = mem[j]; if (lookPool === 'box' && x.isDex || lookPool === 'dex' && !x.isDex) continue; if (x.isDex || !inT.has(j)) pool.push(j); }
    const P = prunePool(ev, T, pool, slots + 1);
    const E = entriesOf(ev, T, P, slots);
    let cs = []; const seen = new Set();
    for (const id of candidates) { const c = ev.idx.get(id); if (c == null || seen.has(c) || (!mem[c].isDex && inT.has(c))) continue; seen.add(c); cs.push(c); }
    if (group) cs = speciesReps(ev, cs);
    const rows = cs.map((c) => {
      const r = rateOf(ev, T.concat([c])), tt = timesOf(ev, r);
      const look = lookOf(ev, T, c, E);
      const lt = timesOf(ev, rateOf(ev, T.concat([c], look.add)));
      return { c, tt, tv: lexDesc(tt), look, lt };
    });
    return { ev, rows, nP: P.length, nPool: pool.length, nE: E.n, nC: cs.length };
  }

  function rankSupports(o) {
    const { M, meal } = o; const box = o.box || [], dex = o.dex || [];
    const own = o.own || ownOf(o.rates, o.camp);
    const team = (o.team || []).filter(Boolean);
    const candidates = o.candidates || [];
    const order = o.order === 'now' ? 'now' : 'ce5', eps = o.eps == null ? 0.05 : o.eps;
    const slots = o.slots == null ? Math.max(0, 4 - Math.max(0, team.length - 1) - 1) : Math.max(0, o.slots);
    // キャッシュ（料理×チーム×候補×枠）
    let byM = RC.get(M); if (!byM) { byM = new Map(); RC.set(M, byM); }
    const group = o.group !== false, lookPool = o.lookPool === 'box' || o.lookPool === 'dex' ? o.lookPool : 'all';
    const key = [meal.id, team.join(','), slots, box.length, dex.length, group ? 1 : 0, lookPool, candidates.join(',')].join('|');
    let R = byM.get(key);
    if (!R || R.ev.own !== own) { R = compute(M, own, box, dex, meal, team, candidates, slots, group, lookPool); if (byM.size >= RC_MAX) byM.delete(byM.keys().next().value); byM.set(key, R); }
    const { ev } = R, mem = ev.mem, K = ev.K;
    const obj = (t) => { const x = {}; K.forEach((k, i) => { x[k] = t[i]; }); return x; };
    const ref = (j) => ({ id: mem[j].id, src: mem[j].isDex ? 'dex' : 'box' });
    let rows = R.rows.map((x) => ({
      id: mem[x.c].id, src: mem[x.c].isDex ? 'dex' : 'box', species: mem[x.c].spJ, ord: mem[x.c].ord,
      t: { times: obj(x.tt), vec: x.tv, tc: x.tv[0] },
      miss: K.filter((k, i) => x.tt[i] === Infinity),
      look: { times: obj(x.lt), vec: x.look.vec, tc: x.look.vec[0], add: x.look.add.map(ref) },
      tie: false,
    }));
    // 並べる
    let head = null; for (const r of rows) if (!head || cmpVec(r.look.vec, head.look.vec) < 0) head = r;
    const byNow = (a, b) => cmpVec(a.t.vec, b.t.vec) || cmpVec(a.look.vec, b.look.vec) || a.ord - b.ord;
    if (order === 'now') rows.sort(byNow);
    else if (head) {
      const bi = nInf(head.look.vec), bf = firstFin(head.look.vec);
      for (const r of rows) r.tie = nInf(r.look.vec) === bi && firstFin(r.look.vec) <= bf * (1 + eps) + EPS;
      const el = rows.filter((r) => r.tie).sort(byNow);
      const rest = rows.filter((r) => !r.tie).sort((a, b) => cmpVec(a.look.vec, b.look.vec) || cmpVec(a.t.vec, b.t.vec) || a.ord - b.ord);
      rows = el.concat(rest);
    }
    const all = rows;
    // 図鑑は種ごとに1行（並びで一番前の型）
    let list = rows;
    if (group) { const seen = new Set(); list = rows.filter((r) => { if (r.src !== 'dex') return true; if (seen.has(r.species)) return false; seen.add(r.species); return true; }); }
    const best = head ? { times: head.look.times, vec: head.look.vec, tc: head.look.tc, id: head.id, add: head.look.add } : null;
    return { order, slots, lookPool, rows: list, all, best, stat: { pool: R.nPool, pruned: R.nP, combos: R.nE, computed: R.nC } };
  }

  // 料理チップ用（2026-10-26）: チーム＋プールから k 体を足した組の最善（leximax 最小）の到達時刻の列だけを返す。
  //  候補ごとの一覧は作らない。候補＝プール全体の rankSupports（slots＝k−1）の best と同じ値（刈り込みは prunePool を組の体数 k で）
  //  候補 × (k−1) 体の組 を回すより、k 体の組を1回回す方が速い（ボックス91体・エースだけで約6分の1）
  //  組は entriesOf と同じ数え方（図鑑は重複可、ボックスは1回、プールが尽きたら少ない組も含む）。組ごとの配列は作らず、深さ優先で和を足し引きする
  function bestVec(o) {
    const { M, meal } = o; const box = o.box || [], dex = o.dex || [];
    const own = o.own || ownOf(o.rates, o.camp);
    const ev = evaluator(M, own, box, dex, meal), mem = ev.mem, nK = ev.nK, need = ev.need;
    const T = (o.team || []).filter(Boolean).map((id) => ev.idx.get(id)).filter((j) => j != null);
    const inT = new Set(T), lookPool = o.lookPool === 'all' || o.lookPool === 'dex' ? o.lookPool : 'box', k = Math.max(0, o.k | 0);
    if (!k) return vecOf(ev, T);
    const pool = []; for (let j = 0; j < mem.length; j++) { const x = mem[j]; if (lookPool === 'box' && x.isDex || lookPool === 'dex' && !x.isDex) continue; if (x.isDex || !inT.has(j)) pool.push(j); }
    const P = prunePool(ev, T, pool, k), n = P.length;
    const RB = new Float64Array(nK), PH = new Float64Array(nK), t = new Float64Array(nK), best = new Float64Array(nK);
    let sup = 0, nb = 0, has = false; const cur = T.slice();
    const push = (j) => { const x = mem[j]; for (let i = 0; i < nK; i++) { RB[i] += x.base[i]; PH[i] += x.ph[i]; } sup += x.sup; if (x.boost) nb++; cur.push(j); };
    const pop = () => { const x = mem[cur.pop()]; for (let i = 0; i < nK; i++) { RB[i] -= x.base[i]; PH[i] -= x.ph[i]; } sup -= x.sup; if (x.boost) nb--; };
    const leaf = () => {
      const S = sup + (nb ? boostS(ev, cur) : 0);
      for (let i = 0; i < nK; i++) { const r = RB[i] + S * PH[i]; t[i] = r > 1e-9 ? need[i] / r : Infinity; } // 足し引きの丸めで0が微小な正の値に残るため
      for (let i = 1; i < nK; i++) { const v = t[i]; let q = i - 1; while (q >= 0 && t[q] < v) { t[q + 1] = t[q]; q--; } t[q + 1] = v; }
      if (!has || cmpVec(t, best) < 0) { best.set(t); has = true; }
    };
    const rec = (s0, left) => {
      if (left === 0 || s0 >= n) { leaf(); return; }
      for (let i = s0; i < n; i++) { const j = P[i]; push(j); rec(mem[j].isDex ? i : i + 1, left - 1); pop(); }
    };
    for (const j of T) { cur.pop(); push(j); } // チームの分を和に入れる（cur は T のまま）
    rec(0, k);
    return Array.from(best);
  }

  // ---------- 画面の一覧（R9 の app.js から移した。2026-10-26） ----------
  // 並び: 値 v の大きい順、同じならボックスの並び順（w.ord）
  const byValOf = (w) => (a, b) => (Math.abs(b.v - a.v) > 1e-9 ? b.v - a.v : w.ord.get(a.m.id) - w.ord.get(b.m.id));
  // エースの一覧: ボックス全員を食材エナジー/日（料理を選んでいればその料理の食材だけ）の多い順
  function aceList(w, meal) {
    return w.box.map((m) => ({ m, v: meal_.aceE(w, m.id, meal) })).sort(byValOf(w));
  }
  // エースの一覧の行に出す食材: 料理の食材のうち、その個体が持ってくるもの（食材の並び順）
  const aceIngs = (w, id, meal) => Object.keys(meal_.day(w, [id])).filter((k) => k in meal.need && meal_.day(w, [id])[k] > 0).sort((a, b) => w.M.ORDER[a] - w.M.ORDER[b]);
  // サポートの一覧（2026-10-25 ユーザー: 1体ずつ選べること重視。ヤミカラス問題＝今は縮むが最後まで伸びない候補 を「今」と「最後まで」の2つの時刻で見せる）
  //  o = { meal, reach（料理とエースがある）, others（選んでいる枠以外のチームの id）, cur（選んでいる枠の個体の id。なければ null）, src（'box'｜'dex'） }
  //  reach でないとき: 食材エナジー/日の多い順（図鑑は種ごとに一番前の型。選んでいる枠の個体は残す）
  //  reach のとき: rankSupports（order 'now'）。値＝この1体を足したときのそろう時刻。先読みの母集団はボックスの一覧ならボックス、図鑑の一覧なら図鑑＋ボックス
  //   same＝この1体を足しても、どの食材の到達時刻も変わらない（この料理の食材を何も持ってこない）
  function supportList(w, o) {
    const meal = o.meal, reach = !!o.reach, cur = o.cur == null ? null : o.cur, otherIds = o.others, src = o.src;
    const byVal = byValOf(w);
    const list = (src === 'box' ? w.box : w.dex).filter((m) => !otherIds.includes(m.id));
    if (!reach) {
      let rows = list.map((m) => ({ m, v: meal_.aceE(w, m.id, meal) }));
      if (src === 'dex') { const by = new Map(); for (const r of rows) { const b = by.get(r.m.species); if (!b || byVal(r, b) < 0) by.set(r.m.species, r); } const curR = rows.find((r) => r.m.id === cur); rows = [...by.values()]; if (curR && !rows.includes(curR)) rows.push(curR); }
      rows.sort(byVal);
      return { reach, main: rows, same: [], bv: null, all: rows };
    }
    const args = { M: w.M, own: w.own, box: w.box, dex: w.dex, meal, team: otherIds, candidates: list.map((m) => m.id), lookPool: src === 'box' ? 'box' : 'all' };
    const R = rankSupports({ ...args, order: 'now' });
    const byId = new Map(list.map((m) => [m.id, m]));
    const rows = R.rows.map((x) => ({ m: byId.get(x.id), v: x.t.tc, t: x.t.tc, x }));
    const bt = otherIds.length ? meal_.tcOf(w, otherIds, meal) : Infinity, bv = meal_.servings(w, meal, meal_.day(w, otherIds));
    const r0 = w.M.rateOf(otherIds), t0 = Object.keys(meal.need).map((k) => (r0[k] > 0 ? meal.need[k] / r0[k] : Infinity)).sort((a, b) => b - a);
    const eq = (v) => v.every((t, i) => t === t0[i] || Math.abs(t - t0[i]) < 1e-9);
    const same = rows.filter((r) => r.m.id !== cur && eq(r.x.t.vec)), main = rows.filter((r) => !same.includes(r));
    return { reach, main, same, bv, bt, up: main.length, all: rows, best: R.best, slots: R.slots };
  }

  return { rankSupports, bestVec, ownOf, aceList, aceIngs, supportList, byValOf, cmpVec, _internal: { evaluator, rateOf, vecOf, timesOf, prunePool, entriesOf, lookOf, lexDesc, cmpVec } };
});
